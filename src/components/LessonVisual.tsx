import type { Lesson, LessonDemo } from '../music/lessons';
import { DEFAULT_KIT, DEFAULT_MIX, TRACK_META, buildMix } from '../music/theory';
import { MiniPattern } from './MiniPattern';

interface LessonVisualProps {
  lesson: Lesson;
  demo: LessonDemo;
  step: number;
  progress: number;
  playing: boolean;
}

const PAN_TRACKS = ['kick', 'snare', 'hat', 'bass', 'chords', 'lead', 'pad'] as const;

function GridVisual({ demo, step, playing }: { demo: LessonDemo; step: number; playing: boolean }) {
  return (
    <div className="visual-grid">
      <MiniPattern pattern={demo.pattern} step={playing ? step : -1} />
      <div className="visual-grid-legend">
        <span>
          <i className="legend-dot" /> 8 дорожек
        </span>
        <span>16 шагов = 4 доли</span>
        <span className="legend-muted">цветные клетки — включённые ноты</span>
      </div>
    </div>
  );
}

function BpmVisual({ demo }: { demo: LessonDemo }) {
  const min = 60;
  const max = 180;
  const position = Math.max(0, Math.min(100, ((demo.bpm - min) / (max - min)) * 100));
  return (
    <div className="visual-bpm">
      <div className="bpm-number">
        <strong>{demo.bpm}</strong>
        <span>BPM</span>
      </div>
      <div className="bpm-scale">
        <div className="bpm-track">
          <div className="bpm-zone bpm-zone-calm" />
          <div className="bpm-zone bpm-zone-dance" />
          <div className="bpm-zone bpm-zone-fast" />
          <span className="bpm-marker" style={{ left: `${position}%` }} />
        </div>
        <div className="bpm-ticks">
          <span>60 · спокойно</span>
          <span>120 · танцевально</span>
          <span>180 · быстро</span>
        </div>
      </div>
      <p className="visual-note">
        {demo.bpm < 100
          ? 'Медленный темп: звук успевает «дышать», между ударами много пространства.'
          : demo.bpm > 130
            ? 'Быстрый темп: удары летят чаще, трек звучит энергичнее.'
            : 'Средний темп: золотая середина для танцевальной музыки.'}
      </p>
    </div>
  );
}

function BeatVisual({ demo, step, playing }: { demo: LessonDemo; step: number; playing: boolean }) {
  const currentBeat = playing && step >= 0 ? Math.floor(step / 4) : -1;
  return (
    <div className="visual-beat">
      <div className="beat-row">
        {[0, 1, 2, 3].map((beat) => {
          const first = beat * 4;
          const hasKick = demo.pattern.kick[first]?.on === true || demo.pattern.kick[first + 2]?.on === true;
          const hasSnare = demo.pattern.snare[first]?.on === true || demo.pattern.snare[first + 2]?.on === true;
          const isCurrent = currentBeat === beat;
          return (
            <div className={`beat-card ${isCurrent ? 'is-current' : ''}`} key={beat}>
              <span className="beat-count">{beat + 1}</span>
              <div className="beat-steps">
                {[0, 1, 2, 3].map((offset) => {
                  const index = first + offset;
                  const isStep = playing && step === index;
                  return <span className={`beat-step ${isStep ? 'is-step' : ''}`} key={offset} />;
                })}
              </div>
              <div className="beat-labels">
                <span>{hasKick ? 'бочка' : '\u00A0'}</span>
                <span>{hasSnare ? 'снейр' : '\u00A0'}</span>
              </div>
              <span className="beat-range">шаги {first + 1}–{first + 4}</span>
            </div>
          );
        })}
      </div>
      <p className="visual-note">Один такт — четыре доли. Внутри каждой доли — четыре шага сетки.</p>
    </div>
  );
}

const STRUCTURE_BLOCKS = [
  { name: 'Интро', bars: 2, energy: 0.3 },
  { name: 'Куплет', bars: 4, energy: 0.58 },
  { name: 'Припев', bars: 4, energy: 0.84 },
  { name: 'Дроп', bars: 4, energy: 1 },
  { name: 'Аутро', bars: 2, energy: 0.26 },
];

function StructureVisual({ progress, playing }: { progress: number; playing: boolean }) {
  const activeBlock = playing ? Math.min(STRUCTURE_BLOCKS.length - 1, Math.floor(progress * STRUCTURE_BLOCKS.length)) : -1;
  return (
    <div className="visual-structure">
      <div className="structure-row">
        {STRUCTURE_BLOCKS.map((block, index) => (
          <div
            className={`structure-block ${activeBlock === index ? 'is-current' : ''}`}
            key={block.name}
            style={{ flexGrow: block.bars }}
          >
            <div className="structure-meter">
              <span style={{ height: `${Math.round(block.energy * 100)}%` }} />
            </div>
            <strong>{block.name}</strong>
            <small>{block.bars} такта</small>
          </div>
        ))}
      </div>
      <p className="visual-note">
        Энергия растёт от интро к дропу, затем падает в аутро. В примере звучит фрагмент припева — представь его внутри этой схемы.
      </p>
    </div>
  );
}

function BalanceVisual({ demo }: { demo: LessonDemo }) {
  const mix = buildMix(demo.mix);
  const rows: Array<{ id: (typeof PAN_TRACKS)[number]; label: string }> = [
    { id: 'kick', label: 'Кик' },
    { id: 'bass', label: 'Бас' },
    { id: 'chords', label: 'Аккорды' },
    { id: 'lead', label: 'Лид' },
    { id: 'pad', label: 'Пэд' },
  ];
  const maxVolume = 1.05;
  return (
    <div className="visual-balance">
      <div className="balance-bars">
        {rows.map((row) => {
          const value = mix[row.id]?.volume ?? DEFAULT_MIX[row.id].volume;
          const height = Math.max(6, Math.min(100, (value / maxVolume) * 100));
          const color = TRACK_META[row.id].color;
          return (
            <div className="balance-row" key={row.id}>
              <span className="balance-label" style={{ color }}>
                {row.label}
              </span>
              <div className="balance-track">
                <span className="balance-fill" style={{ width: `${height}%`, backgroundColor: color }} />
              </div>
              <span className="balance-value">{Math.round(value * 100)}%</span>
            </div>
          );
        })}
      </div>
      <p className="visual-note">
        Длина полосы — громкость дорожки. В «Перекосе» бас на максимуме, а аккорды и лид почти исчезли.
      </p>
    </div>
  );
}

function EqVisual({ demo }: { demo: LessonDemo }) {
  const kit = { ...DEFAULT_KIT, ...(demo.kit ?? {}) };
  const brightness = Math.max(
    0.08,
    Math.min(1.25, (kit.bassCutoff / 980 + kit.chordCutoff / 3300 + kit.leadCutoff / 3900 + kit.padCutoff / 1700) / 4),
  );
  const width = 320;
  const height = 96;
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const x = t * width;
    const tilt = -0.42 + brightness * 1.18;
    const y = Math.max(12, Math.min(height - 12, 44 - 12 * (1 - t) - tilt * 34 * Math.pow(t, 1.15)));
    points.push([x, y]);
  }
  const line = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${width},${height} L0,${height} Z`;
  return (
    <div className="visual-eq">
      <div className="eq-chart">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Кривая эквалайзера: низ, середина и верх">
          <defs>
            <linearGradient id="eq-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D7FF5F" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#D7FF5F" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((fraction) => (
            <line key={fraction} x1="0" x2={width} y1={height * fraction} y2={height * fraction} className="eq-grid" />
          ))}
          <path d={area} fill="url(#eq-fill)" />
          <path d={line} className="eq-line" />
        </svg>
        <div className="eq-axis">
          <span>20 Гц · низ</span>
          <span>1к · середина</span>
          <span>20к · верх</span>
        </div>
      </div>
      <div className="eq-facts">
        <span>
          <i style={{ backgroundColor: '#49D7E8' }} /> Бас: {Math.round(kit.bassCutoff)} Гц
        </span>
        <span>
          <i style={{ backgroundColor: '#A78BFA' }} /> Аккорды: {Math.round(kit.chordCutoff)} Гц
        </span>
        <span>
          <i style={{ backgroundColor: '#FF6FB5' }} /> Лид: {Math.round(kit.leadCutoff)} Гц
        </span>
        <span>
          <i style={{ backgroundColor: '#5FE3B3' }} /> Пэд: {Math.round(kit.padCutoff)} Гц
        </span>
      </div>
      <p className="visual-note">
        Чем выше кривая справа, тем больше высоких частот проходит. Сравни «Глухо» и «Ярко»: ноты одни, а звук разный.
      </p>
    </div>
  );
}

function PanVisual({ demo }: { demo: LessonDemo }) {
  const mix = buildMix(demo.mix);
  return (
    <div className="visual-pan">
      <div className="pan-field">
        <span className="pan-side pan-left">Л</span>
        <span className="pan-side pan-center">центр</span>
        <span className="pan-side pan-right">П</span>
        <span className="pan-axis" />
        {PAN_TRACKS.map((id, index) => {
          const pan = mix[id]?.pan ?? DEFAULT_MIX[id].pan;
          const color = TRACK_META[id].color;
          return (
            <span
              key={id}
              className="pan-chip"
              style={{
                left: `${50 + pan * 43}%`,
                top: `${16 + index * 22}px`,
                borderColor: color,
                color,
                backgroundColor: `${color}1f`,
              }}
            >
              {TRACK_META[id].name}
            </span>
          );
        })}
      </div>
      <p className="visual-note">
        {PAN_TRACKS.every((id) => Math.abs((mix[id]?.pan ?? DEFAULT_MIX[id].pan) - 0) < 0.01)
          ? 'Все инструменты в центре: звук плоский, инструменты спорят за одно место.'
          : 'Кик, бас и снейр — в центре. Хэт, аккорды, лид и пэд разведены по сторонам: появляется объём.'}
      </p>
    </div>
  );
}

export function LessonVisual({ lesson, demo, step, progress, playing }: LessonVisualProps) {
  switch (lesson.visual) {
    case 'bpm':
      return <BpmVisual demo={demo} />;
    case 'beat':
      return <BeatVisual demo={demo} step={step} playing={playing} />;
    case 'structure':
      return <StructureVisual progress={progress} playing={playing} />;
    case 'balance':
      return <BalanceVisual demo={demo} />;
    case 'eq':
      return <EqVisual demo={demo} />;
    case 'pan':
      return <PanVisual demo={demo} />;
    case 'grid':
    default:
      return <GridVisual demo={demo} step={step} playing={playing} />;
  }
}
