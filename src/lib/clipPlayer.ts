/** Аудиодорожка для отдельного прослушивания или подложки под песню. */
export interface PlayableClip {
  buffer: AudioBuffer;
  trimStart: number;
  trimEnd: number;
  gain: number;
}

interface ActivePlayback {
  sources: AudioBufferSourceNode[];
  stop: () => void;
}

let ctx: AudioContext | null = null;
let active: ActivePlayback | null = null;

function getCtx(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Останавливает то, что сейчас играет отдельно от движка (соло или подложка). */
export function stopClipPlayback(): void {
  const current = active;
  active = null;
  current?.stop();
}

/**
 * Играет набор дорожек через Web Audio API: один раз (соло) или по кругу (вместе с песней).
 * Новый запуск сам останавливает предыдущий. Возвращает false, если запустить не удалось.
 */
export function playClipSet(clips: PlayableClip[], options: { loop?: boolean; onEnd?: () => void } = {}): boolean {
  stopClipPlayback();
  const audio = getCtx();
  if (!audio) return false;
  const valid = clips.filter(
    (clip) => clip.buffer && clip.buffer.duration > 0.02 && Math.min(clip.trimEnd, clip.buffer.duration) > Math.max(0, clip.trimStart) + 0.02,
  );
  if (valid.length === 0) return false;
  void audio.resume().catch(() => undefined);

  const sources: AudioBufferSourceNode[] = [];
  let finished = false;
  let remaining = valid.length;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (active?.sources === sources) active = null;
    options.onEnd?.();
  };
  const startAt = audio.currentTime + 0.03;

  for (const clip of valid) {
    const offset = Math.min(Math.max(0, clip.trimStart), Math.max(0, clip.buffer.duration - 0.02));
    const end = Math.min(clip.buffer.duration, Math.max(offset + 0.02, clip.trimEnd));
    const dur = end - offset;
    if (dur <= 0.02) {
      remaining -= 1;
      continue;
    }
    const src = audio.createBufferSource();
    src.buffer = clip.buffer;
    if (options.loop) {
      src.loop = true;
      src.loopStart = offset;
      src.loopEnd = end;
    }
    const gain = audio.createGain();
    gain.gain.value = Math.min(1.6, Math.max(0, clip.gain));
    src.connect(gain);
    gain.connect(audio.destination);
    if (options.loop) {
      src.start(startAt, offset);
    } else {
      src.start(startAt, offset, dur);
      src.onended = () => {
        remaining -= 1;
        if (remaining <= 0) finish();
      };
    }
    sources.push(src);
  }

  if (sources.length === 0) return false;
  active = {
    sources,
    stop: () => {
      for (const src of sources) {
        src.onended = null;
        try {
          src.stop();
        } catch {
          /* источник уже остановлен */
        }
        try {
          src.disconnect();
        } catch {
          /* уже отключён */
        }
      }
      if (active?.sources === sources) active = null;
    },
  };
  return true;
}
