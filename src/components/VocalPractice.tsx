import { useEffect, useRef, useState } from 'react';
import { Check, Mic, RotateCcw, Square, TriangleAlert } from 'lucide-react';
import type { VocalPracticeSpec, VocalPracticeResult } from '../types';
import { midiToName } from '../music/theory';

interface VocalPracticeProps {
  lessonId: string;
  practice: VocalPracticeSpec;
  best?: VocalPracticeResult;
  /** Упражнение сдано: сохраняем результат и отмечаем урок. */
  onPass: (goodMs: number) => void;
}

type Status = 'idle' | 'requesting' | 'active' | 'done' | 'error';

/** Частота звука в герцах по автокорреляции: подходит для голоса и свиста. */
function detectPitch(buffer: Float32Array, sampleRate: number): number | null {
  const size = buffer.length;
  const minLag = Math.max(2, Math.floor(sampleRate / 900));
  const maxLag = Math.min(size - 2, Math.floor(sampleRate / 75));
  const scoreAt = (lag: number): number => {
    let sum = 0;
    let energyA = 0;
    let energyB = 0;
    for (let i = 0; i < size - lag; i += 2) {
      const a = buffer[i];
      const b = buffer[i + lag];
      sum += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const denom = Math.sqrt(energyA * energyB);
    return denom > 1e-9 ? sum / denom : 0;
  };
  let bestScore = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const score = scoreAt(lag);
    if (score > bestScore) bestScore = score;
  }
  if (bestScore < 0.45) return null;
  // Берём самый короткий период с сильным совпадением: так голос не съезжает на октаву ниже.
  for (let lag = minLag; lag <= maxLag; lag++) {
    const score = scoreAt(lag);
    if (score >= bestScore * 0.88 && score >= scoreAt(lag - 1) && score >= scoreAt(lag + 1)) {
      return sampleRate / lag;
    }
  }
  return null;
}

/** Русское название ноты для подсказки: «ля (A4)». */
function russianNoteName(midi: number): string {
  const names = ['до', 'до-диез', 'ре', 'ре-диез', 'ми', 'фа', 'фа-диез', 'соль', 'соль-диез', 'ля', 'ля-диез', 'си'];
  return `${names[((midi % 12) + 12) % 12]} (${midiToName(midi)})`;
}

function micProblem(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Браузер не дал доступ к микрофону. Нажми на значок замка рядом с адресом сайта, разреши микрофон и попробуй снова.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Микрофон не найден. Подключи микрофон или гарнитуру и попробуй снова.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Микрофон занят другим приложением. Закрой его и попробуй снова.';
  }
  return 'Не удалось включить микрофон. Проверь, что он подключён и разрешён в браузере.';
}

function formatSec(ms: number): string {
  return `${Math.max(0, ms / 1000).toFixed(1)} с`;
}

/**
 * Практика пения с микрофоном: следит за громкостью и высотой звука,
 * заполняет шкалу упражнения и засчитывает его, когда набрано нужное время.
 */
export function VocalPractice({ lessonId, practice, best, onPass }: VocalPracticeProps) {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [goodMs, setGoodMs] = useState(0);
  const [pitchName, setPitchName] = useState<string | null>(null);
  const [centsOff, setCentsOff] = useState<number | null>(null);
  const [attemptMs, setAttemptMs] = useState<number | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef(0);
  const activeRef = useRef(false);
  const accRef = useRef(0);
  const lastFrameRef = useRef(0);
  const lastPaintRef = useRef(0);
  const bufferRef = useRef<Float32Array | null>(null);
  const passedRef = useRef(false);

  const targetMs = practice.seconds * 1000;
  const tolerance = practice.toleranceCents ?? 60;

  const stopAudio = () => {
    activeRef.current = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => undefined);
      ctxRef.current = null;
    }
    bufferRef.current = null;
  };

  // При смене урока или уходе со страницы микрофон выключается.
  useEffect(() => {
    passedRef.current = false;
    setStatus('idle');
    setError(null);
    setLevel(0);
    setGoodMs(0);
    setPitchName(null);
    setCentsOff(null);
    setAttemptMs(null);
    return () => {
      stopAudio();
    };
  }, [lessonId]);

  const finish = (ms: number, ok: boolean) => {
    stopAudio();
    setLevel(0);
    setGoodMs(ms);
    if (ok) {
      setStatus('done');
      setAttemptMs(ms);
      if (!passedRef.current) {
        passedRef.current = true;
        onPass(ms);
      }
    } else {
      setStatus('idle');
      setAttemptMs(ms);
    }
  };

  const start = async () => {
    if (status === 'requesting' || status === 'active') return;
    setError(null);
    setAttemptMs(null);
    setStatus('requesting');
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('unsupported');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('unsupported');
      const ctx = new Ctor();
      ctxRef.current = ctx;
      if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.2;
      source.connect(analyser);
      const buffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      bufferRef.current = buffer;

      accRef.current = 0;
      lastFrameRef.current = performance.now();
      lastPaintRef.current = 0;
      passedRef.current = false;
      setGoodMs(0);
      setPitchName(null);
      setCentsOff(null);
      setStatus('active');
      activeRef.current = true;

      const tick = () => {
        if (!activeRef.current) return;
        const data = bufferRef.current;
        const audioCtx = ctxRef.current;
        if (!data || !audioCtx) return;
        analyser.getFloatTimeDomainData(data as Float32Array<ArrayBuffer>);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const rms = Math.sqrt(sum / data.length);
        const visualLevel = Math.min(1, rms * 5);
        const now = performance.now();
        const dt = Math.min(120, Math.max(0, now - lastFrameRef.current));
        lastFrameRef.current = now;

        let inTune = false;
        let detected: number | null = null;
        if (rms >= 0.012) {
          if (practice.kind === 'pitch' && practice.targetMidi !== undefined) {
            detected = detectPitch(data, audioCtx.sampleRate);
            if (detected) {
              const midiFloat = 69 + 12 * Math.log2(detected / 440);
              const cents = Math.round((midiFloat - practice.targetMidi) * 100);
              setCentsOff(cents);
              setPitchName(midiToName(Math.round(midiFloat)));
              inTune = Math.abs(cents) <= tolerance;
            } else {
              setPitchName(null);
              setCentsOff(null);
            }
          } else {
            inTune = true;
          }
        } else if (practice.kind === 'pitch') {
          setPitchName(null);
          setCentsOff(null);
        }

        if (inTune) accRef.current += dt;
        const total = accRef.current;

        if (now - lastPaintRef.current > 70) {
          lastPaintRef.current = now;
          setLevel(visualLevel);
          setGoodMs(total);
        }

        if (total >= targetMs) {
          finish(total, true);
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopAudio();
      setStatus('error');
      setError(err instanceof Error && err.message === 'unsupported'
        ? 'Браузер не даёт доступ к микрофону на этой странице. Открой сайт по https и разреши микрофон.'
        : micProblem(err));
      setLevel(0);
      setGoodMs(0);
    }
  };

  const stop = () => {
    if (status !== 'active') return;
    finish(accRef.current, false);
  };

  const percent = Math.min(100, Math.round((Math.max(goodMs, status === 'done' ? targetMs : goodMs) / targetMs) * 100));
  const passed = status === 'done' || best?.passed === true;
  const targetLabel = practice.targetMidi !== undefined ? russianNoteName(practice.targetMidi) : '';
  const inTuneWord =
    centsOff === null
      ? ''
      : Math.abs(centsOff) <= tolerance
        ? 'в ноте'
        : centsOff > 0
          ? `выше на ${Math.abs(centsOff)} центов`
          : `ниже на ${Math.abs(centsOff)} центов`;

  return (
    <section
      className={`vocal-practice ${passed ? 'is-passed' : ''} ${status === 'active' ? 'is-live' : ''}`}
      aria-label="Практика с микрофоном"
      data-testid="vocal-practice"
      data-state={status}
    >
      <div className="vocal-practice-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <Mic size={13} /> Практика с микрофоном
          </span>
          <h3>{practice.title}</h3>
        </div>
        {passed && (
          <span className="vocal-passed-badge" data-testid="vocal-passed-badge">
            <Check size={14} /> Упражнение засчитано
          </span>
        )}
      </div>

      <p className="vocal-practice-text">{practice.instruction}</p>
      <p className="vocal-practice-hint">
        {practice.hint ? `${practice.hint} ` : ''}
        Цель: {practice.kind === 'pitch' ? `удерживать ноту ${targetLabel} ` : 'ровно звучать '}
        {formatSec(targetMs)}. Старайся держать голос уверенно, без крика.
      </p>

      <div className="vocal-live-row">
        <div className="vocal-meter" data-testid="vocal-meter" data-level={level.toFixed(2)} aria-hidden="true">
          <i style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
        <div className="vocal-readout">
          {practice.kind === 'pitch' ? (
            <span data-testid="vocal-pitch">
              {pitchName ? (
                <>
                  Слышу <strong>{pitchName}</strong> · {inTuneWord}
                </>
              ) : status === 'active' ? (
                'Тяни ровный звук на выбранной ноте…'
              ) : (
                `Нота: ${targetLabel}`
              )}
            </span>
          ) : (
            <span>{status === 'active' ? 'Звук идёт — продолжай' : 'Нажми и потяни звук голосом'}</span>
          )}
        </div>
      </div>

      <div className="vocal-progress-wrap">
        <div
          className="vocal-progress"
          role="progressbar"
          aria-label="Прогресс упражнения"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          data-testid="vocal-progress"
          data-percent={percent}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <strong data-testid="vocal-time">
          {formatSec(status === 'done' ? targetMs : goodMs)} / {formatSec(targetMs)}
        </strong>
      </div>

      <div className="vocal-actions">
        {status === 'active' ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={stop} data-testid="vocal-stop">
            <Square size={14} fill="currentColor" /> Остановить
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void start()}
            disabled={status === 'requesting'}
            data-testid="vocal-start"
          >
            {status === 'requesting' ? 'Включаю микрофон…' : passed ? <RotateCcw size={14} /> : <Mic size={15} />}
            {passed ? 'Повторить' : 'Начать упражнение'}
          </button>
        )}
        <span className="vocal-status" role="status" data-testid="vocal-status">
          {status === 'done' && 'Отлично! Упражнение засчитано, урок отмечен пройденным.'}
          {status === 'active' && 'Микрофон слушает. Держи звук до конца шкалы.'}
          {status === 'requesting' && 'Жду разрешение на микрофон…'}
          {status === 'idle' && attemptMs !== null && attemptMs < targetMs && `Пока ${formatSec(attemptMs)} из ${formatSec(targetMs)} — попробуй ещё раз.`}
          {status === 'idle' && attemptMs === null && (best?.passed ? `Лучший результат: ${formatSec(best.bestMs)}.` : 'Микрофон включится только на время упражнения.')}
        </span>
      </div>

      {best && best.passed && (
        <p className="vocal-best" data-testid="vocal-best">
          Личный рекорд: {formatSec(best.bestMs)} · попыток: {best.attempts}
        </p>
      )}
      {error && (
        <p className="audio-message is-error" role="alert" data-testid="vocal-error">
          <TriangleAlert size={15} /> {error}
        </p>
      )}
    </section>
  );
}
