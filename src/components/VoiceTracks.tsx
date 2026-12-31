import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Check, Loader2, Mic, Play, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import type { StudioAudioClip, StudioAudioClipRuntime } from '../types';
import { engine } from '../audio/engine';
import { computePeaks, saveClipBlob } from '../lib/audioStore';
import { playClipSet, stopClipPlayback } from '../lib/clipPlayer';
import { setVoiceWithSong, useVoiceMixIds } from '../lib/voiceMix';

interface VoiceTracksProps {
  /** Все аудиодорожки «Сетки»: записи с микрофона и загруженные файлы. */
  clips: StudioAudioClipRuntime[];
  /** Открыта ли вкладка, где стоит блок: при уходе с неё микрофон выключается. */
  active: boolean;
  /** Идёт песня: включённые дорожки звучат вместе с ней. */
  loopActive: boolean;
  onAdd: (clip: StudioAudioClipRuntime) => void;
  onUpdate: (id: string, patch: Partial<StudioAudioClip>) => void;
  onRemove: (id: string) => void;
  /** Префикс для data-testid, чтобы отличить блок в «Игре» и в курсе. */
  testPrefix: string;
}

type MicStatus = 'idle' | 'requesting' | 'ready' | 'recording' | 'processing';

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

/**
 * Запись голоса с микрофона (Web Audio API) и список голосовых дорожек.
 * Дорожку можно переименовать, прослушать отдельно, включить вместе с песней или удалить.
 */
export function VoiceTracks({ clips, active, loopActive, onAdd, onUpdate, onRemove, testPrefix }: VoiceTracksProps) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [micStatus, setMicStatus] = useState<MicStatus>('idle');
  const [micError, setMicError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [inputLevel, setInputLevel] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [soloId, setSoloId] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef(0);
  const recordStartRef = useRef(0);
  const discardRef = useRef(false);
  const soloTimerRef = useRef(0);
  const voiceClipsRef = useRef<StudioAudioClipRuntime[]>([]);
  voiceClipsRef.current = clips.filter((clip) => clip.source === 'record');

  const mixIds = useVoiceMixIds();

  const clearSoloTimer = () => {
    if (soloTimerRef.current) {
      window.clearTimeout(soloTimerRef.current);
      soloTimerRef.current = 0;
    }
  };

  const stopSolo = () => {
    clearSoloTimer();
    stopClipPlayback();
    setSoloId(null);
  };

  const toggleSolo = (clip: StudioAudioClipRuntime) => {
    if (soloId === clip.id) {
      stopSolo();
      return;
    }
    const buffer = clip.buffer;
    if (!buffer) return;
    clearSoloTimer();
    const offset = Math.max(0, clip.trimStart);
    const end = Math.min(buffer.duration, Math.max(offset + 0.02, clip.trimEnd));
    const dur = Math.max(0.1, end - offset);
    const ok = playClipSet([{ buffer, trimStart: clip.trimStart, trimEnd: clip.trimEnd, gain: clip.gain }], {
      onEnd: () => {
        clearSoloTimer();
        setSoloId(null);
      },
    });
    if (ok) {
      setSoloId(clip.id);
      soloTimerRef.current = window.setTimeout(() => setSoloId(null), dur * 1000 + 600);
    }
  };

  // Включённые дорожки звучат по кругу вместе с песней, пока идёт прогон.
  useEffect(() => {
    if (!loopActive || soloId !== null) return;
    const list = voiceClipsRef.current.filter(
      (clip): clip is StudioAudioClipRuntime & { buffer: AudioBuffer } =>
        clip.buffer !== null && !clip.mute && mixIds.includes(clip.id),
    );
    if (list.length === 0) return;
    playClipSet(list, { loop: true });
    return () => stopClipPlayback();
  }, [loopActive, clips, mixIds, soloId]);

  // Песня началась — отдельное прослушивание уступает место подложке.
  useEffect(() => {
    if (loopActive && soloId !== null) {
      clearSoloTimer();
      stopClipPlayback();
      setSoloId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loopActive]);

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
        name: `Голос ${voiceClipsRef.current.length + 1}`,
        startSec: 0,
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
        `Голос записан (${formatSeconds(buffer.duration)}). Дорожка «${clip.name}» в списке ниже: её можно переименовать, послушать отдельно или включить вместе с песней.${saved ? '' : ' Звук не удалось сохранить в браузере — после перезагрузки страницы его придётся записать снова.'}`,
      );
      setMicStatus('ready');
      setElapsed(0);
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

  /** Выключает микрофон и останавливает звук, если вкладка закрыта или страница ушла. */
  const shutdown = (discard: boolean) => {
    discardRef.current = discard;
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
    stopSolo();
    setPanelOpen(false);
    setMicStatus('idle');
    setElapsed(0);
  };

  useEffect(() => {
    if (active) return;
    shutdown(true);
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
      clearSoloTimer();
      stopClipPlayback();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const voiceClips = clips.filter((clip) => clip.source === 'record');

  return (
    <section className="audio-tracks card voice-tracks" aria-label="Голос с микрофона" data-testid={`${testPrefix}-voice-tracks`}>
      <header className="audio-tracks-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <Mic size={13} /> Голос с микрофона
          </span>
          <h2>Запиши голос и включи его с песней</h2>
          <p className="audio-tracks-lead">
            Запись идёт через Web Audio API прямо в браузере. Голос сохраняется отдельной дорожкой: дай ей имя, послушай
            отдельно кнопкой «Прослушать» или включи «С песней» — и дорожка зазвучит по кругу вместе с любой песней и с
            треком в студии. Микрофон спрашивает разрешение только по нажатию кнопки.
          </p>
        </div>
        <div className="audio-tracks-actions">
          <button
            type="button"
            className={`btn btn-primary ${panelOpen ? 'is-playing' : ''}`}
            onClick={panelOpen ? closeRecorder : openRecorder}
            disabled={micStatus === 'recording' || micStatus === 'processing'}
            data-testid={`${testPrefix}-voice-record-open`}
          >
            <Mic size={16} /> {panelOpen ? 'Скрыть запись' : 'Записать голос'}
          </button>
        </div>
      </header>

      {notice && (
        <p className="audio-message is-ok" role="status" data-testid={`${testPrefix}-voice-notice`}>
          <Check size={15} /> {notice}
        </p>
      )}

      {panelOpen && (
        <div className="recorder" data-testid={`${testPrefix}-voice-recorder`}>
          <div className="recorder-row">
            <label className="recorder-device">
              <span>Микрофон</span>
              <select
                value={deviceId}
                onChange={handleDeviceChange}
                disabled={micStatus !== 'ready' || devices.length === 0}
                aria-label="Выбор микрофона"
                data-testid={`${testPrefix}-voice-device`}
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
                data-testid={`${testPrefix}-voice-meter`}
                data-level={inputLevel.toFixed(2)}
              >
                <i style={{ width: `${Math.round(inputLevel * 100)}%` }} />
              </div>
            </div>

            <div className="recorder-timer" aria-live="off">
              <span className="recorder-label">Время</span>
              <strong data-testid={`${testPrefix}-voice-timer`}>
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
                  data-testid={`${testPrefix}-voice-start`}
                >
                  <Mic size={16} /> Начать запись
                </button>
              )}
              {micStatus === 'recording' && (
                <button
                  type="button"
                  className="btn btn-primary is-playing"
                  onClick={stopRecording}
                  data-testid={`${testPrefix}-voice-stop`}
                >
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
                data-testid={`${testPrefix}-voice-close`}
              >
                Закрыть
              </button>
            </div>
          </div>

          <p className="recorder-hint">
            Нажми «Начать запись», скажи или спой фразу и останови запись. Для записи под музыку надень наушники — так
            микрофон не услышит песню.
          </p>

          {micError && (
            <div className="audio-message is-error recorder-error" role="alert" data-testid={`${testPrefix}-voice-error`}>
              <X size={16} />
              <span>{micError}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={retryMic}
                data-testid={`${testPrefix}-voice-retry`}
              >
                Попробовать снова
              </button>
            </div>
          )}
        </div>
      )}

      {voiceClips.length === 0 ? (
        <p className="audio-empty">
          Пока нет записей с микрофона. Нажми «Записать голос», разреши браузеру доступ к микрофону — запись появится здесь
          отдельной дорожкой.
        </p>
      ) : (
        <div className="audio-clip-list">
          {voiceClips.map((clip, index) => {
            const withSong = mixIds.includes(clip.id);
            const solo = soloId === clip.id;
            return (
              <article
                className={`audio-clip voice-clip ${clip.mute ? 'is-muted' : ''}`}
                key={clip.id}
                data-clip-id={clip.id}
                data-testid={`${testPrefix}-voice-clip-${index}`}
              >
                <header className="audio-clip-head">
                  <span className="audio-clip-badge">Микрофон</span>
                  <input
                    className="audio-clip-name"
                    type="text"
                    value={clip.name}
                    maxLength={40}
                    aria-label="Название голосовой дорожки"
                    onChange={(event) => onUpdate(clip.id, { name: event.target.value })}
                    data-testid={`${testPrefix}-voice-name-${index}`}
                  />
                  <span className="audio-clip-meta">{formatSeconds(clip.duration)}</span>
                  <div className="audio-clip-actions">
                    <button
                      type="button"
                      className={`track-mute ${solo ? '' : 'is-muted'}`}
                      onClick={() => toggleSolo(clip)}
                      disabled={!clip.buffer}
                      aria-pressed={solo}
                      title={solo ? 'Остановить прослушивание' : 'Прослушать дорожку отдельно'}
                      data-testid={`${testPrefix}-voice-solo-${index}`}
                    >
                      {solo ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
                      <span>{solo ? 'Стоп' : 'Прослушать'}</span>
                    </button>
                    <button
                      type="button"
                      className={`track-mute ${withSong ? '' : 'is-muted'}`}
                      onClick={() => setVoiceWithSong(clip.id, !withSong)}
                      aria-pressed={withSong}
                      title={withSong ? 'Выключить вместе с песней' : 'Включить вместе с песней'}
                      data-testid={`${testPrefix}-voice-with-song-${index}`}
                    >
                      {withSong ? <Volume2 size={13} /> : <VolumeX size={13} />}
                      <span>{withSong ? 'С песней: вкл' : 'С песней: выкл'}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-dark icon-btn-danger"
                      onClick={() => {
                        if (solo) stopSolo();
                        onRemove(clip.id);
                      }}
                      aria-label={`Удалить голосовую дорожку ${clip.name}`}
                      title="Удалить дорожку"
                      data-testid={`${testPrefix}-voice-delete-${index}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </header>

                {clip.buffer === null && (
                  <p className="audio-clip-missing" role="status">
                    Звук этой дорожки не найден в этом браузере — настройки сохранились, но звук не загружен.
                  </p>
                )}

                <div className="audio-wave voice-wave" aria-hidden="true">
                  {clip.peaks.map((peak, barIndex) => (
                    <i
                      key={barIndex}
                      className="audio-wave-bar is-trimmed-in"
                      style={{ height: `${Math.max(6, Math.round(peak * 100))}%` }}
                    />
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
