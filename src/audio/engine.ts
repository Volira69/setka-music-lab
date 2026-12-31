import type {
  AudioClipPlayback,
  GeneratedSong,
  MixMap,
  Pattern,
  PlaybackSnapshot,
  SoundProfile,
  TrackId,
} from '../types';
import { DEFAULT_KIT, DEFAULT_MIX, GUITAR_TRACK_IDS, TRACK_IDS, clamp, midiToFreq } from '../music/theory';
import { encodeWav } from './wav';

export interface EngineState {
  playing: boolean;
  mode: 'idle' | 'loop' | 'song';
  sourceId: string | null;
}

export interface Playhead {
  step: number;
  sectionIndex: number;
  sectionStep: number;
  progress: number;
}

export interface LoopOptions {
  sourceId: string;
  initialBpm?: number;
  /** Сколько шагов сыграть и остановиться. Без значения — бесконечный луп. */
  maxSteps?: number;
  /** Хвост после последнего шага, сек. */
  tail?: number;
}

interface TrackBus {
  input: GainNode;
  gain: GainNode;
  pan: StereoPannerNode;
}

interface Rig {
  bus: GainNode;
  tracks: Record<TrackId, TrackBus>;
  kit: SoundProfile;
}

interface QueueEntry {
  time: number;
  step: number;
  stepDur: number;
  sectionIndex: number;
  sectionStep: number;
}

interface SongEvent {
  step: number;
  sectionIndex: number;
  sectionStep: number;
  pattern: Pattern;
  energy: number;
}

/** Один шаг для сборки WAV: когда играть, какой паттерн и с какой энергией. */
interface RenderJob {
  time: number;
  step: number;
  stepDur: number;
  pattern: Pattern;
  energy: number;
}

type SnapshotGetter = () => PlaybackSnapshot;

const REVERB_SENDS: Record<TrackId, number> = {
  kick: 0.03,
  snare: 0.22,
  hat: 0.08,
  bass: 0,
  chords: 0.3,
  lead: 0.4,
  pad: 0.55,
  guitar: 0.26,
  guitar2: 0.3,
  guitar3: 0.18,
};

const DELAY_SENDS: Record<TrackId, number> = {
  kick: 0,
  snare: 0.04,
  hat: 0.06,
  bass: 0,
  chords: 0.14,
  lead: 0.5,
  pad: 0.1,
  guitar: 0.16,
  guitar2: 0.3,
  guitar3: 0.08,
};

const LOOKAHEAD_SEC = 0.12;
const TICK_MS = 25;
const LEAD_IN = 0.04;
const FIRST_CHUNK_SEC = 0.5;
const RENDER_CHUNK_SEC = 0.75;

/**
 * Синтезатор и планировщик на Web Audio API.
 * Никаких сэмплов и файлов: только осцилляторы, шум, фильтры и огибающие.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  /** Вход микса до компрессора: по нему видно, не перегружен ли микс ещё до сжатия. */
  private mixInput: GainNode | null = null;
  private preAnalyser: AnalyserNode | null = null;
  private meterPreBuffer: Float32Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private meterBuffer: Float32Array<ArrayBuffer> | null = null;
  /** Пока идёт сборка WAV, голоса создаются в офлайн-контексте, а не в живом. */
  private offline: { ctx: BaseAudioContext; noise: AudioBuffer } | null = null;

  private rig: Rig | null = null;
  /** Отдельная шина для нот с клавиатуры: звучит независимо от лупа и Mute. */
  private keyRig: Rig | null = null;
  private timer: number | null = null;
  private listeners = new Set<() => void>();
  private state: EngineState = { playing: false, mode: 'idle', sourceId: null };

  private snapshot: SnapshotGetter | null = null;
  private queue: QueueEntry[] = [];
  private nextTime = 0;
  private nextIndex = 0;
  private maxSteps: number | undefined;
  private tail = 0.35;
  private scheduledAll = false;
  private endTime = 0;

  private events: SongEvent[] = [];
  private clipSources: Array<{ src: AudioBufferSourceNode; end: number }> = [];
  private eventIndex = 0;
  private songSwing = 0;
  private songStepDur = 0.125;
  private totalSteps = 16;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): EngineState => this.state;

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private setState(next: EngineState): void {
    this.state = next;
    this.emit();
  }

  /** Создаёт AudioContext (при первом вызове) и будит его после действия пользователя. */
  async unlock(): Promise<void> {
    this.ensureContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        /* браузер сам разблокирует звук при следующем клике */
      }
    }
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -15;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.2;

    const master = ctx.createGain();
    master.gain.value = 0.82;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.55;

    const mixInput = ctx.createGain();
    mixInput.gain.value = 1;
    const preAnalyser = ctx.createAnalyser();
    // Окно около 46 мс: так пик и громкость микса не зависят от случайной фазы волны.
    preAnalyser.fftSize = 2048;
    preAnalyser.smoothingTimeConstant = 0.2;
    mixInput.connect(preAnalyser);
    mixInput.connect(compressor);

    compressor.connect(master);
    master.connect(analyser);
    analyser.connect(ctx.destination);

    this.compressor = compressor;
    this.analyser = analyser;
    this.mixInput = mixInput;
    this.preAnalyser = preAnalyser;
    this.meterBuffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    this.meterPreBuffer = new Float32Array(new ArrayBuffer(preAnalyser.fftSize * 4));

    // Белый шум для снейра, хэта и клика бочки.
    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = noise;
  }

  private buildReverbImpulse(seconds: number, decay: number, ctx: BaseAudioContext | null = this.ctx): AudioBuffer | null {
    if (!ctx) return null;
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const fadeIn = Math.min(1, i / (ctx.sampleRate * 0.008));
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * fadeIn;
      }
    }
    return buffer;
  }

  private createRig(
    kit: SoundProfile,
    bpm: number,
    ctx: BaseAudioContext | null = this.ctx,
    out: AudioNode | null = this.mixInput ?? this.compressor,
  ): Rig | null {
    if (!ctx || !out) return null;

    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(out);

    // Реверб: шумовой импульс, сгенерированный на месте.
    const convolver = ctx.createConvolver();
    convolver.buffer = this.buildReverbImpulse(1.7, 3.4, ctx);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.9;
    convolver.connect(reverbReturn);
    reverbReturn.connect(bus);

    // Дилей: привязан к темпу, с обратной связью и мягким фильтром.
    const delayIn = ctx.createGain();
    const delay = ctx.createDelay(1.5);
    const beat = 60 / clamp(bpm, 50, 220);
    delay.delayTime.value = clamp(beat * 0.75, 0.08, 1.4);
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2400;
    const delayReturn = ctx.createGain();
    delayReturn.gain.value = 0.85;
    delayIn.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(delayReturn);
    delayReturn.connect(bus);

    const tracks = {} as Record<TrackId, TrackBus>;
    for (const id of TRACK_IDS) {
      const input = ctx.createGain();
      const pan = ctx.createStereoPanner();
      const gain = ctx.createGain();
      input.connect(pan);
      pan.connect(gain);
      gain.connect(bus);

      const reverbSend = ctx.createGain();
      reverbSend.gain.value = REVERB_SENDS[id] * kit.reverb;
      gain.connect(reverbSend);
      reverbSend.connect(convolver);

      const delaySend = ctx.createGain();
      delaySend.gain.value = DELAY_SENDS[id] * kit.delay;
      gain.connect(delaySend);
      delaySend.connect(delayIn);

      tracks[id] = { input, gain, pan };
    }

    return { bus, tracks, kit };
  }

  private applyMix(rig: Rig, mix?: MixMap): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const id of TRACK_IDS) {
      const base = DEFAULT_MIX[id];
      const entry = mix?.[id];
      const volume = entry?.volume ?? base.volume;
      const pan = entry?.pan ?? base.pan;
      const targetGain = entry?.mute ? 0 : clamp(volume, 0, 1.4);
      rig.tracks[id].gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.025);
      rig.tracks[id].pan.pan.setTargetAtTime(clamp(pan, -1, 1), ctx.currentTime, 0.025);
    }
  }

  private disposeCurrent(fadeSec = 0.035): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    const rig = this.rig;
    this.rig = null;
    this.snapshot = null;
    this.queue = [];
    this.events = [];
    this.eventIndex = 0;
    this.scheduledAll = false;
    this.nextIndex = 0;
    for (const item of this.clipSources) {
      try {
        item.src.stop();
      } catch {
        /* источник уже остановлен */
      }
    }
    this.clipSources = [];

    const ctx = this.ctx;
    if (rig && ctx) {
      const now = ctx.currentTime;
      try {
        rig.bus.gain.cancelScheduledValues(now);
        rig.bus.gain.setValueAtTime(Math.max(0.0001, rig.bus.gain.value), now);
        rig.bus.gain.linearRampToValueAtTime(0, now + fadeSec);
      } catch {
        /* ignore */
      }
      window.setTimeout(
        () => {
          try {
            rig.bus.disconnect();
          } catch {
            /* ignore */
          }
        },
        fadeSec * 1000 + 120,
      );
    }
  }

  stop(): void {
    if (!this.rig && this.timer === null) {
      if (this.state.playing) this.setState({ playing: false, mode: 'idle', sourceId: null });
      return;
    }
    this.disposeCurrent(0.045);
    this.setState({ playing: false, mode: 'idle', sourceId: null });
  }

  /** Запускает луп паттерна. Геттер вызывается перед каждым шагом — BPM и паттерн можно менять на лету. */
  async playLoop(getSnapshot: SnapshotGetter, options: LoopOptions): Promise<void> {
    await this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    this.disposeCurrent();
    const first = getSnapshot();
    const kit = first.kit ?? DEFAULT_KIT;
    const rig = this.createRig(kit, first.bpm);
    if (!rig) return;

    this.rig = rig;
    this.snapshot = getSnapshot;
    this.applyMix(rig, first.mix);
    this.modeSetup('loop', options.sourceId);
    this.maxSteps = options.maxSteps;
    this.tail = options.tail ?? 0.25;
    this.nextIndex = 0;
    this.nextTime = ctx.currentTime + 0.07;
    this.scheduledAll = false;
    this.endTime = Number.POSITIVE_INFINITY;
    this.queue = [];
    this.timer = window.setInterval(() => this.tickLoop(), TICK_MS);
    this.tickLoop();
  }

  /** Запускает готовый трек из секций. */
  async playSong(song: GeneratedSong, sourceId = 'generator'): Promise<void> {
    await this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    this.disposeCurrent();
    const rig = this.createRig(song.kit, song.bpm);
    if (!rig) return;

    const events: SongEvent[] = [];
    song.sections.forEach((section, sectionIndex) => {
      for (let bar = 0; bar < section.bars; bar++) {
        const pattern = section.patterns[bar % section.patterns.length];
        for (let step = 0; step < 16; step++) {
          events.push({
            step,
            sectionIndex,
            sectionStep: bar * 16 + step,
            pattern,
            energy: section.energy,
          });
        }
      }
    });
    if (events.length === 0) return;

    this.rig = rig;
    this.applyMix(rig, DEFAULT_MIX);
    this.modeSetup('song', sourceId);
    this.events = events;
    this.eventIndex = 0;
    this.totalSteps = events.length;
    this.songSwing = song.swing;
    this.songStepDur = 60 / clamp(song.bpm, 50, 220) / 4;
    this.nextTime = ctx.currentTime + 0.08;
    this.scheduledAll = false;
    this.endTime = Number.POSITIVE_INFINITY;
    this.tail = 0.6;
    this.queue = [];
    this.timer = window.setInterval(() => this.tickLoop(), TICK_MS);
    this.tickLoop();
  }

  private modeSetup(mode: 'loop' | 'song', sourceId: string): void {
    this.setState({ playing: true, mode, sourceId });
  }

  /* ------------------------------------------------------------------ */
  /* Экспорт в WAV                                                       */
  /* ------------------------------------------------------------------ */

  /** Собирает весь трек в WAV прямо в браузере: без воспроизведения и без сервера. */
  async renderSongWav(song: GeneratedSong): Promise<Blob> {
    const bpm = clamp(song.bpm, 50, 220);
    const stepDur = 60 / bpm / 4;
    const jobs: RenderJob[] = [];
    let index = 0;
    song.sections.forEach((section) => {
      for (let bar = 0; bar < section.bars; bar++) {
        const pattern = section.patterns[bar % section.patterns.length];
        for (let step = 0; step < 16; step++) {
          jobs.push({
            time: LEAD_IN + index * stepDur + (step % 4 === 2 ? song.swing * stepDur : 0),
            step,
            stepDur,
            pattern,
            energy: section.energy,
          });
          index++;
        }
      }
    });
    if (jobs.length === 0) throw new Error('В треке нет нот');
    const duration = LEAD_IN + jobs.length * stepDur + 1.3;
    return this.renderOffline(song.kit, bpm, duration, DEFAULT_MIX, jobs);
  }

  /** Собирает луп студии в WAV: несколько повторов подряд, с хвостом эффектов. */
  async renderLoopWav(snapshot: PlaybackSnapshot, options: { repeats?: number } = {}): Promise<Blob> {
    const kit = snapshot.kit ?? DEFAULT_KIT;
    const list = snapshot.patterns && snapshot.patterns.length > 0 ? snapshot.patterns : [snapshot.pattern];
    const bpm = clamp(snapshot.bpm, 50, 220);
    const stepDur = 60 / bpm / 4;
    const swing = snapshot.swing ?? 0;
    const repeats = Math.max(1, Math.round(options.repeats ?? 4));
    const totalSteps = repeats * list.length * 16;
    const jobs: RenderJob[] = [];
    for (let i = 0; i < totalSteps; i++) {
      const step = i % 16;
      jobs.push({
        time: LEAD_IN + i * stepDur + (step % 4 === 2 ? swing * stepDur : 0),
        step,
        stepDur,
        pattern: list[Math.floor(i / 16) % list.length],
        energy: 0.8,
      });
    }
    const duration = LEAD_IN + totalSteps * stepDur + 1.15;
    const clips = snapshot.audioClips ?? [];
    return this.renderOffline(kit, bpm, duration, snapshot.mix ?? DEFAULT_MIX, jobs, {
      clips,
      loopLenSec: list.length * 16 * stepDur,
      repeats,
    });
  }

  /** Общая мастер-цепочка для файла: тот же компрессор и громкость, что и при игре. */
  private async renderOffline(
    kit: SoundProfile,
    bpm: number,
    duration: number,
    mix: MixMap,
    jobs: RenderJob[],
    audio?: { clips: AudioClipPlayback[]; loopLenSec: number; repeats: number },
  ): Promise<Blob> {
    const Ctor: typeof OfflineAudioContext | undefined =
      window.OfflineAudioContext ??
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!Ctor) throw new Error('Браузер не умеет собирать файлы');

    const sampleRate = 44100;
    const frames = Math.ceil(duration * sampleRate);
    const ctx = new Ctor(2, frames, sampleRate);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -15;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.2;

    const master = ctx.createGain();
    const masterLevel = 0.82;
    master.gain.value = masterLevel;
    // Плавное затухание в конце, чтобы файл не обрывался щелчком.
    master.gain.setValueAtTime(masterLevel, Math.max(0.05, duration - 0.3));
    master.gain.linearRampToValueAtTime(0.0001, duration);
    compressor.connect(master);
    master.connect(ctx.destination);

    // Белый шум для барабанов — свой буфер в офлайн-контексте.
    const noise = ctx.createBuffer(1, Math.floor(sampleRate * 2), sampleRate);
    const noiseData = noise.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;

    const rig = this.createRig(kit, bpm, ctx, compressor);
    if (!rig) throw new Error('Не удалось собрать звук');
    for (const id of TRACK_IDS) {
      const entry = mix[id];
      const volume = entry?.volume ?? DEFAULT_MIX[id].volume;
      const pan = entry?.pan ?? DEFAULT_MIX[id].pan;
      rig.tracks[id].gain.gain.value = entry?.mute ? 0 : clamp(volume, 0, 1.4);
      rig.tracks[id].pan.pan.value = clamp(pan, -1, 1);
    }

    // Аудиодорожки (голос, загруженные звуки) ставим в начале каждого повтора лупа.
    if (audio) {
      for (let round = 0; round < audio.repeats; round++) {
        const cycleStart = LEAD_IN + round * audio.loopLenSec;
        for (const clip of audio.clips) {
          if (!clip.buffer || clip.mute) continue;
          const offset = clamp(clip.trimStart, 0, Math.max(0, clip.buffer.duration - 0.01));
          const end = clamp(clip.trimEnd, offset + 0.02, clip.buffer.duration);
          const playDur = end - offset;
          if (playDur <= 0.02) continue;
          const when = cycleStart + Math.max(0, clip.startSec);
          const src = ctx.createBufferSource();
          src.buffer = clip.buffer;
          const gain = ctx.createGain();
          gain.gain.value = clamp(clip.gain, 0, 1.6);
          src.connect(gain);
          gain.connect(rig.bus);
          src.start(when, offset, playDur);
        }
      }
    }

    // Голоса добавляем небольшими порциями по ходу офлайн-рендера.
    // Так браузер не держит в графе тысячи инструментов сразу, и файл собирается в разы быстрее.
    let jobIndex = 0;
    const addJobsUntil = (limit: number) => {
      while (jobIndex < jobs.length && jobs[jobIndex].time < limit) {
        const job = jobs[jobIndex++];
        this.scheduleVoices(job.time, job.step, job.pattern, job.stepDur, rig, kit, job.energy);
      }
    };
    this.offline = { ctx, noise };
    try {
      addJobsUntil(FIRST_CHUNK_SEC);
    } finally {
      this.offline = null;
    }
    for (let at = FIRST_CHUNK_SEC; at < duration - 0.1; at += RENDER_CHUNK_SEC) {
      const chunkEnd = at + RENDER_CHUNK_SEC;
      void ctx
        .suspend(at)
        .then(() => {
          this.offline = { ctx, noise };
          try {
            addJobsUntil(chunkEnd);
          } catch {
            /* одна порция не должна останавливать весь файл */
          } finally {
            this.offline = null;
          }
          void ctx.resume();
        })
        .catch(() => {
          /* если suspend не сработал, рендер всё равно дойдёт до конца */
        });
    }

    const rendered = await ctx.startRendering();
    return encodeWav(rendered);
  }

  private tickLoop(): void {
    const ctx = this.ctx;
    const rig = this.rig;
    if (!ctx || !rig) return;
    const now = ctx.currentTime;

    if (!this.scheduledAll) {
      let guard = 0;
      while (this.nextTime < now + LOOKAHEAD_SEC && guard < 32) {
        guard++;
        if (this.state.mode === 'loop' && this.snapshot) {
          const snapshot = this.snapshot();
          if (this.maxSteps !== undefined && this.nextIndex >= this.maxSteps) {
            this.finishScheduling();
            break;
          }
          const bpm = clamp(snapshot.bpm, 50, 220);
          const stepDur = 60 / bpm / 4;
          const step = this.nextIndex % 16;
          const list = snapshot.patterns && snapshot.patterns.length > 0 ? snapshot.patterns : [snapshot.pattern];
          const barIndex = Math.floor(this.nextIndex / 16) % list.length;
          const barPattern = list[barIndex] ?? snapshot.pattern;
          let stepTime = this.nextTime;
          const swing = snapshot.swing ?? 0;
          if (step % 4 === 2) stepTime += swing * stepDur;

          this.applyMix(rig, snapshot.mix);
          // В начале каждого круга лупа запускаем аудиодорожки (голос, гитара из файла и т. п.).
          if (step === 0 && this.nextIndex % (list.length * 16) === 0) {
            this.scheduleAudioClips(stepTime, snapshot.audioClips);
          }
          this.scheduleVoices(stepTime, step, barPattern, stepDur, rig, snapshot.kit ?? rig.kit, 0.8);

          this.queue.push({
            time: stepTime,
            step,
            stepDur,
            sectionIndex: list.length > 1 ? barIndex : 0,
            sectionStep: this.nextIndex,
          });
          this.lastStepTime = stepTime;
          this.nextIndex++;
          this.nextTime += stepDur;
        } else if (this.state.mode === 'song') {
          if (this.eventIndex >= this.events.length) {
            this.finishScheduling();
            break;
          }
          const event = this.events[this.eventIndex];
          const stepDur = this.songStepDur;
          let stepTime = this.nextTime;
          if (event.step % 4 === 2) stepTime += this.songSwing * stepDur;

          this.scheduleVoices(stepTime, event.step, event.pattern, stepDur, rig, rig.kit, event.energy);

          this.queue.push({
            time: stepTime,
            step: event.step,
            stepDur,
            sectionIndex: event.sectionIndex,
            sectionStep: event.sectionStep,
          });
          this.lastStepTime = stepTime;
          this.lastStepDur = stepDur;
          this.eventIndex++;
          this.nextTime += stepDur;
        } else {
          break;
        }
      }
    }

    // Держим в очереди текущий и будущие шаги; старые убираем.
    while (this.queue.length > 2 && this.queue[1].time <= now - 0.02) this.queue.shift();
    if (this.clipSources.length > 0) {
      this.clipSources = this.clipSources.filter((item) => item.end > now);
    }

    if (this.scheduledAll && now >= this.endTime) {
      this.disposeCurrent(0.06);
      this.setState({ playing: false, mode: 'idle', sourceId: null });
    }
  }

  private lastStepTime = 0;
  private lastStepDur = 0.125;

  private finishScheduling(): void {
    this.scheduledAll = true;
    this.endTime = this.lastStepTime + this.lastStepDur + this.tail;
  }

  getPlayhead = (): Playhead => {
    const ctx = this.ctx;
    if (!ctx || !this.rig || this.queue.length === 0) {
      return { step: -1, sectionIndex: -1, sectionStep: -1, progress: 0 };
    }
    const now = ctx.currentTime;
    let upcoming = this.queue.length;
    for (let i = 0; i < this.queue.length; i++) {
      if (this.queue[i].time > now) {
        upcoming = i;
        break;
      }
    }
    const current = upcoming > 0 ? this.queue[upcoming - 1] : undefined;
    if (!current) return { step: -1, sectionIndex: -1, sectionStep: -1, progress: 0 };

    const fraction = clamp((now - current.time) / Math.max(0.01, current.stepDur), 0, 1);
    const total =
      this.state.mode === 'song'
        ? this.totalSteps
        : this.maxSteps !== undefined && this.maxSteps > 0
          ? this.maxSteps
          : 16;
    return {
      step: current.step,
      sectionIndex: current.sectionIndex,
      sectionStep: current.sectionStep,
      progress: clamp((current.sectionStep + fraction) / total, 0, 1),
    };
  };

  /** Сколько секунд прошло от начала круга лупа — чтобы выровнять запись на ближайшую долю. */
  getLoopSeconds = (loopSteps: number): number | null => {
    const ctx = this.ctx;
    if (!ctx || !this.rig || this.queue.length === 0 || this.state.mode !== 'loop') return null;
    const now = ctx.currentTime;
    let upcoming = this.queue.length;
    for (let i = 0; i < this.queue.length; i++) {
      if (this.queue[i].time > now) {
        upcoming = i;
        break;
      }
    }
    const current = upcoming > 0 ? this.queue[upcoming - 1] : undefined;
    if (!current) return null;
    const steps = Math.max(1, loopSteps);
    const fraction = clamp((now - current.time) / Math.max(0.01, current.stepDur), 0, 1);
    const seconds = ((current.sectionStep % steps) + fraction) * current.stepDur;
    return clamp(seconds, 0, steps * current.stepDur);
  };

  /** Запускает аудиодорожки в начале круга лупа. */
  private scheduleAudioClips(cycleStart: number, clips?: AudioClipPlayback[]): void {
    const ctx = this.ctx;
    const rig = this.rig;
    if (!ctx || !rig || !clips || clips.length === 0) return;
    for (const clip of clips) {
      if (!clip.buffer || clip.mute) continue;
      const offset = clamp(clip.trimStart, 0, Math.max(0, clip.buffer.duration - 0.01));
      const end = clamp(clip.trimEnd, offset + 0.02, clip.buffer.duration);
      const playDur = end - offset;
      if (playDur <= 0.02) continue;
      const when = cycleStart + Math.max(0, clip.startSec);
      const src = ctx.createBufferSource();
      src.buffer = clip.buffer;
      const gain = ctx.createGain();
      gain.gain.value = clamp(clip.gain, 0, 1.6);
      src.connect(gain);
      gain.connect(rig.bus);
      src.start(when, offset, playDur);
      this.clipSources.push({ src, end: when + playDur + 0.05 });
    }
  }

  /** Расшифровывает записанный или загруженный звук в аудио-буфер. */
  async decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
    this.ensureContext();
    const ctx = this.ctx;
    if (!ctx) throw new Error('Звук в браузере недоступен');
    const data = await blob.arrayBuffer();
    return await new Promise<AudioBuffer>((resolve, reject) => {
      ctx.decodeAudioData(data, resolve, (error) => reject(error));
    });
  }

  /** Сыграть одну ноту с клавиатуры-пианино лидом или басом. */
  async playNote(kind: 'lead' | 'bass', note: number, kitOverride?: SoundProfile): Promise<void> {
    await this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.keyRig) {
      this.keyRig = this.createRig(kitOverride ?? DEFAULT_KIT, 120);
    }
    const rig = this.keyRig;
    if (!rig) return;
    const kit = kitOverride ?? rig.kit;
    const when = ctx.currentTime + 0.012;
    const safeNote = clamp(Math.round(note), 12, 120);
    if (kind === 'bass') this.bass(when, safeNote, 0.5, rig.tracks.bass.input, kit, 1);
    else this.lead(when, safeNote, 0.5, rig.tracks.lead.input, kit, 1);
  }

  /** Пик сигнала на выходе за последние мгновения (0…1+): нужен для проверки «не бьёт по ушам». */
  getPeak = (): number => {
    const analyser = this.analyser;
    const buffer = this.meterBuffer;
    if (!analyser || !buffer || !this.ctx) return 0;
    analyser.getFloatTimeDomainData(buffer);
    let peak = 0;
    for (let i = 0; i < buffer.length; i++) {
      const value = Math.abs(buffer[i]);
      if (value > peak) peak = value;
    }
    return peak;
  };

  /** Насколько сильно общий компрессор давит сигнал, в дБ (0 — не давит). */
  getCompression = (): number => {
    const compressor = this.compressor;
    if (!compressor) return 0;
    const reduction = Number(compressor.reduction ?? 0);
    return Number.isFinite(reduction) ? Math.abs(reduction) : 0;
  };

  /** Пик микса до компрессора: больше 1 — сигнал уже перегружен. */
  getPrePeak = (): number => {
    const analyser = this.preAnalyser;
    const buffer = this.meterPreBuffer;
    if (!analyser || !buffer || !this.ctx) return 0;
    analyser.getFloatTimeDomainData(buffer);
    let peak = 0;
    for (let i = 0; i < buffer.length; i++) {
      const value = Math.abs(buffer[i]);
      if (value > peak) peak = value;
    }
    return peak;
  };

  /** Громкость микса до компрессора (RMS, 0…1+): помогает заметить перегруз. */
  getPreRms = (): number => {
    const analyser = this.preAnalyser;
    const buffer = this.meterPreBuffer;
    if (!analyser || !buffer || !this.ctx) return 0;
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
    return Math.sqrt(sum / buffer.length);
  };

  /** Уровень сигнала на выходе, 0…1 (для индикатора и проверки звука). */
  getLevel = (): number => {
    const analyser = this.analyser;
    const buffer = this.meterBuffer;
    if (!analyser || !buffer || !this.ctx) return 0;
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
    const rms = Math.sqrt(sum / buffer.length);
    return clamp(rms * 2.4, 0, 1);
  };

  /* ------------------------------------------------------------------ */
  /* Планирование шага                                                   */
  /* ------------------------------------------------------------------ */

  private sustainedDuration(
    steps: Pattern[TrackId],
    stepIndex: number,
    stepDur: number,
    maxSteps: number,
    gate: number,
  ): number {
    let distance = 1;
    while (distance < 16 && !steps[(stepIndex + distance) % 16]?.on) distance++;
    const count = Math.min(distance, maxSteps);
    return Math.max(0.055, count * stepDur * gate);
  }

  private scheduleVoices(
    time: number,
    step: number,
    pattern: Pattern,
    stepDur: number,
    rig: Rig,
    kit: SoundProfile,
    energy: number,
  ): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const velocity = 0.82 + 0.18 * clamp(energy, 0, 1);
    const tracks = rig.tracks;

    if (pattern.kick[step]?.on) this.kick(time, tracks.kick.input, kit);
    if (pattern.snare[step]?.on) this.snare(time, tracks.snare.input, kit, velocity);
    if (pattern.hat[step]?.on) this.hat(time, tracks.hat.input, kit, velocity);

    if (pattern.bass[step]?.on) {
      const note = pattern.bass[step].note ?? 36;
      const dur = this.sustainedDuration(pattern.bass, step, stepDur, 4, 0.9);
      this.bass(time, note, dur, tracks.bass.input, kit, velocity);
    }
    if (pattern.chords[step]?.on) {
      const notes = pattern.chords[step].notes ?? [60, 63, 67];
      const dur = this.sustainedDuration(pattern.chords, step, stepDur, 8, 0.94);
      this.chord(time, notes, dur, tracks.chords.input, kit, velocity);
    }
    if (pattern.lead[step]?.on) {
      const note = pattern.lead[step].note ?? 72;
      const dur = this.sustainedDuration(pattern.lead, step, stepDur, 2, 0.88);
      this.lead(time, note, dur, tracks.lead.input, kit, velocity);
    }
    if (pattern.pad[step]?.on) {
      const notes = pattern.pad[step].notes ?? [48, 51, 55];
      const dur = this.sustainedDuration(pattern.pad, step, stepDur, 16, 0.98);
      this.pad(time, notes, dur, tracks.pad.input, kit, velocity);
    }
    for (const guitarId of GUITAR_TRACK_IDS) {
      const guitarSteps = pattern[guitarId];
      if (!guitarSteps?.[step]?.on) continue;
      const stepData = guitarSteps[step];
      const notes = stepData.notes && stepData.notes.length > 0 ? stepData.notes : [stepData.note ?? 48];
      const dur = this.sustainedDuration(guitarSteps, step, stepDur, 4, 0.92);
      this.guitar(time, notes, dur, tracks[guitarId].input, kit, velocity);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Инструменты                                                         */
  /* ------------------------------------------------------------------ */

  private noiseSource(): AudioBufferSourceNode | null {
    const ctx = this.offline?.ctx ?? this.ctx;
    const buffer = this.offline?.noise ?? this.noiseBuffer;
    if (!ctx || !buffer) return null;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    return source;
  }

  private kick(t: number, out: AudioNode, kit: SoundProfile): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const decay = clamp(kit.kickDecay, 0.18, 0.8);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kit.kickFreq * 3.5, t);
    osc.frequency.exponentialRampToValueAtTime(kit.kickFreq, t + 0.075);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, kit.kickFreq * 0.88), t + decay);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.95, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.4, t + Math.min(0.12, decay * 0.36));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.04);

    if (kit.kickClick > 0.01) {
      const noise = this.noiseSource();
      if (noise) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 1800;
        const clickGain = ctx.createGain();
        clickGain.gain.setValueAtTime(0.22 * kit.kickClick, t);
        clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.016);
        noise.connect(filter);
        filter.connect(clickGain);
        clickGain.connect(out);
        noise.start(t, Math.random() * 1.2);
        noise.stop(t + 0.03);
      }
    }
  }

  private snare(t: number, out: AudioNode, kit: SoundProfile, velocity: number): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const decay = clamp(kit.snareDecay, 0.08, 0.45);

    const noise = this.noiseSource();
    if (noise) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1100;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 7200;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.82 * kit.snareNoise * velocity, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.2 * velocity, t + decay * 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      noise.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      noise.start(t, Math.random() * 1.1);
      noise.stop(t + decay + 0.03);
    }

    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(kit.snareTone * 1.65, t);
    body.frequency.exponentialRampToValueAtTime(kit.snareTone, t + 0.035);
    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.exponentialRampToValueAtTime(0.48 * velocity, t + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.07, decay * 0.62));
    body.connect(bodyGain);
    bodyGain.connect(out);
    body.start(t);
    body.stop(t + decay + 0.03);
  }

  private hat(t: number, out: AudioNode, kit: SoundProfile, velocity: number): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const noise = this.noiseSource();
    if (!noise) return;
    const decay = clamp(kit.hatDecay, 0.025, 0.28);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6800;
    const band = ctx.createBiquadFilter();
    band.type = 'peaking';
    band.frequency.value = 9800;
    band.Q.value = 1.2;
    band.gain.value = 5;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.42 * velocity, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    noise.connect(hp);
    hp.connect(band);
    band.connect(gain);
    gain.connect(out);
    noise.start(t, Math.random() * 1.2);
    noise.stop(t + decay + 0.02);
  }

  private bass(t: number, note: number, dur: number, out: AudioNode, kit: SoundProfile, velocity: number): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const freq = midiToFreq(note);
    const end = t + dur;

    const osc = ctx.createOscillator();
    osc.type = kit.bassWave;
    osc.frequency.value = freq;

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = freq / 2;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = kit.bassQ;
    const cutoff = clamp(kit.bassCutoff, 120, 2400);
    filter.frequency.setValueAtTime(Math.min(9000, cutoff * 2.7), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.9), t + Math.min(0.18, Math.max(0.05, dur * 0.5)));

    const amp = ctx.createGain();
    const peak = 0.62 * velocity;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(peak, t + 0.007);
    amp.gain.exponentialRampToValueAtTime(peak * 0.72, t + Math.min(0.24, Math.max(0.03, dur * 0.65)));
    amp.gain.exponentialRampToValueAtTime(0.0001, end + 0.055);

    const subGain = ctx.createGain();
    subGain.gain.value = kit.bassSub;
    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.62;

    osc.connect(mainGain);
    mainGain.connect(filter);
    filter.connect(amp);
    sub.connect(subGain);
    subGain.connect(amp);
    amp.connect(out);

    osc.start(t);
    sub.start(t);
    osc.stop(end + 0.1);
    sub.stop(end + 0.1);
  }

  private chord(t: number, notes: number[], dur: number, out: AudioNode, kit: SoundProfile, velocity: number): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const end = t + dur;
    const total = end - t;
    const attack = clamp(kit.chordAttack, 0.005, Math.max(0.006, total * 0.3));
    const sustainT = Math.max(attack + 0.008, Math.min(total, attack + 0.1));
    // Время окончания — абсолютное (в секундах аудио-часов), а не длительность.
    const releaseAt = Math.max(t + sustainT + 0.02, end + 0.12);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.1;
    const cutoff = clamp(kit.chordCutoff, 300, 7000);
    filter.frequency.setValueAtTime(Math.min(11000, cutoff * 1.5), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.78), t + Math.max(attack + 0.02, Math.min(total, 0.35)));

    const amp = ctx.createGain();
    const peak = 0.95 * velocity;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(peak, t + attack);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.62), t + sustainT);
    amp.gain.exponentialRampToValueAtTime(0.0001, releaseAt);
    filter.connect(amp);
    amp.connect(out);

    for (const note of notes) {
      for (const detune of [-6, 6]) {
        const osc = ctx.createOscillator();
        osc.type = kit.chordWave;
        osc.frequency.value = midiToFreq(note);
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = 0.15;
        osc.connect(g);
        g.connect(filter);
        osc.start(t);
        osc.stop(releaseAt + 0.04);
      }
    }
  }

  private lead(t: number, note: number, dur: number, out: AudioNode, kit: SoundProfile, velocity: number): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const total = Math.max(0.08, dur);
    const attack = 0.008;
    const sustainT = Math.max(attack + 0.01, Math.min(total, total * 0.7));
    const releaseAt = t + total + clamp(kit.leadRelease, 0.03, 0.35);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.4;
    const cutoff = clamp(kit.leadCutoff, 500, 6500);
    filter.frequency.setValueAtTime(Math.min(10000, cutoff * 1.5), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, cutoff * 0.82), t + Math.min(0.16, total));

    const amp = ctx.createGain();
    const peak = 0.58 * velocity;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(peak, t + attack);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.68), t + sustainT);
    amp.gain.exponentialRampToValueAtTime(0.0001, releaseAt);

    const freq = midiToFreq(note);

    const osc = ctx.createOscillator();
    osc.type = kit.leadWave;
    osc.frequency.value = freq;
    const oscLevel = ctx.createGain();
    oscLevel.gain.value = 0.78;
    osc.connect(oscLevel);
    oscLevel.connect(filter);

    // Мягкий синус на октаву ниже добавляет телу.
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.value = freq / 2;
    const bodyLevel = ctx.createGain();
    bodyLevel.gain.value = 0.28;
    body.connect(bodyLevel);
    bodyLevel.connect(filter);

    filter.connect(amp);
    amp.connect(out);

    osc.start(t);
    body.start(t);
    osc.stop(releaseAt + 0.05);
    body.stop(releaseAt + 0.05);
  }

  /** Гитара: щипок струны с лёгким строем, фильтром и перегрузом по пресету. */
  private guitar(t: number, notes: number[], dur: number, out: AudioNode, kit: SoundProfile, velocity: number): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const decay = clamp(kit.guitarDecay, 0.15, 1.4);
    const total = Math.min(2.4, Math.max(dur * 1.5, decay * 0.7));
    const drive = clamp(kit.guitarDrive, 0, 1);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.1;
    const cutoff = clamp(kit.guitarCutoff, 500, 6500);
    filter.frequency.setValueAtTime(Math.min(9000, cutoff * 1.8), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(300, cutoff * 0.75), t + Math.min(0.35, total * 0.6));

    let chainOut: AudioNode = filter;
    if (drive > 0.02) {
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      const amount = 1 + drive * 18;
      const norm = Math.tanh(amount);
      for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * amount) / norm;
      }
      shaper.curve = curve;
      shaper.oversample = this.offline ? 'none' : '2x';
      filter.connect(shaper);
      chainOut = shaper;
    }

    const amp = ctx.createGain();
    const peak = (drive > 0.4 ? 0.4 : 0.6) * velocity;
    const attack = 0.006;
    const hold = Math.max(attack + 0.02, Math.min(total, 0.09));
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(peak, t + attack);
    amp.gain.exponentialRampToValueAtTime(peak * 0.55, t + hold);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + total + 0.08);
    chainOut.connect(amp);
    amp.connect(out);

    // Струны аккорда звучат с крошечной задержкой — как удар по струнам.
    notes.slice(0, 6).forEach((note, index) => {
      const start = t + index * 0.014;
      const freq = midiToFreq(note);
      const voices: Array<[OscillatorType, number, number]> = [
        [kit.guitarWave, -4, 0.5],
        ['sine', 4, 0.22],
      ];
      for (const [type, detune, level] of voices) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = level;
        osc.connect(g);
        g.connect(filter);
        osc.start(start);
        osc.stop(t + total + 0.1);
      }
    });
  }

  private pad(t: number, notes: number[], dur: number, out: AudioNode, kit: SoundProfile, velocity: number): void {
    const ctx = this.offline?.ctx ?? this.ctx;
    if (!ctx) return;
    const total = Math.max(0.12, dur);
    const attack = clamp(kit.padAttack, 0.05, Math.max(0.06, total * 0.55));
    const sustainT = Math.max(attack + 0.02, Math.min(total, attack + 0.25));
    const releaseAt = Math.max(t + sustainT + 0.05, t + total + 0.38);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    const cutoff = clamp(kit.padCutoff, 250, 3800);
    filter.frequency.setValueAtTime(Math.max(160, cutoff * 0.7), t);
    filter.frequency.linearRampToValueAtTime(cutoff * 1.15, t + attack);
    filter.frequency.exponentialRampToValueAtTime(Math.max(160, cutoff * 0.78), releaseAt);

    const amp = ctx.createGain();
    const peak = 0.82 * velocity;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(peak, t + attack);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.7), t + sustainT);
    amp.gain.exponentialRampToValueAtTime(0.0001, releaseAt);
    filter.connect(amp);
    amp.connect(out);

    for (const note of notes) {
      for (const detune of [-8, 8]) {
        const osc = ctx.createOscillator();
        osc.type = kit.padWave;
        osc.frequency.value = midiToFreq(note);
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = 0.12;
        osc.connect(g);
        g.connect(filter);
        osc.start(t);
        osc.stop(releaseAt + 0.05);
      }
    }
  }
}

export const engine = new AudioEngine();
