import type { Pattern, TrackId } from '../types';
import { TRACK_IDS, TRACK_META, activeSteps } from '../music/theory';

const SHORT_LABELS: Record<TrackId, string> = {
  kick: 'Кик',
  snare: 'Снейр',
  hat: 'Хэт',
  bass: 'Бас',
  chords: 'Акк.',
  lead: 'Лид',
  pad: 'Пэд',
  guitar: 'Гит.',
  guitar2: 'Гит.2',
  guitar3: 'Гит.3',
};

interface MiniPatternProps {
  pattern: Pattern;
  step?: number;
  showEmpty?: boolean;
  className?: string;
}

/** Компактная схема дорожек × 16 шагов. */
export function MiniPattern({ pattern, step = -1, showEmpty = true, className = '' }: MiniPatternProps) {
  return (
    <div className={`mini-pattern ${className}`} role="img" aria-label="Схема паттерна: дорожки на 16 шагов">
      {TRACK_IDS.map((id) => {
        const activeCount = activeSteps(pattern[id]).length;
        const isExtraGuitar = id === 'guitar2' || id === 'guitar3';
        if ((!showEmpty || isExtraGuitar) && activeCount === 0) return null;
        const color = TRACK_META[id].color;
        return (
          <div className={`mini-row ${activeCount === 0 ? 'is-empty' : ''}`} key={id}>
            <span className="mini-label" style={activeCount > 0 ? { color } : undefined}>
              {SHORT_LABELS[id]}
            </span>
            <div className="mini-groups">
              {[0, 1, 2, 3].map((group) => (
                <div className="mini-group" key={group}>
                  {[0, 1, 2, 3].map((offset) => {
                    const index = group * 4 + offset;
                    const on = pattern[id][index]?.on === true;
                    const isPlayhead = step === index;
                    return (
                      <span
                        key={index}
                        className={`mini-cell ${on ? 'is-on' : ''} ${isPlayhead ? 'is-playhead' : ''}`}
                        style={on ? { backgroundColor: color } : undefined}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
