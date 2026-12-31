import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, Loader2, Mic, Play, Square, Trash2, Upload, Volume2, VolumeX, X } from 'lucide-react';
import type { StudioAudioClip, StudioAudioClipRuntime } from '../types';
import { engine } from '../audio/engine';
import { computePeaks, saveClipBlob } from '../lib/audioStore';
import { playClipSet, stopClipPlayback } from '../lib/clipPlayer';

interface AudioTracksProps {
  clips: StudioAudioClipRuntime[];
  loopSeconds: number;
  bpm: number;
  bars: number;
  /** Открыта ли вкладка «Студия»: при уходе с неё микрофон выключается. */
  active: boolean;
  onAdd: (clip: StudioAudioClipRuntime) => void;
  onUpdate: (id: string, patch: Partial<StudioAudioClip>) => void;
  onRemove: (id: string) => void;
  /** Запускает луп, чтобы сразу услышать запись вместе с музыкой. */
  onStartLoop: () => void;
}

type MicStatus = 'idle' | 'requesting' | 'ready' | 'recording' | 'processing';

const MAX_UPLOAD_MINUTES = 5;
const MAX_UPLOAD_BYTES = 60 * 1024 * 1024;

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatSeconds(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0.0 с';
  if (value >= 60) {
    const minutes = Math.floor(value / 60);
    const seconds = Math.round(value % 60);
    return `${minutes} мин ${seconds} с`;
  }
  return `${value.toFixed(1)} с`;
}

function micErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Браузер не дал доступ к микрофону. Нажми на значок замка рядом с адресом сайта, разреши микрофон и попробуй ещё раз. На телефоне проверь, что сайт открыт по https, и разреши микрофон в настройках браузера.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'Микрофон не найден. Подключи микрофон или гарнитуру и нажми «Попробовать снова».';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Микрофон занят другим приложением. Закрой его и попробуй ещё раз.';
  }
  return 'Не удалось включить микрофон. Проверь, что он подключён и разрешён в настройках браузера, и попробуй ещё раз.';
}

interface ClipTimelineProps {
  clips: StudioAudioClipRuntime[];
  loopSeconds: number;
  bars: number;
  onUpdate: (id: string, patch: Partial<StudioAudioClip>) => void;
}

/** Общий таймлайн: линейка лупа и все аудиодорожки на одной шкале времени. */
function ClipTimeline({ clips, loopSeconds, bars, onUpdate }: ClipTimelineProps) {
  const playheadRef = useRef<HTMLDivElement>(null);
  const loopSteps = Math.max(1, bars) * 16;
  const maxEnd = clips.reduce((max, clip) => Math.max(max, clip.startSec + clip.duration), 0);
  const span = Math.max(loopSeconds, maxEnd, 0.5);
  const loopRatio = Math.min(100, (loopSeconds / span) * 100);
  const totalBeats = Math.max(1, bars) * 4;
  const beatSec = loopSeconds / totalBeats;
  const spanRef = useRef(span);
  const loopStepsRef = useRef(loopSteps);
  const loopSecondsRef = useRef(loopSeconds);
  spanRef.current = span;
  loopStepsRef.current = loopSteps;
  loopSecondsRef.current = loopSeconds;

  // Бегунок показывает, где сейчас играет луп.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = playheadRef.current;
      if (el) {
        const state = engine.getState();
        const phase =
          state.playing && state.mode === 'loop' && state.sourceId === 'studio'
            ? engine.getLoopSeconds(loopStepsRef.current)
            : null;
        if (phase === null) {
          el.style.opacity = '0';
        } else {
          el.style.opacity = '1';
          el.style.left = `${Math.min(100, (phase / spanRef.current) * 100)}%`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="audio-timeline" data-testid="audio-timeline">
      <div className="timeline-head">
        <span className="timeline-title">Общий таймлайн лупа</span>
        <span className="timeline-hint">
          Луп: {bars === 1 ? '1 такт' : `${bars} такта`} · {formatSeconds(loopSeconds)}. Каждый блок — аудиодорожка;
          тяни его по линейке, чтобы сдвинуть старт.
        </span>
      </div>

      <div className="timeline-body">
        <div className="timeline-ruler" data-testid="timeline-ruler">
          <div className="timeline-loop-shade" style={{ width: `${loopRatio}%` }} />
          {Array.from({ length: totalBeats + 1 }, (_, beat) => {
            const left = Math.min(100, (beat * beatSec) / span * 100);
            const isBar = beat % 4 === 0;
            return (
              <span
                key={beat}
                className={`timeline-tick ${isBar ? 'is-bar' : ''}`}
                style={{ left: `${left}%` }}
              >
                {isBar && beat < totalBeats && <em>{bars > 1 ? `Такт ${beat / 4 + 1}` : `Доля ${beat + 1}`}</em>}
              </span>
            );
          })}
          <span className="timeline-loop-end" style={{ left: `${loopRatio}%` }}>
            <em>{span > loopSeconds * 1.02 ? 'конец лупа' : ''}</em>
          </span>
        </div>

        <div className="timeline-lanes">
          {clips.map((clip, index) => {
            const left = Math.min(100, (clip.startSec / span) * 100);
            const width = Math.max(2, Math.min(100 - left, (clip.duration / span) * 100));
            const minGap = Math.min(0.15, Math.max(0.04, clip.duration / 2));
            const trimStart = clampNumber(clip.trimStart, 0, Math.max(0, clip.trimEnd - minGap));
            const trimEnd = clampNumber(clip.trimEnd, trimStart + minGap, Math.max(trimStart + minGap, clip.duration));
            return (
              <div className="timeline-lane" key={clip.id} data-testid={`timeline-lane-${index}`}>
                <div
                  className={`timeline-block is-${clip.source} ${clip.mute ? 'is-muted' : ''}`}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  data-testid={`timeline-clip-${index}`}
                  data-source={clip.source}
                  data-start={clip.startSec.toFixed(2)}
                  data-duration={clip.duration.toFixed(2)}
                  role="button"
                  aria-label={`${clip.name}, ${clip.source === 'record' ? 'запись с микрофона' : 'загруженный файл'}, старт ${clip.startSec.toFixed(2)} секунд. Потяни, чтобы сдвинуть.`}
                  title={`${clip.name} · старт ${clip.startSec.toFixed(2)} с · длина ${clip.duration.toFixed(2)} с`}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    const lane = event.currentTarget.parentElement;
                    const rect = lane?.getBoundingClientRect();
                    if (!rect || rect.width <= 0) return;
                    const startX = event.clientX;
                    const startSec = clip.startSec;
                    const widthPx = rect.width;
                    const totalSec = spanRef.current;
                    try {
                      event.currentTarget.setPointerCapture(event.pointerId);
                    } catch {
                      /* указатель уже отпущен */
                    }
                    const move = (moveEvent: PointerEvent) => {
                      const delta = ((moveEvent.clientX - startX) / widthPx) * totalSec;
                      const next = clampNumber(startSec + delta, 0, loopSecondsRef.current);
                      onUpdate(clip.id, { startSec: Math.round(next * 100) / 100 });
                    };
                    const up = () => {
                      window.removeEventListener('pointermove', move);
                      window.removeEventListener('pointerup', up);
                      window.removeEventListener('pointercancel', up);
                    };
                    window.addEventListener('pointermove', move);
                    window.addEventListener('pointerup', up);
                    window.addEventListener('pointercancel', up);
                  }}
                >
                  <span className="timeline-block-label">
                    <b>{clip.source === 'record' ? 'Микрофон' : 'Файл'}</b>
                    <span>{clip.name}</span>
                  </span>
                  <span className="timeline-wave" aria-hidden="true">
                    {clip.peaks.map((peak, barIndex) => {
                      const time = (barIndex / clip.peaks.length) * clip.duration;
                      const inTrim = time >= trimStart && time <= trimEnd;
                      return (
                        <i
                          key={barIndex}
                          className={inTrim ? 'is-in-trim' : ''}
                          style={{ height: `${Math.max(8, Math.round(peak * 100))}%` }}
                        />
                      );
                    })}
                  </span>
                </div>
              </div>
            );
          })}
          {span > loopSeconds * 1.02 && (
            <div className="timeline-outside" style={{ left: `${loopRatio}%` }} aria-hidden="true" />
          )}
        </div>
        <div className="timeline-playhead" ref={playheadRef} data-testid="timeline-playhead" aria-hidden="true" />
      </div>
    </div>
  );
}

interface ClipCardProps {
  clip: StudioAudioClipRuntime;
  index: number;
  loopSeconds: number;
  onUpdate: (id: string, patch: Partial<StudioAudioClip>) => void;
  onRemove: (id: string) => void;
}

/** Одна аудиодорожка: форма волны, старт в лупе, обрезка, громкость и mute. */
function ClipCard({ clip, index, loopSeconds, onUpdate, onRemove }: ClipCardProps) {
  const waveRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startSec: number; width: number } | null>(null);
  const minGap = Math.min(0.15, Math.max(0.04, clip.duration / 2));
  const trimStart = clampNumber(clip.trimStart, 0, Math.max(0, clip.trimEnd - minGap));
  const trimEnd = clampNumber(clip.trimEnd, trimStart + minGap, Math.max(trimStart + minGap, clip.duration));
  const startMax = Math.max(0.5, loopSeconds);
  const clipped = trimEnd - trimStart;
  const [solo, setSolo] = useState(false);
  const soloTimerRef = useRef(0);

  useEffect(() => {
    return () => {
      if (soloTimerRef.current) window.clearTimeout(soloTimerRef.current);
    };
  }, []);

  /** Прослушать дорожку отдельно от лупа и остальных записей. */
  const toggleSolo = () => {
    if (solo) {
      if (soloTimerRef.current) window.clearTimeout(soloTimerRef.current);
      stopClipPlayback();
      setSolo(false);
      return;
    }
    const buffer = clip.buffer;
    if (!buffer) return;
    if (soloTimerRef.current) window.clearTimeout(soloTimerRef.current);
    const ok = playClipSet([{ buffer, trimStart: clip.trimStart, trimEnd: clip.trimEnd, gain: clip.gain }], {
      onEnd: () => {
        if (soloTimerRef.current) window.clearTimeout(soloTimerRef.current);
        setSolo(false);
      },
    });
    if (ok) {
      setSolo(true);
      soloTimerRef.current = window.setTimeout(() => setSolo(false), Math.max(0.1, clipped) * 1000 + 600);
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = waveRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startSec: clip.startSec, width: rect.width };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* указатель уже отпущен */
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = ((event.clientX - drag.startX) / drag.width) * startMax;
    const next = clampNumber(drag.startSec + delta, 0, startMax);
    onUpdate(clip.id, { startSec: Math.round(next * 100) / 100 });
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  return (
    <article
      className={`audio-clip ${clip.mute ? 'is-muted' : ''}`}
      data-testid={`audio-clip-${index}`}
      data-clip-id={clip.id}
      data-start={clip.startSec.toFixed(2)}
      data-duration={clip.duration.toFixed(2)}
      data-source={clip.source}
    >
      <header className="audio-clip-head">
        <span className={`audio-clip-badge is-${clip.source}`}>{clip.source === 'record' ? 'Микрофон' : 'Файл'}</span>
        <input
          className="audio-clip-name"
          type="text"
          value={clip.name}
          maxLength={40}
          aria-label="Название аудиодорожки"
          onChange={(event) => onUpdate(clip.id, { name: event.target.value })}
          data-testid={`clip-name-${index}`}
        />
        <span className="audio-clip-meta">
          {formatSeconds(clipped)} из {formatSeconds(clip.duration)}
        </span>
        <div className="audio-clip-actions">
          <button
            type="button"
            className={`track-mute ${solo ? '' : 'is-muted'}`}
            onClick={toggleSolo}
            disabled={!clip.buffer}
            aria-pressed={solo}
            title={solo ? 'Остановить прослушивание' : 'Прослушать дорожку отдельно'}
            data-testid={`clip-solo-${index}`}
          >
            {solo ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
            <span>{solo ? 'Стоп' : 'Прослушать'}</span>
          </button>
          <button
            type="button"
            className={`track-mute ${clip.mute ? 'is-muted' : ''}`}
            onClick={() => onUpdate(clip.id, { mute: !clip.mute })}
            aria-pressed={clip.mute}
            title={clip.mute ? 'Включить звук дорожки' : 'Приглушить дорожку'}
            data-testid={`clip-mute-${index}`}
          >
            {clip.mute ? <VolumeX size={13} /> : <Volume2 size={13} />}
            <span>{clip.mute ? 'Вкл' : 'Mute'}</span>
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-dark icon-btn-danger"
            onClick={() => onRemove(clip.id)}
            aria-label={`Удалить аудиодорожку ${clip.name}`}
            title="Удалить дорожку"
            data-testid={`clip-delete-${index}`}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </header>

      {clip.buffer === null && (
        <p className="audio-clip-missing" role="status">
          Звук этой дорожки не найден в этом браузере — настройки сохранились, но файл не загружен.
        </p>
      )}

      <div
        className="audio-wave"
        ref={waveRef}
        role="img"
        aria-label={`Форма волны: ${clip.name}. Потяни в сторону, чтобы сдвинуть по таймлайну`}
        title="Потяни в сторону, чтобы сдвинуть дорожку по таймлайну"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        data-testid={`clip-wave-${index}`}
      >
        {clip.peaks.map((peak, barIndex) => {
          const time = (barIndex / clip.peaks.length) * clip.duration;
          const inTrim = time >= trimStart && time <= trimEnd;
          return (
            <i
              key={barIndex}
              className={`audio-wave-bar ${inTrim ? 'is-trimmed-in' : ''}`}
              style={{ height: `${Math.max(6, Math.round(peak * 100))}%` }}
            />
          );
        })}
        <span className="audio-wave-loop" style={{ left: `${Math.round((clip.startSec / startMax) * 100)}%` }} />
      </div>

      <div className="audio-clip-controls">
        <label className="audio-control">
          <span>
            Старт в лупе <strong data-testid={`clip-start-value-${index}`}>{clip.startSec.toFixed(2)} с</strong>
          </span>
          <input
            type="range"
            min={0}
            max={startMax}
            step={0.01}
            value={clampNumber(clip.startSec, 0, startMax)}
            onChange={(event) => onUpdate(clip.id, { startSec: Number(event.target.value) })}
            aria-label="Старт дорожки в лупе"
            data-testid={`clip-start-${index}`}
          />
        </label>
        <label className="audio-control">
          <span>
            Обрезка начала <strong>{trimStart.toFixed(2)} с</strong>
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, clip.duration - minGap)}
            step={0.01}
            value={trimStart}
            onChange={(event) => {
              const next = clampNumber(Number(event.target.value), 0, Math.max(0, clip.trimEnd - minGap));
              onUpdate(clip.id, { trimStart: next });
            }}
            aria-label="Обрезка начала"
            data-testid={`clip-trim-start-${index}`}
          />
        </label>
        <label className="audio-control">
          <span>
            Обрезка конца <strong>{trimEnd.toFixed(2)} с</strong>
          </span>
          <input
            type="range"
            min={Math.min(clip.duration, trimStart + minGap)}
            max={clip.duration}
            step={0.01}
            value={trimEnd}
            onChange={(event) => onUpdate(clip.id, { trimEnd: Number(event.target.value) })}
            aria-label="Обрезка конца"
            data-testid={`clip-trim-end-${index}`}
          />
        </label>
        <label className="audio-control audio-control-gain">
          <span>
            Громкость <strong>{Math.round(clip.gain * 100)}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={150}
            step={1}
            value={Math.round(clip.gain * 100)}
            onChange={(event) => onUpdate(clip.id, { gain: Number(event.target.value) / 100 })}
            aria-label="Громкость аудиодорожки"
            data-testid={`clip-gain-${index}`}
          />
        </label>
      </div>
    </article>
  );
}

/** Запись с микрофона, загрузка аудиофайлов и список аудиодорожек студии. */
export function AudioTracks({ clips, loopSeconds, bpm, bars, active, onAdd, onUpdate, onRemove, onStartLoop }: AudioTracksProps) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [micStatus, setMicStatus] = useState<MicStatus>('idle');
  const [micError, setMicError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [inputLevel, setInputLevel] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef(0);
  const recordStartRef = useRef(0);
  const pendingStartRef = useRef(0);
  const wasPlayingRef = useRef(false);
  const discardRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const clipsCountRef = useRef(clips.length);
  clipsCountRef.current = clips.length;
  const alignRef = useRef({ bpm, bars, loopSeconds });
  alignRef.current = { bpm, bars, loopSeconds };

  const stopMeter = () => {
    if (meterRafRef.current) cancelAnimationFrame(meterRafRef.current);
    meterRafRef.current = 0;
    if (meterCtxRef.current) {
      void meterCtxRef.current.close().catch(() => undefined);
      meterCtxRef.current = null;
    }
    setInputLevel(0);
  };

  const stopStream = () => {
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
  };

  const startMeter = (stream: MediaStream) => {
    stopMeter();
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      meterCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.5;
      source.connect(analyser);
      const buffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      const tick = () => {
        analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
        const rms = Math.sqrt(sum / buffer.length);
        setInputLevel(clampNumber(rms * 3.2, 0, 1));
        meterRafRef.current = requestAnimationFrame(tick);
      };
      meterRafRef.current = requestAnimationFrame(tick);
    } catch {
      /* шкала уровня не критична для записи */
    }
  };

  const initMic = async (wantedDeviceId?: string) => {
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!window.isSecureContext || !md?.getUserMedia) {
      setMicStatus('idle');
      setMicError('Запись с микрофона работает только на защищённом адресе (https) или на localhost. Открой сайт по https и попробуй снова.');
      return;
    }
    setMicStatus('requesting');
    setMicError(null);
    stopMeter();
    stopStream();
    try {
      const constraints: MediaStreamConstraints = {
        audio: wantedDeviceId
          ? { deviceId: { exact: wantedDeviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
          : { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      };
      const stream = await md.getUserMedia(constraints);
      if (!active) {
        for (const track of stream.getTracks()) track.stop();
        setMicStatus('idle');
        return;
      }
      streamRef.current = stream;
      startMeter(stream);
      const currentId = stream.getAudioTracks()[0]?.getSettings().deviceId ?? wantedDeviceId ?? '';
      setDeviceId(currentId);
      try {
        const list = await md.enumerateDevices();
        setDevices(list.filter((item) => item.kind === 'audioinput'));
      } catch {
        setDevices([]);
      }
      setMicStatus('ready');
    } catch (error) {
      stopStream();
      setMicStatus('idle');
      setMicError(micErrorMessage(error));
    }
  };

  const clearRecordTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = 0;
    }
  };

  const finishRecording = async () => {
    clearRecordTimer();
    const recorder = recorderRef.current;
    const chunks = chunksRef.current;
    chunksRef.current = [];
    recorderRef.current = null;
    if (discardRef.current) {
      discardRef.current = false;
      setMicStatus(streamRef.current ? 'ready' : 'idle');
      setElapsed(0);
      return;
    }
    const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
    if (blob.size === 0) {
      setMicStatus('ready');
      setElapsed(0);
      setMicError('Запись получилась пустой. Попробуй ещё раз и подержи запись подольше.');
      return;
    }
    try {
      const buffer = await engine.decodeAudioBlob(blob);
      if (buffer.duration < 0.15) {
        setMicStatus('ready');
        setElapsed(0);
        setMicError('Запись слишком короткая. Нажми «Начать запись» и подержи её хотя бы секунду.');
        return;
      }
      const id = `voice-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      const clip: StudioAudioClipRuntime = {
        id,
        name: `Голос ${clipsCountRef.current + 1}`,
        startSec: Math.round(pendingStartRef.current * 100) / 100,
        trimStart: 0,
        trimEnd: buffer.duration,
        duration: buffer.duration,
        gain: 0.9,
        mute: false,
        source: 'record',
        buffer,
        peaks: computePeaks(buffer),
      };
      let saved = true;
      try {
        await saveClipBlob(id, blob);
      } catch {
        saved = false;
      }
      onAdd(clip);
      setNotice(
        `Голос записан (${formatSeconds(buffer.duration)}). Старт выровнен на ближайшую долю лупа.${saved ? '' : ' Звук не удалось сохранить в браузере — после перезагрузки проекта его придётся записать снова.'}`,
      );
      setMicStatus('ready');
      setElapsed(0);
      if (!wasPlayingRef.current) onStartLoop();
    } catch {
      setMicStatus('ready');
      setElapsed(0);
      setMicError('Не удалось обработать запись. Попробуй ещё раз или проверь микрофон.');
    }
  };

  const startRecording = () => {
    if (!streamRef.current || micStatus !== 'ready') return;
    if (typeof MediaRecorder === 'undefined') {
      setMicError('Этот браузер не умеет записывать звук. Открой сайт в Chrome, Firefox или Safari.');
      return;
    }
    const { bpm: actualBpm, bars: actualBars, loopSeconds: actualLoop } = alignRef.current;
    const beat = 60 / Math.max(40, actualBpm);
    const loopSteps = Math.max(1, actualBars) * 16;
    const phase = engine.getLoopSeconds(loopSteps);
    let startSec = 0;
    if (phase !== null) {
      const nearestBeat = Math.round(phase / beat);
      startSec = ((nearestBeat * beat) % Math.max(0.5, actualLoop)) || 0;
    }
    pendingStartRef.current = startSec;
    wasPlayingRef.current = phase !== null;
    discardRef.current = false;
    try {
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(
        (candidate) => typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(candidate),
      );
      const recorder = mime ? new MediaRecorder(streamRef.current, { mimeType: mime }) : new MediaRecorder(streamRef.current);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        void finishRecording();
      };
      recorder.onerror = () => {
        clearRecordTimer();
        setMicStatus('ready');
        setMicError('Запись прервалась. Попробуй ещё раз.');
      };
      recorderRef.current = recorder;
      recorder.start();
      recordStartRef.current = performance.now();
      setElapsed(0);
      setMicError(null);
      setNotice(null);
      setMicStatus('recording');
      timerRef.current = window.setInterval(() => {
        setElapsed((performance.now() - recordStartRef.current) / 1000);
      }, 100);
    } catch {
      setMicError('Не удалось начать запись. Проверь микрофон и попробуй ещё раз.');
    }
  };

  const stopRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    setMicStatus('processing');
    clearRecordTimer();
    try {
      recorder.stop();
    } catch {
      setMicStatus('ready');
    }
  };

  const openRecorder = () => {
    setPanelOpen(true);
    setNotice(null);
    void initMic(deviceId || undefined);
  };

  const retryMic = () => {
    void initMic(deviceId || undefined);
  };

  const closeRecorder = () => {
    if (micStatus === 'recording' || micStatus === 'processing') return;
    clearRecordTimer();
    stopMeter();
    stopStream();
    setPanelOpen(false);
    setMicStatus('idle');
    setMicError(null);
    setElapsed(0);
  };

  const handleDeviceChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value;
    setDeviceId(next);
    if (micStatus === 'ready') void initMic(next);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setNotice(null);
    const looksAudio = /\.(mp3|wav|ogg|m4a|mp4)$/i.test(file.name) || /^audio\//i.test(file.type);
    if (!looksAudio) {
      setUploadError('Это не аудиофайл. Подойдут MP3, WAV, OGG или M4A.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Файл больше 60 МБ. Выбери файл короче — до 5 минут звука.');
      event.target.value = '';
      return;
    }
    setUploading(true);
    try {
      const buffer = await engine.decodeAudioBlob(file);
      if (buffer.duration > MAX_UPLOAD_MINUTES * 60) {
        setUploadError(
          `Файл длится ${formatSeconds(buffer.duration)} — это больше 5 минут. Обрежь его до 5 минут и загрузи снова.`,
        );
        return;
      }
      const id = `upload-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      const name = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 40) || 'Звук';
      const clip: StudioAudioClipRuntime = {
        id,
        name,
        startSec: 0,
        trimStart: 0,
        trimEnd: buffer.duration,
        duration: buffer.duration,
        gain: 0.85,
        mute: false,
        source: 'upload',
        buffer,
        peaks: computePeaks(buffer),
      };
      try {
        await saveClipBlob(id, file);
      } catch {
        /* звук всё равно доступен до перезагрузки */
      }
      onAdd(clip);
      setNotice(`Звук «${name}» (${formatSeconds(buffer.duration)}) добавлен. Он звучит вместе с лупом.`);
    } catch {
      setUploadError('Не удалось прочитать файл. Проверь, что это MP3, WAV, OGG или M4A, и попробуй снова.');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  // Уход с вкладки «Студия» или закрытие страницы выключает микрофон.
  useEffect(() => {
    if (active) return;
    discardRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        /* уже остановлена */
      }
    }
    clearRecordTimer();
    stopMeter();
    stopStream();
    setPanelOpen(false);
    setMicStatus('idle');
    setElapsed(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    return () => {
      discardRef.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          /* уже остановлена */
        }
      }
      clearRecordTimer();
      stopMeter();
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="audio-tracks card" aria-label="Голос и звук" data-testid="audio-tracks">
      <header className="audio-tracks-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <Mic size={13} /> Голос и звук
          </span>
          <h2>Запиши голос или добавь свой звук</h2>
          <p className="audio-tracks-lead">
            Запись с микрофона и файлы MP3, WAV, OGG, M4A (до 5 минут) становятся аудиодорожками на одном общем таймлайне:
            видно, где каждая звучит в лупе. Дорожки звучат вместе с лупом, сохраняются в проектах и попадают в экспорт WAV.
          </p>
        </div>
        <div className="audio-tracks-actions">
          <button
            type="button"
            className={`btn btn-primary ${panelOpen ? 'is-playing' : ''}`}
            onClick={panelOpen ? closeRecorder : openRecorder}
            disabled={micStatus === 'recording' || micStatus === 'processing'}
            data-testid="record-open"
          >
            <Mic size={16} /> {panelOpen ? 'Скрыть запись' : 'Записать с микрофона'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            data-testid="audio-upload-button"
          >
            {uploading ? <Loader2 size={16} className="spin" /> : <Upload size={16} />}
            {uploading ? 'Читаю файл…' : 'Загрузить звук'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/m4a,.mp3,.wav,.ogg,.m4a"
            className="visually-hidden-file"
            onChange={(event) => void handleFileChange(event)}
            aria-label="Загрузить аудиофайл"
            data-testid="audio-upload-input"
            tabIndex={-1}
          />
        </div>
      </header>

      {uploadError && (
        <p className="audio-message is-error" role="alert" data-testid="audio-upload-error">
          <X size={15} /> {uploadError}
        </p>
      )}
      {notice && (
        <p className="audio-message is-ok" role="status" data-testid="audio-notice">
          <Check size={15} /> {notice}
        </p>
      )}

      {panelOpen && (
        <div className="recorder" data-testid="recorder">
          <div className="recorder-row">
            <label className="recorder-device">
              <span>Микрофон</span>
              <select
                value={deviceId}
                onChange={handleDeviceChange}
                disabled={micStatus !== 'ready' || devices.length === 0}
                aria-label="Выбор микрофона"
                data-testid="record-device"
              >
                {devices.length === 0 && <option value="">Микрофон по умолчанию</option>}
                {devices.map((device, index) => (
                  <option key={device.deviceId || index} value={device.deviceId}>
                    {device.label || `Микрофон ${index + 1}`}
                  </option>
                ))}
              </select>
            </label>

            <div className="recorder-meter-wrap">
              <span className="recorder-label">Уровень</span>
              <div
                className={`recorder-meter ${micStatus === 'recording' ? 'is-live' : ''}`}
                role="meter"
                aria-label="Уровень входящего звука"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(inputLevel * 100)}
                data-testid="record-meter"
                data-level={inputLevel.toFixed(2)}
              >
                <i style={{ width: `${Math.round(inputLevel * 100)}%` }} />
              </div>
            </div>

            <div className="recorder-timer" aria-live="off">
              <span className="recorder-label">Время</span>
              <strong data-testid="record-timer">
                {Math.floor(elapsed / 60)}:{Math.floor(elapsed % 60)
                  .toString()
                  .padStart(2, '0')}
                .{Math.floor((elapsed % 1) * 10)}
              </strong>
            </div>

            <div className="recorder-buttons">
              {micStatus === 'requesting' && (
                <span className="recorder-state">
                  <Loader2 size={15} className="spin" /> Жду разрешение на микрофон…
                </span>
              )}
              {(micStatus === 'idle' || micStatus === 'ready') && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={startRecording}
                  disabled={micStatus !== 'ready'}
                  data-testid="record-start"
                >
                  <Mic size={16} /> Начать запись
                </button>
              )}
              {micStatus === 'recording' && (
                <button type="button" className="btn btn-primary is-playing" onClick={stopRecording} data-testid="record-stop">
                  <Square size={15} fill="currentColor" /> Остановить запись
                </button>
              )}
              {micStatus === 'processing' && (
                <span className="recorder-state">
                  <Loader2 size={15} className="spin" /> Обрабатываю запись…
                </span>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={closeRecorder}
                disabled={micStatus === 'recording' || micStatus === 'processing'}
                data-testid="record-close"
              >
                Закрыть
              </button>
            </div>
          </div>

          <p className="recorder-hint">
            Нажми «Начать запись» под играющим лупом: старт записи выровняется на ближайшую долю, а после остановки голос
            сразу зазвучит вместе с музыкой. Для записи вокала надень наушники — так микрофон не услышит луп.
          </p>

          {micError && (
            <div className="audio-message is-error recorder-error" role="alert" data-testid="record-error">
              <X size={16} />
              <span>{micError}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={retryMic} data-testid="record-retry">
                Попробовать снова
              </button>
            </div>
          )}
        </div>
      )}

      {clips.length === 0 ? (
        <p className="audio-empty">
          Пока нет аудиодорожек. Запиши голос с микрофона или загрузи готовый файл — дорожка появится на общем таймлайне
          лупа с формой волны, громкостью и обрезкой.
        </p>
      ) : (
        <>
          <ClipTimeline clips={clips} loopSeconds={loopSeconds} bars={bars} onUpdate={onUpdate} />
          <div className="audio-clip-list">
            {clips.map((clip, index) => (
              <ClipCard key={clip.id} clip={clip} index={index} loopSeconds={Math.max(loopSeconds, clip.startSec)} onUpdate={onUpdate} onRemove={onRemove} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
