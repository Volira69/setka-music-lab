export type TrackId =
  | 'kick'
  | 'snare'
  | 'hat'
  | 'bass'
  | 'chords'
  | 'lead'
  | 'pad'
  | 'guitar'
  | 'guitar2'
  | 'guitar3';
export type GuitarTrackId = 'guitar' | 'guitar2' | 'guitar3';
export type GuitarMode = 'chords' | 'notes';
export type GuitarWhich = 1 | 2 | 3;
export type MelodicTrackId = 'bass' | 'chords' | 'lead' | 'pad' | 'guitar' | 'guitar2' | 'guitar3';
export type ScaleMode = 'minor' | 'major';
export type ChordQuality = 'min' | 'maj' | 'min7' | 'maj7';

export interface Step {
  on: boolean;
  /** MIDI-нота для баса и лида (заполнена и у выключенных шагов). */
  note?: number;
  /** MIDI-ноты аккорда для дорожек chords и pad. */
  notes?: number[];
}

export type Pattern = Record<TrackId, Step[]>;

export interface TrackMix {
  volume: number;
  pan: number;
  mute?: boolean;
}

export type MixMap = Partial<Record<TrackId, TrackMix>>;

export interface SoundProfile {
  kickFreq: number;
  kickDecay: number;
  kickClick: number;
  snareTone: number;
  snareDecay: number;
  snareNoise: number;
  hatDecay: number;
  bassWave: OscillatorType;
  bassCutoff: number;
  bassQ: number;
  bassSub: number;
  chordWave: OscillatorType;
  chordCutoff: number;
  chordAttack: number;
  leadWave: OscillatorType;
  leadCutoff: number;
  leadRelease: number;
  padWave: OscillatorType;
  padCutoff: number;
  padAttack: number;
  /** Гитара: волна, срез фильтра, длина затухания и сила перегруза (0…1). */
  guitarWave: OscillatorType;
  guitarCutoff: number;
  guitarDecay: number;
  guitarDrive: number;
  reverb: number;
  delay: number;
}

export interface PlaybackSnapshot {
  pattern: Pattern;
  /** Несколько тактов подряд: бар i берёт patterns[i % patterns.length]. */
  patterns?: Pattern[];
  bpm: number;
  swing?: number;
  kit?: SoundProfile;
  mix?: MixMap;
  /** Записанные и загруженные аудиодорожки: играют вместе с лупом. */
  audioClips?: AudioClipPlayback[];
}

/** Аудиодорожка для движка: буфер уже расшифрован. */
export interface AudioClipPlayback {
  startSec: number;
  trimStart: number;
  trimEnd: number;
  gain: number;
  mute?: boolean;
  buffer: AudioBuffer;
}

/** Аудиодорожка проекта (без буфера): хранится в localStorage. */
export interface StudioAudioClip {
  id: string;
  name: string;
  /** Где начинается клип в лупе, сек от старта лупа. */
  startSec: number;
  /** Обрезка начала и конца файла, сек от начала исходника. */
  trimStart: number;
  trimEnd: number;
  /** Полная длина исходника, сек. */
  duration: number;
  gain: number;
  mute: boolean;
  source: 'record' | 'upload';
}

/** Аудиодорожка в памяти: метаданные, буфер и форма волны. */
export interface StudioAudioClipRuntime extends StudioAudioClip {
  buffer: AudioBuffer | null;
  peaks: number[];
}

/** Выбранные пресеты звука для дорожек студии. */
export interface KitPresetIds {
  kick: string;
  snare: string;
  hat: string;
  bass: string;
  lead: string;
  guitar: string;
}

export type InstrumentId =
  | 'siren'
  | 'bass'
  | 'piano'
  | 'guitar'
  | 'bells'
  | 'chip'
  | 'strings'
  | 'flute'
  | 'organ'
  | 'sax'
  | 'vocal'
  | 'drums';

export type SectionKind =
  | 'intro'
  | 'verse'
  | 'build'
  | 'chorus'
  | 'drop'
  | 'breakdown'
  | 'chorusFinal'
  | 'verse2'
  | 'bridge'
  | 'outro';

export interface SongSection {
  id: string;
  name: string;
  kind: SectionKind;
  bars: number;
  /** 0…1 — насколько плотная и громкая секция. */
  energy: number;
  description: string;
  /** Паттерны по барам: бар i берёт patterns[i % patterns.length]. */
  patterns: Pattern[];
}

export type GenreId =
  | 'house'
  | 'techno'
  | 'dnb'
  | 'lofi'
  | 'synthwave'
  | 'trance'
  | 'hiphop'
  | 'ambient'
  | 'disco'
  | 'rock'
  | 'dubstep'
  | 'phonk';

export type MoodId = 'happy' | 'sad' | 'dark' | 'calm' | 'energetic' | 'epic';

export interface GeneratedSong {
  title: string;
  prompt: string;
  seed: number;
  bpm: number;
  mood: MoodId;
  moodLabel: string;
  genre: GenreId;
  genreLabel: string;
  keyLabel: string;
  scale: ScaleMode;
  bpmSource: 'prompt' | 'genre' | 'tempo';
  moodWord?: string;
  genreWord?: string;
  bpmInPrompt?: number;
  /** Распознанные инструменты и детали запроса. */
  instruments?: InstrumentId[];
  instrumentLabels?: string[];
  genreInferred?: boolean;
  moodInferred?: boolean;
  swing: number;
  kit: SoundProfile;
  sections: SongSection[];
  createdAt: number;
}

export interface StudioMelodicSettings {
  bassRoot: number;
  bassPattern: string;
  chordRoot: number;
  chordType: ChordQuality;
  chordPattern: string;
  leadRoot: number;
  leadPattern: string;
  guitarRoot: number;
  guitarMode: GuitarMode;
  guitarChordType: ChordQuality;
  guitarPattern: string;
  /** Сколько гитар открыто в проекте: 1 — основная, 2 — плюс соло, 3 — плюс бас-гитара. */
  guitarCount?: number;
  guitar2Root?: number;
  guitar2Mode?: GuitarMode;
  guitar2ChordType?: ChordQuality;
  guitar2Pattern?: string;
  guitar3Root?: number;
  guitar3Mode?: GuitarMode;
  guitar3ChordType?: ChordQuality;
  guitar3Pattern?: string;
}

export interface StudioSnapshot {
  pattern: Pattern;
  bpm: number;
  settings: StudioMelodicSettings;
  patterns?: Pattern[];
  bars?: number;
  activeBar?: number;
  swing?: number;
  mix?: MixMap;
  kitPresets?: KitPresetIds;
  fromGenerator?: boolean;
  projectCount?: number;
}

/** Упражнение пения с микрофоном в уроке. */
export interface VocalPracticeSpec {
  kind: 'breath' | 'hold' | 'pitch';
  /** Сколько секунд нужно ровно держать звук (или попадать в ноту). */
  seconds: number;
  title: string;
  instruction: string;
  hint?: string;
  /** Цель по ноте для kind === 'pitch' (MIDI). */
  targetMidi?: number;
  /** Допуск по высоте в центах. */
  toleranceCents?: number;
}

/** Сохранённый результат упражнения пения. */
export interface VocalPracticeResult {
  /** Лучшее время ровного звука/попадания, мс. */
  bestMs: number;
  attempts: number;
  passed: boolean;
  lastAt: number;
}
