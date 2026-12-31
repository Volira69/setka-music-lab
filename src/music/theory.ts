import type {
  ChordQuality,
  KitPresetIds,
  MixMap,
  Pattern,
  ScaleMode,
  SoundProfile,
  Step,
  StudioMelodicSettings,
  TrackId,
  TrackMix,
} from '../types';

export const TRACK_IDS: TrackId[] = ['kick', 'snare', 'hat', 'bass', 'chords', 'lead', 'pad', 'guitar', 'guitar2', 'guitar3'];
export const GUITAR_TRACK_IDS: Array<'guitar' | 'guitar2' | 'guitar3'> = ['guitar', 'guitar2', 'guitar3'];

export interface TrackMeta {
  id: TrackId;
  name: string;
  role: string;
  short: string;
  color: string;
  kind: 'drum' | 'melodic';
  defaultVolume: number;
  defaultPan: number;
}

export const TRACK_META: Record<TrackId, TrackMeta> = {
  kick: {
    id: 'kick',
    name: 'Кик',
    role: 'бочка',
    short: 'KICK',
    color: '#FF7A59',
    kind: 'drum',
    defaultVolume: 0.92,
    defaultPan: 0,
  },
  snare: {
    id: 'snare',
    name: 'Снейр',
    role: 'хлопок',
    short: 'SNARE',
    color: '#FFB454',
    kind: 'drum',
    defaultVolume: 0.7,
    defaultPan: 0,
  },
  hat: {
    id: 'hat',
    name: 'Клош / хэт',
    role: 'тарелочка',
    short: 'HAT',
    color: '#E5E36B',
    kind: 'drum',
    defaultVolume: 0.46,
    defaultPan: 0.16,
  },
  bass: {
    id: 'bass',
    name: 'Бас',
    role: 'низкая опора',
    short: 'BASS',
    color: '#49D7E8',
    kind: 'melodic',
    defaultVolume: 0.78,
    defaultPan: 0,
  },
  chords: {
    id: 'chords',
    name: 'Аккорды',
    role: 'гармония',
    short: 'CHORDS',
    color: '#A78BFA',
    kind: 'melodic',
    defaultVolume: 0.5,
    defaultPan: -0.24,
  },
  lead: {
    id: 'lead',
    name: 'Лид',
    role: 'мелодия',
    short: 'LEAD',
    color: '#FF6FB5',
    kind: 'melodic',
    defaultVolume: 0.5,
    defaultPan: 0.14,
  },
  pad: {
    id: 'pad',
    name: 'Пэд',
    role: 'атмосфера',
    short: 'PAD',
    color: '#5FE3B3',
    kind: 'melodic',
    defaultVolume: 0.46,
    defaultPan: 0.26,
  },
  guitar: {
    id: 'guitar',
    name: 'Гитара',
    role: 'ритм',
    short: 'GTR',
    color: '#FFB76B',
    kind: 'melodic',
    defaultVolume: 0.62,
    defaultPan: 0.08,
  },
  guitar2: {
    id: 'guitar2',
    name: 'Гитара 2',
    role: 'соло',
    short: 'GTR 2',
    color: '#FF8F6B',
    kind: 'melodic',
    defaultVolume: 0.56,
    defaultPan: -0.2,
  },
  guitar3: {
    id: 'guitar3',
    name: 'Гитара 3',
    role: 'бас-гитара',
    short: 'GTR 3',
    color: '#E8C15A',
    kind: 'melodic',
    defaultVolume: 0.58,
    defaultPan: 0.2,
  },
};

export const DEFAULT_MIX: Record<TrackId, TrackMix> = {
  kick: { volume: TRACK_META.kick.defaultVolume, pan: TRACK_META.kick.defaultPan },
  snare: { volume: TRACK_META.snare.defaultVolume, pan: TRACK_META.snare.defaultPan },
  hat: { volume: TRACK_META.hat.defaultVolume, pan: TRACK_META.hat.defaultPan },
  bass: { volume: TRACK_META.bass.defaultVolume, pan: TRACK_META.bass.defaultPan },
  chords: { volume: TRACK_META.chords.defaultVolume, pan: TRACK_META.chords.defaultPan },
  lead: { volume: TRACK_META.lead.defaultVolume, pan: TRACK_META.lead.defaultPan },
  pad: { volume: TRACK_META.pad.defaultVolume, pan: TRACK_META.pad.defaultPan },
  guitar: { volume: TRACK_META.guitar.defaultVolume, pan: TRACK_META.guitar.defaultPan },
  guitar2: { volume: TRACK_META.guitar2.defaultVolume, pan: TRACK_META.guitar2.defaultPan },
  guitar3: { volume: TRACK_META.guitar3.defaultVolume, pan: TRACK_META.guitar3.defaultPan },
};

export const DEFAULT_KIT: SoundProfile = {
  kickFreq: 48,
  kickDecay: 0.42,
  kickClick: 0.38,
  snareTone: 180,
  snareDecay: 0.17,
  snareNoise: 0.58,
  hatDecay: 0.06,
  bassWave: 'sawtooth',
  bassCutoff: 640,
  bassQ: 4.2,
  bassSub: 0.55,
  chordWave: 'sawtooth',
  chordCutoff: 2300,
  chordAttack: 0.018,
  leadWave: 'square',
  leadCutoff: 2600,
  leadRelease: 0.08,
  padWave: 'sawtooth',
  padCutoff: 1100,
  padAttack: 0.35,
  guitarWave: 'triangle',
  guitarCutoff: 2800,
  guitarDecay: 0.7,
  guitarDrive: 0,
  reverb: 0.22,
  delay: 0.16,
};

export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const FLAT_BY_PC: Record<number, string> = {
  0: 'C',
  1: 'Db',
  2: 'D',
  3: 'Eb',
  4: 'E',
  5: 'F',
  6: 'Gb',
  7: 'G',
  8: 'Ab',
  9: 'A',
  10: 'Bb',
  11: 'B',
};

export function midiToName(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  return `${NOTE_NAMES[pc]}${Math.floor(midi / 12) - 1}`;
}

/** Имя без октавы, с бемолями — для аккордов и подписей. */
export function pitchClassName(midi: number): string {
  return FLAT_BY_PC[((midi % 12) + 12) % 12];
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export const SCALES: Record<ScaleMode, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
};

export function scaleNote(rootMidi: number, mode: ScaleMode, degree: number): number {
  const intervals = SCALES[mode];
  const octave = Math.floor(degree / 7);
  const index = ((degree % 7) + 7) % 7;
  return rootMidi + octave * 12 + intervals[index];
}

export interface ChordTypeInfo {
  id: ChordQuality;
  label: string;
  short: string;
  intervals: number[];
}

export const CHORD_TYPES: ChordTypeInfo[] = [
  { id: 'min', label: 'Минор', short: 'm', intervals: [0, 3, 7] },
  { id: 'maj', label: 'Мажор', short: '', intervals: [0, 4, 7] },
  { id: 'min7', label: 'Минор 7', short: 'm7', intervals: [0, 3, 7, 10] },
  { id: 'maj7', label: 'Мажор 7', short: 'maj7', intervals: [0, 4, 7, 11] },
];

export function chordTypeInfo(quality: ChordQuality): ChordTypeInfo {
  return CHORD_TYPES.find((item) => item.id === quality) ?? CHORD_TYPES[0];
}

export function chordNotes(rootMidi: number, quality: ChordQuality): number[] {
  return chordTypeInfo(quality).intervals.map((interval) => rootMidi + interval);
}

export function chordLabel(rootMidi: number, quality: ChordQuality): string {
  return `${pitchClassName(rootMidi)}${chordTypeInfo(quality).short}`;
}

/* ------------------------------------------------------------------ */
/* Пресеты для дорожек секвенсора                                      */
/* ------------------------------------------------------------------ */

export interface RhythmPreset {
  id: string;
  label: string;
  hint: string;
  /** 16 значений: null — шаг выключен, число — смещение в полутонах. */
  offsets: (number | null)[];
}

export const BASS_PRESETS: RhythmPreset[] = [
  {
    id: 'offbeat',
    label: 'Оффбит',
    hint: 'Между бочками — фирменный приём хауса',
    offsets: [null, null, 0, null, null, null, 12, null, null, null, 0, null, null, null, 7, null],
  },
  {
    id: 'pulse',
    label: 'Пульс',
    hint: 'Одна нота на каждую долю',
    offsets: [0, null, null, null, 0, null, null, null, 0, null, null, null, 0, null, null, null],
  },
  {
    id: 'eighths',
    label: 'Восьмые',
    hint: 'Ровные восьмые с подъёмом на octave',
    offsets: [0, null, 0, null, 12, null, 0, null, 0, null, 0, null, 12, null, 7, null],
  },
  {
    id: 'syncopation',
    label: 'Синкопа',
    hint: 'Смещения и пропуски: бас «подталкивает» ритм',
    offsets: [0, null, null, 0, null, null, 12, null, 0, null, null, 0, null, null, 7, null],
  },
  {
    id: 'octaves',
    label: 'Октавы',
    hint: 'Восьмые с прыжками на октаву — драйвово',
    offsets: [0, null, 12, null, 0, null, 12, null, 0, null, 12, null, 0, null, 7, null],
  },
  { id: 'empty', label: 'Пусто', hint: 'Очистить дорожку', offsets: Array(16).fill(null) },
];

export const CHORD_PRESETS: RhythmPreset[] = [
  {
    id: 'offbeat',
    label: 'Оффбит',
    hint: 'Короткие стаккато между долями',
    offsets: [null, null, 0, null, null, null, 0, null, null, null, 0, null, null, null, 0, null],
  },
  {
    id: 'quarters',
    label: 'Доли',
    hint: 'Аккорд на каждую долю',
    offsets: [0, null, null, null, 0, null, null, null, 0, null, null, null, 0, null, null, null],
  },
  {
    id: 'eighths',
    label: 'Восьмые',
    hint: 'Плотная подложка восьмыми',
    offsets: [0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 0, null],
  },
  {
    id: 'syncopation',
    label: 'Синкопа',
    hint: 'Акценты со сдвигом — как в соуле и хаусе',
    offsets: [0, null, null, 0, null, null, 0, null, null, null, 0, null, 0, null, null, null],
  },
  { id: 'empty', label: 'Пусто', hint: 'Очистить дорожку', offsets: Array(16).fill(null) },
];

export const LEAD_PRESETS: RhythmPreset[] = [
  {
    id: 'phrase',
    label: 'Фраза',
    hint: 'Короткий мотив с паузой в середине',
    offsets: [0, null, 2, null, 4, null, 2, null, null, null, 4, null, 2, null, 0, null],
  },
  {
    id: 'rise',
    label: 'Восхождение',
    hint: 'Гамма вверх по ступеням — вопрос к слушателю',
    offsets: [0, null, 1, null, 2, null, 3, null, 4, null, 5, null, 6, null, 7, null],
  },
  {
    id: 'call',
    label: 'Перекличка',
    hint: 'Короткий вопрос и ответ',
    offsets: [4, null, 2, null, 0, null, null, null, 2, null, 4, null, 2, null, 0, null],
  },
  {
    id: 'arp',
    label: 'Арпеджио',
    hint: 'Ноты аккорда по очереди — энергично',
    offsets: [0, null, 2, null, 4, null, 7, null, 4, null, 2, null, 4, null, 7, null],
  },
  { id: 'empty', label: 'Пусто', hint: 'Очистить дорожку', offsets: Array(16).fill(null) },
];

export function findBassPreset(id: string): RhythmPreset {
  return BASS_PRESETS.find((preset) => preset.id === id) ?? BASS_PRESETS[0];
}
export function findChordPreset(id: string): RhythmPreset {
  return CHORD_PRESETS.find((preset) => preset.id === id) ?? CHORD_PRESETS[0];
}
export function findLeadPreset(id: string): RhythmPreset {
  return LEAD_PRESETS.find((preset) => preset.id === id) ?? LEAD_PRESETS[0];
}

/** Ноты для выпадающих списков «Нота»: только белые и чёрные клавиши одной гаммы. */
export const BASS_ROOT_OPTIONS = [36, 38, 39, 41, 43, 44, 46, 48];
export const CHORD_ROOT_OPTIONS = [60, 62, 63, 65, 67, 68, 70];
export const LEAD_ROOT_OPTIONS = [72, 74, 75, 77, 79, 80, 82, 84];

/* ------------------------------------------------------------------ */
/* Сборка паттернов                                                    */
/* ------------------------------------------------------------------ */

export function maskToSteps(mask: string): Step[] {
  return Array.from({ length: 16 }, (_, index) => ({ on: mask[index] === 'x' }));
}

export function indicesToSteps(indices: number[]): Step[] {
  const set = new Set(indices);
  return Array.from({ length: 16 }, (_, index) => ({ on: set.has(index) }));
}

export function activeSteps(steps: Step[]): number[] {
  return steps.map((step, index) => (step.on ? index : -1)).filter((index) => index >= 0);
}

export function stepsToMask(steps: Step[]): string {
  return steps.map((step) => (step.on ? 'x' : '.')).join('');
}

export function makeBassTrack(root: number, presetId: string): Step[] {
  const preset = findBassPreset(presetId);
  return Array.from({ length: 16 }, (_, index) => {
    const offset = preset.offsets[index];
    return { on: offset !== null, note: root + (offset ?? 0) };
  });
}

export function makeChordTrack(root: number, quality: ChordQuality, presetId: string): Step[] {
  const preset = findChordPreset(presetId);
  const notes = chordNotes(root, quality);
  return Array.from({ length: 16 }, (_, index) => ({ on: preset.offsets[index] !== null, notes: [...notes] }));
}

export function makeLeadTrack(root: number, presetId: string, mode: ScaleMode = 'minor'): Step[] {
  const preset = findLeadPreset(presetId);
  return Array.from({ length: 16 }, (_, index) => {
    const degree = preset.offsets[index];
    return { on: degree !== null, note: degree === null ? root : scaleNote(root, mode, degree) };
  });
}

export function makePadTrack(root: number, quality: ChordQuality, indices: number[]): Step[] {
  const notes = chordNotes(root, quality);
  const set = new Set(indices);
  return Array.from({ length: 16 }, (_, index) => ({ on: set.has(index), notes: [...notes] }));
}

export const GUITAR_ROOT_OPTIONS = [48, 50, 51, 53, 55, 57, 59, 60];

export function defaultGuitarPattern(mode: 'chords' | 'notes'): string {
  return mode === 'chords' ? 'quarters' : 'phrase';
}

/** Гитара умеет играть либо аккорды (бой), либо отдельные ноты (рифф). */
export function makeGuitarTrack(
  root: number,
  mode: 'chords' | 'notes',
  quality: ChordQuality,
  presetId: string,
): Step[] {
  return mode === 'chords' ? makeChordTrack(root, quality, presetId) : makeLeadTrack(root, presetId, 'minor');
}

export function blankPattern(): Pattern {
  const drum = (): Step[] => Array.from({ length: 16 }, () => ({ on: false }));
  const defaultChord = chordNotes(60, 'min7');
  return {
    kick: drum(),
    snare: drum(),
    hat: drum(),
    bass: Array.from({ length: 16 }, () => ({ on: false, note: 36 })),
    chords: Array.from({ length: 16 }, () => ({ on: false, notes: [...defaultChord] })),
    lead: Array.from({ length: 16 }, () => ({ on: false, note: 72 })),
    pad: Array.from({ length: 16 }, () => ({ on: false, notes: [...defaultChord] })),
    guitar: Array.from({ length: 16 }, () => ({ on: false, note: 48, notes: [...chordNotes(48, 'min')] })),
    guitar2: Array.from({ length: 16 }, () => ({ on: false, note: 60, notes: [...chordNotes(60, 'min')] })),
    guitar3: Array.from({ length: 16 }, () => ({ on: false, note: 48, notes: [...chordNotes(48, 'min')] })),
  };
}

/** Собирает паттерн из части дорожек, остальные оставляет пустыми. */
export function withTracks(layers: Partial<Record<TrackId, Step[]>>): Pattern {
  const pattern = blankPattern();
  for (const id of TRACK_IDS) {
    const layer = layers[id];
    if (layer) pattern[id] = layer;
  }
  return pattern;
}

export type PartialMix = Partial<Record<TrackId, Partial<TrackMix>>>;

/** Полная карта громкости и панорамы: недостающие поля берутся из DEFAULT_MIX. */
export function buildMix(overrides?: PartialMix): MixMap {
  const result: MixMap = {};
  for (const id of TRACK_IDS) {
    result[id] = { ...DEFAULT_MIX[id], ...(overrides?.[id] ?? {}) };
  }
  return result;
}

export const DEFAULT_STUDIO_BPM = 120;

export const DEFAULT_STUDIO_SETTINGS: StudioMelodicSettings = {
  bassRoot: 36,
  bassPattern: 'offbeat',
  chordRoot: 60,
  chordType: 'min7',
  chordPattern: 'offbeat',
  leadRoot: 72,
  leadPattern: 'phrase',
  guitarRoot: 48,
  guitarMode: 'chords',
  guitarChordType: 'min',
  guitarPattern: 'quarters',
  guitarCount: 1,
  guitar2Root: 60,
  guitar2Mode: 'notes',
  guitar2ChordType: 'min',
  guitar2Pattern: 'phrase',
  guitar3Root: 43,
  guitar3Mode: 'notes',
  guitar3ChordType: 'min',
  guitar3Pattern: 'call',
};

/** Собирает паттерн гитары по её номеру (1 — основная, 2 — соло, 3 — бас-гитара). */
export function makeGuitarTrackByNumber(settings: StudioMelodicSettings, which: 1 | 2 | 3): Step[] {
  if (which === 2) {
    return makeGuitarTrack(
      settings.guitar2Root ?? DEFAULT_STUDIO_SETTINGS.guitar2Root ?? 60,
      settings.guitar2Mode ?? 'notes',
      settings.guitar2ChordType ?? 'min',
      settings.guitar2Pattern ?? defaultGuitarPattern(settings.guitar2Mode ?? 'notes'),
    );
  }
  if (which === 3) {
    return makeGuitarTrack(
      settings.guitar3Root ?? DEFAULT_STUDIO_SETTINGS.guitar3Root ?? 43,
      settings.guitar3Mode ?? 'notes',
      settings.guitar3ChordType ?? 'min',
      settings.guitar3Pattern ?? defaultGuitarPattern(settings.guitar3Mode ?? 'notes'),
    );
  }
  return makeGuitarTrack(settings.guitarRoot, settings.guitarMode, settings.guitarChordType, settings.guitarPattern);
}

/** Стартовая демо-заготовка: приятный грув, который можно сразу слушать и менять. */
export function buildStudioPattern(settings: StudioMelodicSettings): Pattern {
  return {
    kick: maskToSteps('x...x...x...x...'),
    snare: maskToSteps('....x.......x...'),
    hat: maskToSteps('..x...x...x...x.'),
    bass: makeBassTrack(settings.bassRoot, settings.bassPattern),
    chords: makeChordTrack(settings.chordRoot, settings.chordType, settings.chordPattern),
    lead: makeLeadTrack(settings.leadRoot, settings.leadPattern),
    pad: makePadTrack(settings.chordRoot - 12, settings.chordType, [0, 8]),
    guitar: makeGuitarTrack(settings.guitarRoot, settings.guitarMode, settings.guitarChordType, settings.guitarPattern),
    guitar2: Array.from({ length: 16 }, () => ({ on: false, note: settings.guitar2Root ?? 60, notes: [...chordNotes(settings.guitar2Root ?? 60, settings.guitar2ChordType ?? 'min')] })),
    guitar3: Array.from({ length: 16 }, () => ({ on: false, note: settings.guitar3Root ?? 43, notes: [...chordNotes(settings.guitar3Root ?? 43, settings.guitar3ChordType ?? 'min')] })),
  };
}

export function countActive(pattern: Pattern, id: TrackId): number {
  return activeSteps(pattern[id]).length;
}

export function containsAll(pattern: Pattern, id: TrackId, indices: number[]): boolean {
  return indices.every((index) => pattern[id][index]?.on);
}

export function exactly(pattern: Pattern, id: TrackId, indices: number[]): boolean {
  const current = activeSteps(pattern[id]);
  if (current.length !== indices.length) return false;
  const sorted = [...indices].sort((a, b) => a - b);
  return current.every((value, index) => value === sorted[index]);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/* ------------------------------------------------------------------ */
/* Пресеты звука (как в FL Studio)                                     */
/* ------------------------------------------------------------------ */

export type PresetTrackId = 'kick' | 'snare' | 'hat' | 'bass' | 'lead' | 'guitar';

export interface SoundPreset {
  id: string;
  label: string;
  hint: string;
  patch: Partial<SoundProfile>;
}

export const SOUND_PRESETS: Record<PresetTrackId, SoundPreset[]> = {
  kick: [
    { id: 'club', label: 'Клубный', hint: 'Плотный панч по центру', patch: { kickFreq: 48, kickDecay: 0.42, kickClick: 0.38 } },
    { id: 'boom', label: 'Бум 808', hint: 'Глубокий и длинный низ, как в трэпе', patch: { kickFreq: 40, kickDecay: 0.68, kickClick: 0.1 } },
    { id: 'hard', label: 'Хард-техно', hint: 'Короткий удар и злой щелчок', patch: { kickFreq: 56, kickDecay: 0.25, kickClick: 0.82 } },
    { id: 'soft', label: 'Мягкий', hint: 'Тёплый и приглушённый, без щелчка', patch: { kickFreq: 44, kickDecay: 0.36, kickClick: 0.04 } },
    { id: 'punch', label: 'Панч', hint: 'Быстрый удар с яркой атакой', patch: { kickFreq: 62, kickDecay: 0.28, kickClick: 0.55 } },
  ],
  snare: [
    { id: 'classic', label: 'Классика', hint: 'Ровный хлопок с телом', patch: { snareTone: 180, snareDecay: 0.17, snareNoise: 0.58 } },
    { id: 'clap', label: 'Клэп', hint: 'Высокий шумный хлопок ладонями', patch: { snareTone: 245, snareDecay: 0.24, snareNoise: 0.86 } },
    { id: 'tight', label: 'Тайт', hint: 'Короткий и сухой', patch: { snareTone: 210, snareDecay: 0.09, snareNoise: 0.5 } },
    { id: 'deep', label: 'Глубокий', hint: 'Низкий снейр с длинным хвостом', patch: { snareTone: 135, snareDecay: 0.3, snareNoise: 0.42 } },
    { id: 'lofi', label: 'Lo-fi', hint: 'Приглушённый, будто из старой кассеты', patch: { snareTone: 160, snareDecay: 0.2, snareNoise: 0.34 } },
  ],
  hat: [
    { id: 'closed', label: 'Закрытый', hint: 'Короткий тик', patch: { hatDecay: 0.06 } },
    { id: 'crisp', label: 'Хрустящий', hint: 'Совсем короткий и звонкий', patch: { hatDecay: 0.032 } },
    { id: 'open', label: 'Открытый', hint: 'Долгий «тссс» между долями', patch: { hatDecay: 0.2 } },
    { id: 'long', label: 'Длинный шип', hint: 'Шипящий хвост на всю долю', patch: { hatDecay: 0.28 } },
  ],
  bass: [
    { id: 'acid', label: 'Кислотный', hint: 'Пила с резонансом, как в техно', patch: { bassWave: 'sawtooth', bassCutoff: 640, bassQ: 4.2, bassSub: 0.55 } },
    { id: 'warm', label: 'Тёплый', hint: 'Мягкий треугольник и много саба', patch: { bassWave: 'triangle', bassCutoff: 480, bassQ: 1.6, bassSub: 0.72 } },
    { id: 'sub', label: 'Саб', hint: 'Почти чистый синус — только низ', patch: { bassWave: 'sine', bassCutoff: 260, bassQ: 1, bassSub: 0.92 } },
    { id: 'square', label: 'Квадратный', hint: 'Жёсткая атака и гнусавый тембр', patch: { bassWave: 'square', bassCutoff: 820, bassQ: 3.2, bassSub: 0.45 } },
  ],
  lead: [
    { id: 'square', label: 'Квадрат', hint: 'Ретро-звук игровой приставки', patch: { leadWave: 'square', leadCutoff: 2600, leadRelease: 0.08 } },
    { id: 'saw', label: 'Пила', hint: 'Яркий и широкий, как в транс-хуке', patch: { leadWave: 'sawtooth', leadCutoff: 3200, leadRelease: 0.08 } },
    { id: 'bell', label: 'Колокольчик', hint: 'Синус с долгим хвостом', patch: { leadWave: 'sine', leadCutoff: 4600, leadRelease: 0.32, delay: 0.3 } },
    { id: 'flute', label: 'Флейта', hint: 'Мягкий треугольник', patch: { leadWave: 'triangle', leadCutoff: 2200, leadRelease: 0.16 } },
  ],
  guitar: [
    { id: 'clean', label: 'Чистый', hint: 'Мягкие струны без искажений', patch: { guitarWave: 'triangle', guitarCutoff: 2800, guitarDecay: 0.7, guitarDrive: 0 } },
    { id: 'overdrive', label: 'С перегрузом', hint: 'Плотный рок-звук с искажением', patch: { guitarWave: 'sawtooth', guitarCutoff: 2100, guitarDecay: 0.55, guitarDrive: 0.85 } },
    { id: 'acoustic', label: 'Акустика', hint: 'Звонкие струны, короткий хвост', patch: { guitarWave: 'triangle', guitarCutoff: 3800, guitarDecay: 0.4, guitarDrive: 0.08 } },
  ],
};

export const SOUND_PRESET_LABELS: Record<PresetTrackId, string> = {
  kick: 'Бочка',
  snare: 'Снейр',
  hat: 'Хэт',
  bass: 'Бас',
  lead: 'Лид',
  guitar: 'Гитара',
};

export const DEFAULT_KIT_PRESET_IDS: KitPresetIds = {
  kick: 'club',
  snare: 'classic',
  hat: 'closed',
  bass: 'acid',
  lead: 'square',
  guitar: 'clean',
};

export function findSoundPreset(track: PresetTrackId, id: string): SoundPreset {
  const list = SOUND_PRESETS[track];
  return list.find((preset) => preset.id === id) ?? list[0];
}

/** Собирает звучание студии из выбранных пресетов. */
export function buildStudioKit(ids: KitPresetIds): SoundProfile {
  return {
    ...DEFAULT_KIT,
    ...findSoundPreset('kick', ids.kick).patch,
    ...findSoundPreset('snare', ids.snare).patch,
    ...findSoundPreset('hat', ids.hat).patch,
    ...findSoundPreset('bass', ids.bass).patch,
    ...findSoundPreset('lead', ids.lead).patch,
    ...findSoundPreset('guitar', ids.guitar ?? 'clean').patch,
  };
}

/* ------------------------------------------------------------------ */
/* Заготовки и случайный паттерн для студии                           */
/* ------------------------------------------------------------------ */

export interface StudioTemplate {
  id: string;
  label: string;
  hint: string;
  bpm: number;
  swing: number;
  settings: StudioMelodicSettings;
  kitPresets: KitPresetIds;
  pattern: Pattern;
}

export const STUDIO_TEMPLATES: StudioTemplate[] = [
  {
    id: 'house',
    label: 'Хаус 124',
    hint: 'Четыре доли, оффбит-бас и яркие аккорды',
    bpm: 124,
    swing: 0.06,
    settings: { bassRoot: 36, bassPattern: 'offbeat', chordRoot: 60, chordType: 'min7', chordPattern: 'offbeat', leadRoot: 72, leadPattern: 'phrase', guitarRoot: 48, guitarMode: 'chords', guitarChordType: 'min', guitarPattern: 'quarters' },
    kitPresets: { kick: 'club', snare: 'clap', hat: 'closed', bass: 'acid', lead: 'saw', guitar: 'clean' },
    pattern: {
      kick: maskToSteps('x...x...x...x...'),
      snare: maskToSteps('....x.......x...'),
      hat: maskToSteps('..x...x...x...x.'),
      bass: makeBassTrack(36, 'offbeat'),
      chords: makeChordTrack(60, 'min7', 'offbeat'),
      lead: makeLeadTrack(72, 'phrase'),
      pad: makePadTrack(48, 'min7', [0, 8]),
      guitar: makeChordTrack(52, 'min', 'empty'),
      guitar2: makeChordTrack(60, 'min', 'empty'),
      guitar3: makeChordTrack(48, 'min', 'empty'),
    },
  },
  {
    id: 'techno',
    label: 'Техно 132',
    hint: 'Ровная бочка, шестнадцатые хэта и кислотный бас',
    bpm: 132,
    swing: 0,
    settings: { bassRoot: 36, bassPattern: 'syncopation', chordRoot: 60, chordType: 'min', chordPattern: 'offbeat', leadRoot: 72, leadPattern: 'arp', guitarRoot: 48, guitarMode: 'chords', guitarChordType: 'min', guitarPattern: 'quarters' },
    kitPresets: { kick: 'hard', snare: 'tight', hat: 'crisp', bass: 'acid', lead: 'square', guitar: 'clean' },
    pattern: {
      kick: maskToSteps('x...x...x...x...'),
      snare: maskToSteps('....x.......x...'),
      hat: maskToSteps('.x.x.x.x.x.x.x.x'),
      bass: makeBassTrack(36, 'syncopation'),
      chords: makeChordTrack(60, 'min', 'offbeat'),
      lead: makeLeadTrack(72, 'arp'),
      pad: makePadTrack(48, 'min', [0]),
      guitar: makeChordTrack(52, 'min', 'empty'),
      guitar2: makeChordTrack(60, 'min', 'empty'),
      guitar3: makeChordTrack(48, 'min', 'empty'),
    },
  },
  {
    id: 'lofi',
    label: 'Lo-fi 86',
    hint: 'Свинг, мягкие аккорды и уютный бас',
    bpm: 86,
    swing: 0.28,
    settings: { bassRoot: 36, bassPattern: 'syncopation', chordRoot: 60, chordType: 'maj7', chordPattern: 'syncopation', leadRoot: 72, leadPattern: 'call', guitarRoot: 48, guitarMode: 'chords', guitarChordType: 'maj', guitarPattern: 'quarters' },
    kitPresets: { kick: 'soft', snare: 'lofi', hat: 'closed', bass: 'warm', lead: 'bell', guitar: 'clean' },
    pattern: {
      kick: maskToSteps('x.....x...x.....'),
      snare: maskToSteps('....x.......x...'),
      hat: maskToSteps('x.x.x.x.x.x.x.x.'),
      bass: makeBassTrack(36, 'syncopation'),
      chords: makeChordTrack(60, 'maj7', 'syncopation'),
      lead: makeLeadTrack(72, 'call'),
      pad: makePadTrack(48, 'maj7', [0, 8]),
      guitar: makeChordTrack(52, 'maj7', 'empty'),
      guitar2: makeChordTrack(60, 'min', 'empty'),
      guitar3: makeChordTrack(48, 'min', 'empty'),
    },
  },
  {
    id: 'dnb',
    label: 'Драм-н-бейс 172',
    hint: 'Ломаный ритм, быстрый хэт и плотный бас',
    bpm: 172,
    swing: 0.04,
    settings: { bassRoot: 36, bassPattern: 'octaves', chordRoot: 60, chordType: 'min7', chordPattern: 'quarters', leadRoot: 72, leadPattern: 'arp', guitarRoot: 48, guitarMode: 'chords', guitarChordType: 'min', guitarPattern: 'quarters' },
    kitPresets: { kick: 'punch', snare: 'classic', hat: 'crisp', bass: 'square', lead: 'saw', guitar: 'clean' },
    pattern: {
      kick: maskToSteps('x.........x.....'),
      snare: maskToSteps('....x.......x...'),
      hat: maskToSteps('x.x.x.x.x.x.x.x.'),
      bass: makeBassTrack(36, 'octaves'),
      chords: makeChordTrack(60, 'min7', 'quarters'),
      lead: makeLeadTrack(72, 'arp'),
      pad: makePadTrack(48, 'min7', [0]),
      guitar: makeChordTrack(52, 'min', 'empty'),
      guitar2: makeChordTrack(60, 'min', 'empty'),
      guitar3: makeChordTrack(48, 'min', 'empty'),
    },
  },
];

/** Случайный, но музыкальный паттерн: ритм, бас, аккорды и лид согласованы. */
export function makeRandomPattern(rng: () => number = Math.random): { pattern: Pattern; settings: StudioMelodicSettings; bpm: number; swing: number; kitPresets: KitPresetIds } {
  const chance = (p: number) => rng() < p;
  const choose = <T,>(items: T[]): T => items[Math.floor(rng() * items.length) % items.length];

  const kickOptions = ['x...x...x...x...', 'x...x...x...x...', 'x.....x...x.....', 'x...x...x.x.....', 'x..x..x...x..x..', 'x.........x.....'];
  const snareOptions = ['....x.......x...', '....x.......x...', '....x...x...x...', '....x.......x.xx', '..x.x.......x...'];
  const hatOptions = ['..x...x...x...x.', 'x.x.x.x.x.x.x.x.', '.x.x.x.x.x.x.x.x', '..x.x.x...x.x.x.', 'x.xxx.x.x.xxx.x.'];

  const kickMask = choose(kickOptions);
  let snareMask = choose(snareOptions);
  // Бочка и снейр не должны стоять на одном шаге слишком часто.
  if (snareMask === '....x.......x...' && chance(0.4)) snareMask = '....x.......x.xx';
  const hatMask = choose(hatOptions);

  const guitarMode: 'chords' | 'notes' = chance(0.6) ? 'chords' : 'notes';
  const settings: StudioMelodicSettings = {
    bassRoot: choose(BASS_ROOT_OPTIONS.slice(0, 5)),
    bassPattern: choose(['offbeat', 'pulse', 'eighths', 'syncopation', 'octaves']),
    chordRoot: choose([60, 62, 63, 65, 67]),
    chordType: choose(['min', 'maj', 'min7', 'maj7'] as ChordQuality[]),
    chordPattern: choose(['offbeat', 'quarters', 'eighths', 'syncopation']),
    leadRoot: choose([72, 74, 75, 77, 79]),
    leadPattern: choose(['phrase', 'rise', 'call', 'arp']),
    guitarRoot: choose(GUITAR_ROOT_OPTIONS.slice(0, 5)),
    guitarMode,
    guitarChordType: choose(['min', 'maj', 'min7'] as ChordQuality[]),
    guitarPattern: guitarMode === 'chords' ? choose(['quarters', 'offbeat', 'syncopation']) : choose(['phrase', 'call', 'rise']),
  };

  const padIndices = chance(0.35) ? [0, 4, 8, 12] : chance(0.7) ? [0, 8] : [0];
  const guitarCount = chance(0.35) ? 2 : chance(0.2) ? 3 : 1;
  const extraSettings: Partial<StudioMelodicSettings> = {
    guitarCount,
    guitar2Root: choose(GUITAR_ROOT_OPTIONS.slice(2)),
    guitar2Mode: 'notes',
    guitar2ChordType: 'min',
    guitar2Pattern: choose(['phrase', 'call', 'rise']),
    guitar3Root: choose(GUITAR_ROOT_OPTIONS.slice(0, 3)),
    guitar3Mode: 'notes',
    guitar3ChordType: 'min',
    guitar3Pattern: choose(['call', 'arp', 'rise']),
  };
  const mergedSettings: StudioMelodicSettings = { ...settings, ...extraSettings };
  const pattern: Pattern = {
    kick: maskToSteps(kickMask),
    snare: maskToSteps(snareMask),
    hat: chance(0.9) ? maskToSteps(hatMask) : maskToSteps('..x.......x.....'),
    bass: makeBassTrack(settings.bassRoot, settings.bassPattern),
    chords: makeChordTrack(settings.chordRoot, settings.chordType, settings.chordPattern),
    lead: chance(0.85) ? makeLeadTrack(settings.leadRoot, settings.leadPattern) : makeLeadTrack(settings.leadRoot, 'empty'),
    pad: makePadTrack(settings.chordRoot - 12, settings.chordType, padIndices),
    guitar: chance(0.6)
      ? makeGuitarTrack(settings.guitarRoot, settings.guitarMode, settings.guitarChordType, settings.guitarPattern)
      : makeChordTrack(settings.guitarRoot, 'min', 'empty'),
    guitar2: guitarCount >= 2 ? makeGuitarTrackByNumber(mergedSettings, 2) : makeChordTrack(60, 'min', 'empty'),
    guitar3: guitarCount >= 3 ? makeGuitarTrackByNumber(mergedSettings, 3) : makeChordTrack(48, 'min', 'empty'),
  };

  const kitPresets: KitPresetIds = {
    kick: choose(SOUND_PRESETS.kick).id,
    snare: choose(SOUND_PRESETS.snare).id,
    hat: choose(SOUND_PRESETS.hat).id,
    bass: choose(SOUND_PRESETS.bass).id,
    lead: choose(SOUND_PRESETS.lead).id,
    guitar: choose(SOUND_PRESETS.guitar).id,
  };

  return {
    pattern,
    settings: mergedSettings,
    bpm: Math.round(96 + rng() * 46),
    swing: chance(0.4) ? Math.round(rng() * 24) / 100 : 0,
    kitPresets,
  };
}
