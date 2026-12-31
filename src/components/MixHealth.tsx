import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, VolumeX } from 'lucide-react';
import { engine } from '../audio/engine';
import type { Pattern, TrackId, TrackMix } from '../types';
import { TRACK_IDS, TRACK_META, activeSteps } from '../music/theory';

interface MixHealthProps {
  mix: Record<TrackId, TrackMix>;
  pattern: Pattern;
  /** Опрашивать движок только пока открыта вкладка «Студия». */
  active: boolean;
}

/** Вклад каждой дорожки в общую громкость: кик и бас звучат плотнее всего. */
const TRACK_WEIGHTS: Record<TrackId, number> = {
  kick: 1,
  snare: 0.75,
  hat: 0.45,
  bass: 0.9,
  chords: 0.8,
  lead: 0.7,
  pad: 0.65,
  guitar: 0.75,
  guitar2: 0.7,
  guitar3: 0.72,
};

/**
 * Безопасная сумма громкостей: если звучащие дорожки в сумме тяжелее этого,
 * микс перегружен и бьёт по ушам. Значения подобраны так, чтобы стартовый
 * грув (~3,9) был в норме, а все ползунки на максимуме (6,0) — нет.
 */
const HOT_LOAD = 4.4;
/** Пик на выходе, при котором сигнал упирается в предел. */
const CLIP_PEAK = 0.985;
/** Сколько миллисекунд держать предупреждение о перегрузе после последнего громкого пика. */
const HOT_HOLD_MS = 1200;

/**
 * Проверка «не бьёт по ушам»: считает суммарную громкость звучащих дорожек,
 * ловит реальный перегруз на выходе и подсказывает, что убавить.
 */
export function MixHealth({ mix, pattern, active }: MixHealthProps) {
  const [clipHot, setClipHot] = useState(false);
  const [peak, setPeak] = useState(0);
  const [prePeak, setPrePeak] = useState(0);
  const clipHotRef = useRef(false);

  useEffect(() => {
    if (!active) {
      clipHotRef.current = false;
      setClipHot(false);
      setPeak(0);
      setPrePeak(0);
      return;
    }
    let raf = 0;
    let lastOverload = Number.NEGATIVE_INFINITY;
    let lastPaint = 0;
    let lastPeak = 0;
    let lastPrePeak = 0;
    const tick = () => {
      const playing = engine.getState().playing;
      const currentPeak = playing ? engine.getPeak() : 0;
      const currentPrePeak = playing ? engine.getPrePeak() : 0;
      const now = performance.now();
      if (playing && currentPeak >= CLIP_PEAK) lastOverload = now;
      const flag = playing && now - lastOverload < HOT_HOLD_MS;
      lastPeak = Math.max(currentPeak, lastPeak * 0.96);
      lastPrePeak = Math.max(currentPrePeak, lastPrePeak * 0.96);
      if (flag !== clipHotRef.current) {
        clipHotRef.current = flag;
        lastPaint = now;
        setClipHot(flag);
        setPeak(Math.round(lastPeak * 100) / 100);
        setPrePeak(Math.round(lastPrePeak * 100) / 100);
      } else if (now - lastPaint > 160) {
        lastPaint = now;
        setPeak(Math.round(lastPeak * 100) / 100);
        setPrePeak(Math.round(lastPrePeak * 100) / 100);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  // Громкость звучащих дорожек и самые «тяжёлые» из них — их и советуем убавить.
  const { load, loudest } = useMemo(() => {
    const sounding = TRACK_IDS.filter((id) => !mix[id]?.mute && activeSteps(pattern[id] ?? []).length > 0);
    let total = 0;
    for (const id of sounding) total += (mix[id]?.volume ?? 1) * TRACK_WEIGHTS[id];
    const top = [...sounding]
      .sort((a, b) => (mix[b]?.volume ?? 1) * TRACK_WEIGHTS[b] - (mix[a]?.volume ?? 1) * TRACK_WEIGHTS[a])
      .slice(0, 2)
      .map((id) => TRACK_META[id].name);
    return { load: total, loudest: top };
  }, [mix, pattern]);

  const hot = load >= HOT_LOAD || clipHot;

  const suggestion =
    loudest.length > 0
      ? `Убавь громкость: ${loudest.map((name) => `«${name}»`).join(' или ')} — или приглуши одну из них кнопкой Mute.`
      : 'Убавь громкость дорожек на 10–20 % или приглуши лишние кнопкой Mute.';

  return (
    <div
      className={`mix-health ${hot ? 'is-hot' : 'is-ok'}`}
      role="status"
      aria-live="polite"
      data-testid="mix-health"
      data-state={hot ? 'hot' : 'ok'}
      data-peak={peak.toFixed(2)}
      data-prepeak={prePeak.toFixed(2)}
      data-load={load.toFixed(2)}
    >
      <span className="mix-health-title">
        {hot ? <VolumeX size={15} /> : <Check size={15} />}
        Проверка «не бьёт по ушам»
      </span>
      {hot ? (
        <span className="mix-health-text">
          <strong>
            Микс слишком громкий — бьёт по ушам
            {clipHot && load < HOT_LOAD ? ': сигнал на выходе на пределе' : ': громкости дорожек в сумме слишком много'}.
          </strong>{' '}
          {suggestion}
        </span>
      ) : (
        <span className="mix-health-text">
          Уровень в норме: громкость {load.toFixed(1)} из {HOT_LOAD.toFixed(1)}, запас есть. Слушай спокойно.
        </span>
      )}
    </div>
  );
}
