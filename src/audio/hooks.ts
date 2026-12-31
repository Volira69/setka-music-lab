import { useEffect, useState, useSyncExternalStore } from 'react';
import { engine, type EngineState, type Playhead } from './engine';

export function useEngineState(): EngineState {
  return useSyncExternalStore(engine.subscribe, engine.getState, engine.getState);
}

const IDLE_PLAYHEAD: Playhead = { step: -1, sectionIndex: -1, sectionStep: -1, progress: 0 };

/** Только номер шага — чтобы сетка не перерисовывалась каждый кадр. */
export function usePlayheadStep(active: boolean): number {
  const [step, setStep] = useState(-1);
  useEffect(() => {
    if (!active) {
      setStep(-1);
      return;
    }
    let raf = 0;
    const tick = () => {
      const next = engine.getPlayhead();
      setStep((previous) => (previous === next.step ? previous : next.step));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return step;
}

/** Полная позиция: шаг, секция и прогресс — для генератора и визуалов уроков. */
export function usePlayhead(active: boolean): Playhead {
  const [playhead, setPlayhead] = useState<Playhead>(IDLE_PLAYHEAD);
  useEffect(() => {
    if (!active) {
      setPlayhead(IDLE_PLAYHEAD);
      return;
    }
    let raf = 0;
    const tick = () => {
      const next = engine.getPlayhead();
      setPlayhead((previous) =>
        previous.step === next.step &&
        previous.sectionIndex === next.sectionIndex &&
        previous.sectionStep === next.sectionStep &&
        Math.abs(previous.progress - next.progress) < 0.003
          ? previous
          : next,
      );
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return playhead;
}
