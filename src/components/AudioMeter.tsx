import { useEffect, useRef } from 'react';
import { engine } from '../audio/engine';

const BAR_WEIGHTS = [0.34, 0.58, 0.82, 1, 0.72, 0.48, 0.3];

/** Живой индикатор уровня выходного сигнала. */
export function AudioMeter() {
  const rootRef = useRef<HTMLDivElement>(null);
  const barsRef = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const level = engine.getLevel();
      if (rootRef.current) rootRef.current.dataset.level = level.toFixed(2);
      const now = performance.now();
      barsRef.current.forEach((bar, index) => {
        if (!bar) return;
        const wave = 0.58 + 0.42 * Math.sin(now / 150 + index * 0.9);
        const height = Math.max(0.08, Math.min(1, level * 2.2 * BAR_WEIGHTS[index] * wave * 1.8));
        bar.style.transform = `scaleY(${height.toFixed(3)})`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="audio-meter" ref={rootRef} data-level="0.00" aria-hidden="true">
      {BAR_WEIGHTS.map((_, index) => (
        <span
          key={index}
          ref={(element) => {
            barsRef.current[index] = element;
          }}
        />
      ))}
    </div>
  );
}
