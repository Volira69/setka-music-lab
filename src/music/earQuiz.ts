import type { KitPresetIds, Pattern, PlaybackSnapshot } from '../types';
import {
  DEFAULT_KIT_PRESET_IDS,
  DEFAULT_MIX,
  buildMix,
  buildStudioKit,
  makeBassTrack,
  makeChordTrack,
  makeLeadTrack,
  makePadTrack,
  maskToSteps,
  withTracks,
  type PartialMix,
} from './theory';
import { generateSong, mainSectionIndex } from './generator';

export type EarQuizKind = 'genre' | 'instrument' | 'mix';

export const QUIZ_KIND_LABELS: Record<EarQuizKind, string> = {
  genre: 'Жанр',
  instrument: 'Звук',
  mix: 'Микс',
};

export interface EarQuizQuestion {
  id: string;
  kind: EarQuizKind;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  snapshot: PlaybackSnapshot;
  /** Сколько шагов играет пример: 32 = два такта. */
  steps: number;
}

const TWO_BARS = 32;

/** Полный грув для вопросов про микс: слышны все дорожки сразу. */
function fullPattern(): Pattern {
  return withTracks({
    kick: maskToSteps('x...x...x...x...'),
    snare: maskToSteps('....x.......x...'),
    hat: maskToSteps('..x...x...x...x.'),
    bass: makeBassTrack(36, 'offbeat'),
    chords: makeChordTrack(60, 'min7', 'syncopation'),
    lead: makeLeadTrack(72, 'phrase'),
    pad: makePadTrack(48, 'min7', [0, 8]),
  });
}

/** Снимок главной секции трека из генератора: для вопросов про жанр. */
function genreSnapshot(prompt: string, seed: number): PlaybackSnapshot {
  const song = generateSong(prompt, seed);
  const section = song.sections[mainSectionIndex(song)];
  return {
    pattern: section.patterns[0],
    patterns: section.patterns.slice(0, 2),
    bpm: song.bpm,
    swing: song.swing,
    kit: song.kit,
    mix: DEFAULT_MIX,
  };
}

/** Снимок паттерна студии с выбранными пресетами: для вопросов про звук. */
function studioSnapshot(
  pattern: Pattern,
  kitPresets: Partial<KitPresetIds>,
  options: { bpm?: number; swing?: number; mix?: PartialMix } = {},
): PlaybackSnapshot {
  return {
    pattern,
    patterns: [pattern],
    bpm: options.bpm ?? 118,
    swing: options.swing ?? 0,
    kit: buildStudioKit({ ...DEFAULT_KIT_PRESET_IDS, ...kitPresets }),
    mix: buildMix(options.mix),
  };
}

const drumBeat = (): Pick<Pattern, 'kick' | 'snare' | 'hat'> => ({
  kick: maskToSteps('x...x...x...x...'),
  snare: maskToSteps('....x.......x...'),
  hat: maskToSteps('..x...x...x...x.'),
});

const leadPattern = withTracks({
  ...drumBeat(),
  bass: makeBassTrack(36, 'offbeat'),
  lead: makeLeadTrack(72, 'call'),
});

const bassPattern = withTracks({
  kick: maskToSteps('x...x...x...x...'),
  snare: maskToSteps('....x.......x...'),
  hat: maskToSteps('..x...x...x...x.'),
  bass: makeBassTrack(36, 'eighths'),
});

const hatPattern = withTracks({
  kick: maskToSteps('x...x...x...x...'),
  snare: maskToSteps('....x.......x...'),
  hat: maskToSteps('x.x.x.x.x.x.x.x.'),
});

const mixGroove = fullPattern();

/** Короткий тест «Угадай на слух»: жанр, звук и ошибка в миксе. */
export const EAR_QUIZ_QUESTIONS: EarQuizQuestion[] = [
  {
    id: 'genre-house',
    kind: 'genre',
    prompt: 'Что это за жанр?',
    options: ['Хаус', 'Техно', 'Драм-н-бейс', 'Рок'],
    correct: 0,
    explanation: 'Хаус: ровная бочка на каждой доле, четыре удара в такт и темп около 120–125 BPM.',
    snapshot: genreSnapshot('весёлый летний хаус 122 bpm', 101),
    steps: TWO_BARS,
  },
  {
    id: 'sound-lead-bell',
    kind: 'instrument',
    prompt: 'Какой пресет звучит у лида?',
    options: ['Квадрат (8-бит)', 'Колокольчик', 'Пила', 'Флейта'],
    correct: 1,
    explanation: 'Колокольчик — это синус с долгим хвостом и эхом. Квадрат звучит резко и «по-приставочному», пила — ярко, флейта — мягко.',
    snapshot: studioSnapshot(leadPattern, { lead: 'bell', kick: 'club', snare: 'classic', hat: 'closed', bass: 'warm' }, { mix: { lead: { volume: 0.95 } } }),
    steps: TWO_BARS,
  },
  {
    id: 'mix-bass-muted',
    kind: 'mix',
    prompt: 'Послушай грув. Что не так с миксом?',
    options: ['Дорожка баса приглушена (Mute)', 'Лид слишком громкий', 'Хэт уехал влево', 'С миксом всё в порядке'],
    correct: 0,
    explanation: 'Бас на кнопке Mute: низ пропал, хотя бочка, снейр, хэт, аккорды и лид звучат. Нажми Mute ещё раз — бас вернётся.',
    snapshot: { pattern: mixGroove, patterns: [mixGroove], bpm: 118, swing: 0, kit: buildStudioKit(DEFAULT_KIT_PRESET_IDS), mix: buildMix({ bass: { mute: true } }) },
    steps: TWO_BARS,
  },
  {
    id: 'genre-techno',
    kind: 'genre',
    prompt: 'А это что за жанр?',
    options: ['Хаус', 'Транс', 'Техно', 'Синтвейв'],
    correct: 2,
    explanation: 'Техно: быстрая ровная бочка, тёмный тембр и темп около 130–135 BPM. Здесь нет «тёплого» летнего настроения хауса.',
    snapshot: genreSnapshot('мрачный техно для ночной езды', 202),
    steps: TWO_BARS,
  },
  {
    id: 'sound-bass-sub',
    kind: 'instrument',
    prompt: 'Какой пресет звучит у баса?',
    options: ['Кислотный', 'Саб (почти синус)', 'Тёплый', 'Квадратный'],
    correct: 1,
    explanation: 'Саб — почти чистый синус: слышен только низ, без ярких обертонов. Кислотный и квадратный бас гораздо заметнее «на вкус».',
    snapshot: studioSnapshot(bassPattern, { bass: 'sub', kick: 'soft', snare: 'tight', hat: 'closed' }, { bpm: 112, mix: { bass: { volume: 0.95 } } }),
    steps: TWO_BARS,
  },
  {
    id: 'mix-lead-loud',
    kind: 'mix',
    prompt: 'Послушай грув. Что не так с миксом?',
    options: ['Пропал снейр', 'Лид слишком громкий', 'Бас слишком тихий', 'С миксом всё в порядке'],
    correct: 1,
    explanation: 'Лид выкручен на максимум и перекрывает остальные дорожки. В балансе лид тише бочки и баса.',
    snapshot: { pattern: mixGroove, patterns: [mixGroove], bpm: 118, swing: 0, kit: buildStudioKit(DEFAULT_KIT_PRESET_IDS), mix: buildMix({ lead: { volume: 1.4 } }) },
    steps: TWO_BARS,
  },
  {
    id: 'genre-rock',
    kind: 'genre',
    prompt: 'Что это за жанр?',
    options: ['Рок', 'Диско', 'Эмбиент', 'Хип-хоп'],
    correct: 0,
    explanation: 'Рок: плотная бочка, громкий снейр и гитарный тембр. Ритм быстрый и прямой, без «клубной» мягкости.',
    snapshot: genreSnapshot('злой рок с гитарой 140 bpm', 303),
    steps: TWO_BARS,
  },
  {
    id: 'sound-hat-open',
    kind: 'instrument',
    prompt: 'Какой пресет звучит у хэта?',
    options: ['Закрытый (короткий тик)', 'Хрустящий', 'Открытый (долгое «тссс»)'],
    correct: 2,
    explanation: 'Открытый хэт тянется дольше: между ударами слышно «тссс». Закрытый и хрустящий обрываются почти сразу.',
    snapshot: studioSnapshot(hatPattern, { hat: 'open', kick: 'club', snare: 'classic', bass: 'warm' }, { bpm: 112, mix: { hat: { volume: 0.8 } } }),
    steps: TWO_BARS,
  },
  {
    id: 'mix-ok',
    kind: 'mix',
    prompt: 'Послушай грув. Что не так с миксом?',
    options: ['Пропал лид', 'Пропал хэт', 'С миксом всё в порядке', 'Снейр слишком громкий'],
    correct: 2,
    explanation: 'Все дорожки на месте и сбалансированы: кик и бас держат основу, аккорды, лид и пэд — на втором плане. Иногда правильный ответ — «всё в порядке».',
    snapshot: { pattern: mixGroove, patterns: [mixGroove], bpm: 118, swing: 0, kit: buildStudioKit(DEFAULT_KIT_PRESET_IDS), mix: buildMix() },
    steps: TWO_BARS,
  },
];
