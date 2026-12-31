/** Клавиатурный синтезатор: раскладка как в FL Studio — A W S E D F T G Y H U J K. */

export interface SynthKey {
  code: string;
  key: string;
  midi: number;
  black: boolean;
}

export const SYNTH_KEYS: SynthKey[] = [
  { code: 'KeyA', key: 'A', midi: 60, black: false },
  { code: 'KeyW', key: 'W', midi: 61, black: true },
  { code: 'KeyS', key: 'S', midi: 62, black: false },
  { code: 'KeyE', key: 'E', midi: 63, black: true },
  { code: 'KeyD', key: 'D', midi: 64, black: false },
  { code: 'KeyF', key: 'F', midi: 65, black: false },
  { code: 'KeyT', key: 'T', midi: 66, black: true },
  { code: 'KeyG', key: 'G', midi: 67, black: false },
  { code: 'KeyY', key: 'Y', midi: 68, black: true },
  { code: 'KeyH', key: 'H', midi: 69, black: false },
  { code: 'KeyU', key: 'U', midi: 70, black: true },
  { code: 'KeyJ', key: 'J', midi: 71, black: false },
  { code: 'KeyK', key: 'K', midi: 72, black: false },
];

export const SYNTH_KEY_BY_CODE: Record<string, SynthKey> = Object.fromEntries(
  SYNTH_KEYS.map((item) => [item.code, item]),
);

/** Клавиша для MIDI-ноты (60…72). */
export function synthKeyForMidi(midi: number): SynthKey | undefined {
  return SYNTH_KEYS.find((item) => item.midi === midi);
}

export interface SongNote {
  /** Доля от начала (в четвертях, 4/4). */
  beat: number;
  midi: number;
  /** Длительность в долях. */
  dur: number;
}

export interface KeyboardSong {
  id: string;
  title: string;
  /** Чему учит песня или отрывок. */
  subtitle: string;
  bpm: number;
  notes: SongNote[];
}

/** Собирает ровную последовательность нот. */
export function melody(step: number, midis: number[], startBeat = 0): SongNote[] {
  return midis.map((midi, index) => ({
    beat: startBeat + index * step,
    midi,
    dur: Math.max(0.2, step * 0.86),
  }));
}

export function songLengthBeats(song: KeyboardSong): number {
  return song.notes.reduce((max, note) => Math.max(max, note.beat + note.dur), 0);
}

export function totalNotes(song: KeyboardSong): number {
  return song.notes.length;
}

/** 15 песен и законченных отрывков курса синтезатора (все ноты в диапазоне A–K). */
export const SYNTH_SONGS: KeyboardSong[] = [
  {
    id: 'synth-first',
    title: 'Первая нота',
    subtitle: 'Три белые клавиши: A, S, D — и короткая фраза из семи нот',
    bpm: 80,
    notes: melody(0.5, [60, 60, 62, 62, 64, 64, 62]),
  },
  {
    id: 'synth-scale',
    title: 'Гамма вверх',
    subtitle: 'Поступенный подъём от A до K: восемь нот подряд',
    bpm: 84,
    notes: melody(0.5, [60, 62, 64, 65, 67, 69, 71, 72]),
  },
  {
    id: 'synth-major',
    title: 'Мажорный мотив',
    subtitle: 'Светлая фраза с возвращением к первой ноте',
    bpm: 88,
    notes: melody(0.5, [60, 64, 67, 64, 65, 69, 72, 69, 67, 64, 60]),
  },
  {
    id: 'synth-minor',
    title: 'Минорный мотив',
    subtitle: 'Чёрные клавиши W и E меняют настроение на грустное',
    bpm: 88,
    notes: melody(0.5, [60, 63, 67, 63, 62, 65, 69, 65, 67, 63, 60]),
  },
  {
    id: 'synth-leaps',
    title: 'Прыжки через ноту',
    subtitle: 'Чередование клавиш через одну — тренировка координации',
    bpm: 92,
    notes: melody(0.5, [60, 64, 62, 65, 64, 67, 65, 69, 67, 72, 69, 67, 64, 60]),
  },
  {
    id: 'synth-lullaby',
    title: 'Колыбельная',
    subtitle: 'Медленные длинные ноты: слушай паузы между клавишами',
    bpm: 76,
    notes: melody(0.75, [64, 64, 67, 64, 62, 62, 64, 62, 60, 60, 62, 64, 64, 62, 60]),
  },
  {
    id: 'synth-march',
    title: 'Марш',
    subtitle: 'Ровный ритм на белых клавишах: каждая нота — шаг',
    bpm: 112,
    notes: melody(0.5, [60, 60, 64, 64, 65, 65, 67, 67, 60, 60, 64, 64, 65, 67, 64, 60]),
  },
  {
    id: 'synth-joy',
    title: 'Ода к радости',
    subtitle: 'Классический отрывок Бетховена: длинные и короткие ноты вместе',
    bpm: 100,
    notes: melody(0.75, [
      64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62, 62,
      64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 62, 60, 60,
    ]),
  },
  {
    id: 'synth-canon',
    title: 'Канон',
    subtitle: 'Арпеджио Пачелбеля: ноты идут вверх и обратно',
    bpm: 96,
    notes: melody(0.5, [60, 64, 67, 72, 67, 64, 65, 69, 72, 69, 67, 64, 62, 65, 69, 67, 60, 64, 67, 72]),
  },
  {
    id: 'synth-dog',
    title: 'Собачий вальс',
    subtitle: 'Знаменитая шутливая мелодия с прыжком на верхнюю клавишу',
    bpm: 104,
    notes: melody(0.5, [64, 64, 64, 64, 62, 64, 67, 64, 64, 64, 64, 64, 62, 64, 72, 71, 69, 67, 64, 62, 60]),
  },
  {
    id: 'synth-waltz',
    title: 'Вальс',
    subtitle: 'Плавная мелодия на три доли: округлые фразы',
    bpm: 126,
    notes: melody(0.5, [60, 64, 67, 64, 67, 72, 67, 72, 69, 64, 69, 72, 67, 64, 60]),
  },
  {
    id: 'synth-rock',
    title: 'Рок-рифф',
    subtitle: 'Повторяющаяся фигура с возвратом на A — как гитарный рифф',
    bpm: 120,
    notes: melody(0.5, [60, 60, 67, 60, 60, 65, 60, 60, 63, 60, 60, 67, 64, 62, 60]),
  },
  {
    id: 'synth-pop',
    title: 'Синт-поп',
    subtitle: 'Яркий хук на верхних клавишах с ответом внизу',
    bpm: 124,
    notes: melody(0.5, [69, 67, 64, 67, 69, 72, 69, 67, 64, 62, 64, 67, 64, 62, 60, 60]),
  },
  {
    id: 'synth-arp',
    title: 'Арпеджио',
    subtitle: 'Два аккорда подряд: C-мажор и D-минор на клавиатуре',
    bpm: 108,
    notes: melody(0.5, [60, 64, 67, 72, 67, 64, 60, 64, 62, 65, 69, 72, 69, 65, 62, 65, 64, 67, 71, 72, 71, 67, 64, 60]),
  },
  {
    id: 'synth-final',
    title: 'Финал',
    subtitle: 'Итоговая песня курса: 32 ноты, все клавиши и полный темп',
    bpm: 120,
    notes: melody(0.5, [
      60, 64, 67, 72, 69, 67, 64, 60, 62, 65, 69, 72, 69, 65, 62, 60,
      64, 67, 71, 72, 71, 67, 64, 62, 60, 62, 64, 67, 72, 71, 72, 72,
    ]),
  },
];

export interface SynthStage {
  index: number;
  label: string;
  hint: string;
  speed: number;
  pass: number;
  notes: SongNote[];
}

/** Три шага проверки для каждой песни: половина медленно, всё медленно, всё в темпе. */
export function getSynthStages(song: KeyboardSong): SynthStage[] {
  const half = Math.max(1, Math.ceil(song.notes.length / 2));
  return [
    { index: 0, label: 'Первая половина', hint: 'Медленно, 65% темпа — разбери ноты и пальцы', speed: 0.65, pass: 70, notes: song.notes.slice(0, half) },
    { index: 1, label: 'Весь отрывок', hint: 'Учебный темп, 80% — сыграй песню целиком', speed: 0.8, pass: 75, notes: song.notes },
    { index: 2, label: 'На полной скорости', hint: '100% темпа — как в настоящем исполнении', speed: 1, pass: 85, notes: song.notes },
  ];
}
