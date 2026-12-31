import type {
  ChordQuality,
  GeneratedSong,
  GenreId,
  InstrumentId,
  MoodId,
  Pattern,
  ScaleMode,
  SectionKind,
  SongSection,
  SoundProfile,
  Step,
} from '../types';
import { DEFAULT_KIT, activeSteps, chordNotes, indicesToSteps, maskToSteps, withTracks } from './theory';

/* ------------------------------------------------------------------ */
/* Словари запроса                                                     */
/* ------------------------------------------------------------------ */

export const GENRE_LABELS: Record<GenreId, string> = {
  house: 'хаус',
  techno: 'техно',
  dnb: 'драм-н-бейс',
  lofi: 'lo-fi',
  synthwave: 'синтвейв',
  trance: 'транс',
  hiphop: 'хип-хоп',
  ambient: 'эмбиент',
  disco: 'диско',
  rock: 'рок',
  dubstep: 'дабстеп',
  phonk: 'фонк',
};

export const INSTRUMENT_LABELS: Record<InstrumentId, string> = {
  siren: 'сирена',
  bass: 'мощный бас',
  piano: 'пианино',
  guitar: 'гитара',
  bells: 'колокольчики',
  chip: '8-бит',
  strings: 'струнные',
  flute: 'флейта',
  organ: 'орган',
  sax: 'саксофон',
  vocal: 'вокал',
  drums: 'ударные',
};

export const MOOD_LABELS: Record<MoodId, string> = {
  happy: 'весёлое',
  sad: 'грустное',
  dark: 'мрачное',
  calm: 'спокойное',
  energetic: 'энергичное',
  epic: 'эпичное',
};

/** Ключевые слова жанров: основы слов, которые ищутся в начале слова. */
const GENRE_KEYWORDS: Record<GenreId, string[]> = {
  dnb: ['драм н бейс', 'драм энд бейс', 'drum and bass', 'drum bass', 'dnb', 'джангл', 'jungle', 'драмби', 'драм бейс'],
  dubstep: ['дабстеп', 'дабстэп', 'dubstep', 'дабс', 'wobble'],
  phonk: ['фонк', 'phonk', 'дрифт'],
  rock: ['рок', 'rock', 'метал', 'metal', 'панк', 'punk', 'гранж', 'grunge', 'гараж'],
  synthwave: ['синтвейв', 'synthwave', 'ретро вейв', 'retrowave', 'синти поп', 'synthpop', 'ретро', 'неон', 'outrun', 'аутран', 'дримпоп', 'dream pop'],
  hiphop: ['хип хоп', 'hip hop', 'hiphop', 'hip-hop', 'трэп', 'trap', 'рэп', 'rap', 'бум бэп', 'boom bap', 'дрилл', 'drill'],
  house: ['тек хаус', 'tech house', 'хаус', 'house', 'дип хаус', 'deep house'],
  techno: ['техно', 'techno', 'минимал', 'minimal', 'текно', 'индастриал техно', 'эйсид техно', 'acid techno'],
  trance: ['психоделик транс', 'psytrance', 'транс', 'trance'],
  lofi: ['лоу фай', 'лоуфай', 'lo fi', 'lofi', 'чиллхоп', 'chillhop', 'чилл', 'chill'],
  ambient: ['эмбиент', 'эмбиэнт', 'ambient', 'дрон', 'drone', 'атмосферн'],
  disco: ['ну диско', 'nu disco', 'диско', 'disco', 'фанк', 'funk', 'фанки'],
};

const MOOD_KEYWORDS: Record<MoodId, string[]> = {
  happy: ['весел', 'радост', 'счастлив', 'позитив', 'солнечн', 'летн', 'ярк', 'светл', 'улыб', 'праздничн', 'жизнерадост', 'тепл', 'танцев', 'танцевальн', 'вечеринк', 'клубн', 'мажор', 'добр'],
  sad: ['груст', 'печальн', 'тосклив', 'меланхол', 'дождлив', 'одинок', 'ностальг', 'слез', 'хмур', 'уныл', 'траур', 'депресс', 'осенн', 'прощан', 'разбит'],
  dark: ['мрак', 'мрач', 'темн', 'тьм', 'тень', 'тенев', 'ночн', 'ночь', 'полноч', 'тревожн', 'агресс', 'жестк', 'холодн', 'опасн', 'таинств', 'загадочн', 'индастр', 'зл', 'бешен', 'готик', 'хоррор', 'страшн', 'жутк', 'черн', 'сумрак', 'дарк', 'dark', 'пугающ', 'зловещ', 'бездн', 'демон', 'адск', 'мистич', 'туман', 'страх', 'мгл'],
  calm: ['спокойн', 'расслаб', 'нежн', 'мягк', 'уютн', 'мечтательн', 'тих', 'чилл', 'chill', 'ленив', 'воздушн', 'учеб', 'сон', 'спать', 'медитац', 'умиротвор', 'легк', 'плавн', 'колыбельн', 'нежн', 'акварел'],
  energetic: ['энергичн', 'энерг', 'бодр', 'быстр', 'драйвов', 'мощн', 'спортивн', 'бег', 'трениров', 'активн', 'зажигат', 'динамичн', 'взрывн', 'адренал', 'скорост', 'гонк', 'мотор', 'пляс', 'отрыв'],
  epic: ['эпичн', 'космич', 'космос', 'торжеств', 'величеств', 'героич', 'масштабн', 'саундтрек', 'фантаст', 'звездн', 'далек', 'кино', 'вселен', 'легенд', 'миф', 'батальн', 'битв', 'триумф', 'симфони', 'грандиозн'],
};

const INSTRUMENT_KEYWORDS: Record<InstrumentId, string[]> = {
  siren: ['сирен', 'серен', 'siren'],
  bass: ['бас', 'саб', 'sub', 'низкочастот'],
  piano: ['пианин', 'фортепиан', 'рояль', 'piano', 'клавишн'],
  guitar: ['гитар', 'guitar', 'струн перебор'],
  bells: ['колокольчик', 'колокол', 'позвон', 'bells', 'гонг', 'звон'],
  chip: ['8 бит', '8bit', '8 bit', 'восьми бит', 'чиптюн', 'chiptune', 'пиксел', 'приставк', 'ретро игр'],
  strings: ['скрипк', 'струнн', 'виолончел', 'strings', 'смычков', 'оркестр', 'симфони'],
  flute: ['флейт', 'flute', 'дудк', 'свирел'],
  organ: ['орган', 'organ'],
  sax: ['саксофон', 'sax', 'сакс'],
  vocal: ['вокал', 'голос', 'хор', 'пение', 'поет', 'пой', 'vocal', 'choir'],
  drums: ['ударн', 'барабан', 'drums', 'литавр', 'перкусс'],
};

const GENRE_DEFAULT_MOOD: Record<GenreId, MoodId> = {
  house: 'happy',
  techno: 'dark',
  dnb: 'energetic',
  lofi: 'calm',
  synthwave: 'epic',
  trance: 'epic',
  hiphop: 'dark',
  ambient: 'calm',
  disco: 'happy',
  rock: 'energetic',
  dubstep: 'dark',
  phonk: 'dark',
};

const GENRE_DEFAULT_BPM: Record<GenreId, number> = {
  house: 122,
  techno: 132,
  dnb: 172,
  lofi: 82,
  synthwave: 108,
  trance: 138,
  hiphop: 90,
  ambient: 68,
  disco: 118,
  rock: 128,
  dubstep: 140,
  phonk: 136,
};

const MOOD_BPM_SHIFT: Record<MoodId, number> = {
  happy: 2,
  sad: -5,
  dark: -2,
  calm: -6,
  energetic: 5,
  epic: 0,
};

/* ------------------------------------------------------------------ */
/* Разбор запроса                                                      */
/* ------------------------------------------------------------------ */

export interface ParsedPrompt {
  mood: MoodId;
  genre: GenreId;
  bpm: number;
  bpmSource: 'prompt' | 'genre' | 'tempo';
  bpmInPrompt?: number;
  moodWord?: string;
  genreWord?: string;
  instruments: InstrumentId[];
  instrumentLabels: string[];
  genreInferred: boolean;
  moodInferred: boolean;
  prompt: string;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface KeywordHit {
  word: string;
  index: number;
  length: number;
}

function tokenMatches(token: string, keyword: string): boolean {
  if (keyword.length <= 2) return token === keyword;
  return token.startsWith(keyword);
}

/** Ищет первое вхождение ключевого слова (одно или несколько слов) в тексте. */
function findStem(tokens: string[], keywords: string[]): KeywordHit | null {
  let best: KeywordHit | null = null;
  for (const keyword of keywords) {
    const parts = keyword.split(' ');
    for (let i = 0; i + parts.length <= tokens.length; i++) {
      let ok = true;
      for (let j = 0; j < parts.length; j++) {
        if (!tokenMatches(tokens[i + j], parts[j])) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const hit: KeywordHit = { word: tokens.slice(i, i + parts.length).join(' '), index: i, length: keyword.length };
      if (!best || hit.index < best.index || (hit.index === best.index && hit.length > best.length)) best = hit;
      break;
    }
  }
  return best;
}

function extractBpm(text: string): number | undefined {
  const explicit = text.match(/(\d{2,3})\s*(?:bpm|бпм|б\.п\.м\.?|уд\/мин|ударов в минуту|удар(?:а|ов)? в минуту)/i);
  const fallback = text.match(/(?<![\d-])(\d{2,3})(?![\d-]|\s*(?:[-хx]|год|годы|лет|сек|%|гб|мб))/);
  const raw = explicit?.[1] ?? fallback?.[1];
  if (!raw) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 56 || value > 200) return undefined;
  return Math.round(value);
}

type TempoWord = 'slow' | 'fast' | 'medium';

const TEMPO_WORDS: Record<TempoWord, string[]> = {
  slow: ['медленн', 'медлительн', 'неспешн', 'тормозн', 'slow', 'медляк'],
  fast: ['быстр', 'скор', 'стремительн', 'шустр', 'fast', 'разгонн'],
  medium: ['средн', 'умеренн', 'mid'],
};

function inferGenre(tokens: string[], mood: MoodId, tempo: TempoWord | undefined, instruments: InstrumentId[]): GenreId {
  const has = (stems: string[]) => findStem(tokens, stems) !== null;
  // Явные подсказки по смыслу запроса.
  if (has(['учеб', 'работ', 'сон', 'спать', 'чилл', 'отдых', 'кафе', 'кофе']) && (mood === 'calm' || mood === 'sad')) return 'lofi';
  if (has(['бег', 'трениров', 'спорт', 'гонк', 'скорост'])) return 'dnb';
  if (has(['вечеринк', 'танц', 'клуб', 'дискотек'])) return 'house';
  if (has(['улиц', 'рэп', 'читк', 'бум бэп', 'тачк', 'дрифт'])) return 'hiphop';
  if (has(['космос', 'звезд', 'фантаст', 'вселен', 'неон', 'ретро', '80 х', 'восьмидесят'])) return mood === 'calm' ? 'ambient' : 'synthwave';
  if (mood === 'calm') return tempo === 'slow' ? 'ambient' : instruments.includes('piano') || instruments.includes('bells') ? 'ambient' : 'lofi';
  if (mood === 'happy') return 'house';
  if (mood === 'sad') return instruments.includes('guitar') ? 'rock' : 'lofi';
  if (mood === 'energetic') return instruments.includes('guitar') ? 'rock' : 'dnb';
  if (mood === 'epic') return instruments.includes('strings') || instruments.includes('organ') ? 'trance' : 'synthwave';
  // Мрак, тьма, тень и прочее тёмное без жанра — тёмное техно или дарк-эмбиент.
  if (mood === 'dark') return tempo === 'slow' || instruments.includes('strings') || instruments.includes('piano') ? 'ambient' : 'techno';
  return 'house';
}

export function parsePrompt(input: string): ParsedPrompt {
  const text = normalize(input);
  const tokens = text.length > 0 ? text.split(' ') : [];

  // 1. Жанр.
  let genre: GenreId | null = null;
  let genreWord: string | undefined;
  let bestGenre: KeywordHit | null = null;
  for (const id of Object.keys(GENRE_KEYWORDS) as GenreId[]) {
    const found = findStem(tokens, GENRE_KEYWORDS[id]);
    if (found && (!bestGenre || found.index < bestGenre.index || (found.index === bestGenre.index && found.length > bestGenre.length))) {
      bestGenre = found;
      genre = id;
    }
  }
  genreWord = bestGenre?.word;

  // 2. Настроение.
  let mood: MoodId | null = null;
  let moodWord: string | undefined;
  let bestMood: KeywordHit | null = null;
  for (const id of Object.keys(MOOD_KEYWORDS) as MoodId[]) {
    const found = findStem(tokens, MOOD_KEYWORDS[id]);
    if (found && (!bestMood || found.index < bestMood.index || (found.index === bestMood.index && found.length > bestMood.length))) {
      bestMood = found;
      mood = id;
      moodWord = found.word;
    }
  }

  // 3. Темп словами.
  let tempoWord: TempoWord | undefined;
  let tempoFound: KeywordHit | null = null;
  for (const id of Object.keys(TEMPO_WORDS) as TempoWord[]) {
    const found = findStem(tokens, TEMPO_WORDS[id]);
    if (found && (!tempoFound || found.index < tempoFound.index)) {
      tempoFound = found;
      tempoWord = id;
    }
  }
  // «быстрый» уже отмечен как настроение energetic; это одновременно и темп.
  if (tempoWord === 'fast' && mood === 'energetic' && !bestMood) moodWord = tempoFound?.word;

  // 4. Инструменты и детали.
  const instruments: InstrumentId[] = [];
  const instrumentWords: string[] = [];
  for (const id of Object.keys(INSTRUMENT_KEYWORDS) as InstrumentId[]) {
    const found = findStem(tokens, INSTRUMENT_KEYWORDS[id]);
    if (found) {
      instruments.push(id);
      instrumentWords.push(found.word);
    }
  }

  // 5. Если жанр не назван — подбираем по смыслу.
  const genreInferred = genre === null;
  const moodInferred = mood === null;
  if (genre === null) {
    const inferredMood = mood ?? (tempoWord === 'fast' ? 'energetic' : tempoWord === 'slow' ? 'calm' : 'epic');
    const inferredByMood = inferGenre(tokens, inferredMood, tempoWord, instruments);
    genre = inferredByMood;
    if (mood === null) mood = GENRE_DEFAULT_MOOD[inferredByMood];
  }
  if (mood === null) mood = GENRE_DEFAULT_MOOD[genre];

  const bpmInPrompt = extractBpm(text);
  let bpm: number;
  let bpmSource: 'prompt' | 'genre' | 'tempo';
  if (bpmInPrompt !== undefined) {
    bpm = bpmInPrompt;
    bpmSource = 'prompt';
  } else {
    const base = GENRE_DEFAULT_BPM[genre] + (moodInferred ? 0 : MOOD_BPM_SHIFT[mood]);
    bpm = base;
    bpmSource = 'genre';
    if (tempoWord === 'slow') {
      bpm = base <= 110 ? base - 8 : base - 16;
      bpmSource = 'tempo';
    } else if (tempoWord === 'fast') {
      bpm = base >= 150 ? base : base + 14;
      bpmSource = 'tempo';
    } else if (tempoWord === 'medium') {
      bpm = base;
      bpmSource = 'tempo';
    }
  }
  bpm = Math.max(56, Math.min(200, Math.round(bpm)));

  return {
    mood,
    genre,
    bpm,
    bpmSource,
    bpmInPrompt,
    moodWord,
    genreWord,
    instruments,
    instrumentLabels: instruments.map((id) => INSTRUMENT_LABELS[id]),
    genreInferred,
    moodInferred,
    prompt: input.trim(),
  };
}

/* ------------------------------------------------------------------ */
/* Сид и случайность                                                   */
/* ------------------------------------------------------------------ */

function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

/* ------------------------------------------------------------------ */
/* Описание жанров                                                     */
/* ------------------------------------------------------------------ */

type BassStyle = 'offbeat' | 'rolling' | 'dnb' | 'boom' | 'pulse' | 'disco' | 'trap' | 'long';

interface GenreDef {
  sections: SectionKind[];
  barsScale: number;
  swing: number;
  kick: string;
  snare: string;
  hat: string;
  hatBusy: string;
  hatLight: string;
  snareFill: string;
  bassStyle: BassStyle;
  chordRhythm: 'sustain' | 'offbeat' | 'syncopation' | 'pulse';
  introKick: boolean;
  padInVerse: boolean;
  sevenths: boolean;
  melodic: boolean;
  leadMotifs: LeadMotifId[];
  kit: Partial<SoundProfile>;
}

type LeadMotifId = 'anthem' | 'steps' | 'arc' | 'pulse' | 'call' | 'arp' | 'rise' | 'sparse';

const GENRE_DEFS: Record<GenreId, GenreDef> = {
  house: {
    sections: ['intro', 'verse', 'build', 'chorus', 'drop', 'breakdown', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0.05,
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
    hatBusy: '..x.x.x...x.x.x.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'offbeat',
    chordRhythm: 'offbeat',
    introKick: true,
    padInVerse: false,
    sevenths: true,
    melodic: true,
    leadMotifs: ['anthem', 'call', 'arc'],
    kit: {
      kickFreq: 50,
      kickDecay: 0.43,
      kickClick: 0.45,
      hatDecay: 0.085,
      bassCutoff: 880,
      chordWave: 'sawtooth',
      chordCutoff: 2700,
      chordAttack: 0.018,
      leadWave: 'sawtooth',
      leadCutoff: 3300,
      padWave: 'triangle',
      padCutoff: 1500,
      reverb: 0.24,
      delay: 0.18,
    },
  },
  techno: {
    sections: ['intro', 'verse', 'build', 'drop', 'breakdown', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0,
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
    hatBusy: '.x.x.x.x.x.x.x.x',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'rolling',
    chordRhythm: 'offbeat',
    introKick: true,
    padInVerse: false,
    sevenths: false,
    melodic: true,
    leadMotifs: ['pulse', 'arp', 'steps'],
    kit: {
      kickFreq: 44,
      kickDecay: 0.52,
      kickClick: 0.55,
      snareTone: 168,
      snareDecay: 0.15,
      hatDecay: 0.045,
      bassWave: 'square',
      bassCutoff: 430,
      bassQ: 5.5,
      chordWave: 'sawtooth',
      chordCutoff: 1350,
      chordAttack: 0.012,
      leadWave: 'square',
      leadCutoff: 1850,
      padWave: 'sawtooth',
      padCutoff: 700,
      padAttack: 0.5,
      reverb: 0.3,
      delay: 0.22,
    },
  },
  dnb: {
    sections: ['intro', 'verse', 'build', 'drop', 'breakdown', 'chorusFinal', 'outro'],
    barsScale: 2,
    swing: 0.03,
    kick: 'x.........x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    hatBusy: 'x.xxx.x.x.xxx.x.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'dnb',
    chordRhythm: 'syncopation',
    introKick: false,
    padInVerse: false,
    sevenths: true,
    melodic: true,
    leadMotifs: ['arp', 'rise', 'anthem'],
    kit: {
      kickFreq: 52,
      kickDecay: 0.3,
      kickClick: 0.5,
      snareTone: 195,
      snareDecay: 0.21,
      snareNoise: 0.66,
      hatDecay: 0.035,
      bassCutoff: 760,
      chordCutoff: 2500,
      leadWave: 'square',
      leadCutoff: 3300,
      padWave: 'sawtooth',
      padCutoff: 1300,
      reverb: 0.22,
      delay: 0.16,
    },
  },
  lofi: {
    sections: ['intro', 'verse', 'chorus', 'verse2', 'outro'],
    barsScale: 1,
    swing: 0.22,
    kick: 'x.....x...x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    hatBusy: 'x.x.x.x.x.xxx.x.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.x.',
    bassStyle: 'boom',
    chordRhythm: 'sustain',
    introKick: false,
    padInVerse: true,
    sevenths: true,
    melodic: true,
    leadMotifs: ['arc', 'sparse', 'call'],
    kit: {
      kickFreq: 46,
      kickDecay: 0.4,
      kickClick: 0.16,
      snareTone: 170,
      snareDecay: 0.2,
      snareNoise: 0.48,
      hatDecay: 0.045,
      bassWave: 'triangle',
      bassCutoff: 380,
      bassQ: 2,
      bassSub: 0.65,
      chordWave: 'triangle',
      chordCutoff: 1500,
      chordAttack: 0.045,
      leadWave: 'triangle',
      leadCutoff: 1900,
      padWave: 'triangle',
      padCutoff: 850,
      padAttack: 0.45,
      reverb: 0.34,
      delay: 0.2,
    },
  },
  synthwave: {
    sections: ['intro', 'verse', 'chorus', 'bridge', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0,
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    hatBusy: 'x.xxx.x.x.xxx.x.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'pulse',
    chordRhythm: 'syncopation',
    introKick: true,
    padInVerse: true,
    sevenths: true,
    melodic: true,
    leadMotifs: ['anthem', 'arc', 'rise'],
    kit: {
      kickFreq: 50,
      kickDecay: 0.42,
      kickClick: 0.4,
      snareTone: 186,
      snareDecay: 0.23,
      snareNoise: 0.64,
      hatDecay: 0.065,
      bassCutoff: 740,
      chordWave: 'sawtooth',
      chordCutoff: 2000,
      chordAttack: 0.03,
      leadWave: 'sawtooth',
      leadCutoff: 3100,
      padWave: 'sawtooth',
      padCutoff: 1150,
      padAttack: 0.4,
      reverb: 0.36,
      delay: 0.26,
    },
  },
  trance: {
    sections: ['intro', 'verse', 'build', 'chorus', 'breakdown', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0,
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
    hatBusy: '.x.x.x.x.x.x.x.x',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'rolling',
    chordRhythm: 'offbeat',
    introKick: true,
    padInVerse: true,
    sevenths: false,
    melodic: true,
    leadMotifs: ['anthem', 'arc', 'rise'],
    kit: {
      kickFreq: 50,
      kickDecay: 0.45,
      kickClick: 0.42,
      hatDecay: 0.05,
      bassCutoff: 820,
      chordWave: 'sawtooth',
      chordCutoff: 2800,
      chordAttack: 0.02,
      leadWave: 'sawtooth',
      leadCutoff: 3500,
      padWave: 'sawtooth',
      padCutoff: 1400,
      padAttack: 0.38,
      reverb: 0.3,
      delay: 0.24,
    },
  },
  hiphop: {
    sections: ['intro', 'verse', 'chorus', 'verse2', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0.14,
    kick: 'x.....x...x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    hatBusy: 'x.xxx.x.x.x.xxx.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'trap',
    chordRhythm: 'sustain',
    introKick: false,
    padInVerse: false,
    sevenths: true,
    melodic: true,
    leadMotifs: ['call', 'sparse', 'arc'],
    kit: {
      kickFreq: 45,
      kickDecay: 0.5,
      kickClick: 0.28,
      snareTone: 185,
      snareDecay: 0.2,
      snareNoise: 0.55,
      hatDecay: 0.032,
      bassWave: 'sine',
      bassCutoff: 420,
      bassQ: 2.4,
      bassSub: 0.7,
      chordWave: 'triangle',
      chordCutoff: 1700,
      chordAttack: 0.035,
      leadWave: 'square',
      leadCutoff: 2200,
      padWave: 'triangle',
      padCutoff: 950,
      padAttack: 0.4,
      reverb: 0.24,
      delay: 0.16,
    },
  },
  ambient: {
    sections: ['intro', 'verse', 'chorus', 'bridge', 'outro'],
    barsScale: 1,
    swing: 0,
    kick: 'x...............',
    snare: '................',
    hat: '..x.......x.....',
    hatBusy: '..x...x...x...x.',
    hatLight: '..x.......x.....',
    snareFill: '................',
    bassStyle: 'long',
    chordRhythm: 'sustain',
    introKick: false,
    padInVerse: true,
    sevenths: true,
    melodic: true,
    leadMotifs: ['sparse', 'arc', 'call'],
    kit: {
      kickFreq: 44,
      kickDecay: 0.36,
      kickClick: 0.05,
      snareTone: 160,
      snareDecay: 0.25,
      snareNoise: 0.35,
      hatDecay: 0.035,
      bassWave: 'sine',
      bassCutoff: 280,
      bassQ: 1.2,
      bassSub: 0.75,
      chordWave: 'triangle',
      chordCutoff: 1300,
      chordAttack: 0.12,
      leadWave: 'sine',
      leadCutoff: 2100,
      leadRelease: 0.22,
      padWave: 'triangle',
      padCutoff: 1000,
      padAttack: 0.65,
      reverb: 0.46,
      delay: 0.26,
    },
  },
  disco: {
    sections: ['intro', 'verse', 'chorus', 'breakdown', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0.08,
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
    hatBusy: '..x.x.x...x.x.x.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'disco',
    chordRhythm: 'syncopation',
    introKick: true,
    padInVerse: false,
    sevenths: true,
    melodic: true,
    leadMotifs: ['call', 'arc', 'anthem'],
    kit: {
      kickFreq: 52,
      kickDecay: 0.38,
      kickClick: 0.46,
      hatDecay: 0.08,
      bassCutoff: 980,
      bassQ: 3.6,
      chordWave: 'sawtooth',
      chordCutoff: 3000,
      chordAttack: 0.014,
      leadWave: 'sawtooth',
      leadCutoff: 3400,
      padWave: 'triangle',
      padCutoff: 1700,
      reverb: 0.24,
      delay: 0.18,
    },
  },
  rock: {
    sections: ['intro', 'verse', 'chorus', 'verse2', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0.02,
    kick: 'x.......x.x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    hatBusy: 'x.xxx.x.x.xxx.x.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'pulse',
    chordRhythm: 'syncopation',
    introKick: true,
    padInVerse: false,
    sevenths: false,
    melodic: true,
    leadMotifs: ['anthem', 'arc', 'call'],
    kit: {
      kickFreq: 50,
      kickDecay: 0.36,
      kickClick: 0.56,
      snareTone: 190,
      snareDecay: 0.19,
      snareNoise: 0.7,
      hatDecay: 0.05,
      bassWave: 'sawtooth',
      bassCutoff: 820,
      bassQ: 2.4,
      bassSub: 0.5,
      chordWave: 'sawtooth',
      chordCutoff: 2300,
      chordAttack: 0.012,
      leadWave: 'sawtooth',
      leadCutoff: 2900,
      padWave: 'triangle',
      padCutoff: 1000,
      reverb: 0.2,
      delay: 0.12,
    },
  },
  dubstep: {
    sections: ['intro', 'verse', 'build', 'drop', 'breakdown', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0,
    kick: 'x.........x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    hatBusy: 'x.xxx.x.x.xxx.x.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'dnb',
    chordRhythm: 'sustain',
    introKick: false,
    padInVerse: false,
    sevenths: true,
    melodic: true,
    leadMotifs: ['steps', 'pulse', 'rise'],
    kit: {
      kickFreq: 42,
      kickDecay: 0.58,
      kickClick: 0.22,
      snareTone: 165,
      snareDecay: 0.26,
      snareNoise: 0.72,
      hatDecay: 0.04,
      bassWave: 'square',
      bassCutoff: 380,
      bassQ: 8,
      bassSub: 0.7,
      chordWave: 'sawtooth',
      chordCutoff: 1200,
      chordAttack: 0.03,
      leadWave: 'square',
      leadCutoff: 2000,
      padWave: 'sawtooth',
      padCutoff: 800,
      padAttack: 0.5,
      reverb: 0.32,
      delay: 0.24,
    },
  },
  phonk: {
    sections: ['intro', 'verse', 'chorus', 'verse2', 'chorusFinal', 'outro'],
    barsScale: 1,
    swing: 0.1,
    kick: 'x.....x...x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    hatBusy: 'x.xxx.x.x.x.xxx.',
    hatLight: '..x.......x.....',
    snareFill: '....x.......x.xx',
    bassStyle: 'trap',
    chordRhythm: 'sustain',
    introKick: true,
    padInVerse: false,
    sevenths: true,
    melodic: true,
    leadMotifs: ['call', 'sparse', 'arc'],
    kit: {
      kickFreq: 43,
      kickDecay: 0.6,
      kickClick: 0.25,
      snareTone: 200,
      snareDecay: 0.14,
      snareNoise: 0.68,
      hatDecay: 0.034,
      bassWave: 'sine',
      bassCutoff: 360,
      bassQ: 2.4,
      bassSub: 0.85,
      chordWave: 'triangle',
      chordCutoff: 1500,
      chordAttack: 0.03,
      leadWave: 'triangle',
      leadCutoff: 2300,
      padWave: 'triangle',
      padCutoff: 850,
      padAttack: 0.4,
      reverb: 0.28,
      delay: 0.22,
    },
  },
};

/* ------------------------------------------------------------------ */
/* Гармония и секции                                                   */
/* ------------------------------------------------------------------ */

type ChordStepDef = { offset: number; quality: ChordQuality };

const MAJOR_PROGRESSIONS: Record<'bright' | 'calm', ChordStepDef[]> = {
  bright: [
    { offset: 0, quality: 'maj' },
    { offset: 7, quality: 'maj' },
    { offset: 9, quality: 'min' },
    { offset: 5, quality: 'maj' },
  ],
  calm: [
    { offset: 0, quality: 'maj7' },
    { offset: 9, quality: 'min7' },
    { offset: 5, quality: 'maj7' },
    { offset: 7, quality: 'maj' },
  ],
};

const MINOR_PROGRESSIONS: Record<'epic' | 'dark' | 'sad', ChordStepDef[]> = {
  epic: [
    { offset: 0, quality: 'min' },
    { offset: 8, quality: 'maj' },
    { offset: 3, quality: 'maj' },
    { offset: 10, quality: 'maj' },
  ],
  dark: [
    { offset: 0, quality: 'min' },
    { offset: 10, quality: 'maj' },
    { offset: 8, quality: 'maj' },
    { offset: 7, quality: 'maj' },
  ],
  sad: [
    { offset: 0, quality: 'min' },
    { offset: 5, quality: 'min' },
    { offset: 8, quality: 'maj' },
    { offset: 7, quality: 'maj' },
  ],
};

function progressionFor(mood: MoodId, def: GenreDef): { chords: ChordStepDef[]; mode: ScaleMode } {
  if (mood === 'happy') {
    const chords = MAJOR_PROGRESSIONS.bright;
    return { chords: def.sevenths ? chords.map((c, i) => (i === 0 ? { ...c, quality: 'maj7' as ChordQuality } : c)) : chords, mode: 'major' };
  }
  if (mood === 'calm') return { chords: MAJOR_PROGRESSIONS.calm, mode: 'major' };
  if (mood === 'sad') return { chords: MINOR_PROGRESSIONS.sad, mode: 'minor' };
  if (mood === 'dark') return { chords: MINOR_PROGRESSIONS.dark, mode: 'minor' };
  if (mood === 'epic') return { chords: MINOR_PROGRESSIONS.epic, mode: 'minor' };
  return { chords: MINOR_PROGRESSIONS.epic, mode: 'minor' };
}

interface SectionMeta {
  name: string;
  bars: number;
  energy: number;
  description: string;
}

const SECTION_META: Record<SectionKind, SectionMeta> = {
  intro: { name: 'Интро', bars: 2, energy: 0.34, description: 'Знакомство: атмосфера, редкие барабаны и намёк на тему.' },
  verse: { name: 'Куплет', bars: 4, energy: 0.6, description: 'Основной грув: ритм, бас и аккорды держат трек.' },
  build: { name: 'Разгон', bars: 2, energy: 0.66, description: 'Барабанная дробь и растущее напряжение перед дропом.' },
  chorus: { name: 'Припев', bars: 4, energy: 0.84, description: 'Самый узнаваемый фрагмент: мелодия выходит вперёд.' },
  drop: { name: 'Дроп', bars: 4, energy: 1, description: 'Пик энергии: все инструменты звучат плотно и громко.' },
  breakdown: { name: 'Брейкдаун', bars: 2, energy: 0.24, description: 'Пауза в ритме: остаются пэд, аккорды и воздух.' },
  chorusFinal: { name: 'Финал', bars: 4, energy: 0.95, description: 'Припев на новой энергии: больше деталей и ярких акцентов.' },
  verse2: { name: 'Куплет 2', bars: 4, energy: 0.64, description: 'Знакомый грув с новым мелодическим штрихом.' },
  bridge: { name: 'Бридж', bars: 2, energy: 0.36, description: 'Смена настроения: новая гармония и меньше ударных.' },
  outro: { name: 'Аутро', bars: 2, energy: 0.28, description: 'Плавное завершение: трек постепенно отпускает слушателя.' },
};

function qualityForSeven(quality: ChordQuality, up: boolean): ChordQuality {
  if (up) {
    if (quality === 'min') return 'min7';
    if (quality === 'maj') return 'maj7';
  }
  return quality;
}

/** Высота ноты лида: интервал отсчитывается от тоники текущего аккорда. */
function leadNote(chord: ChordStepDef, interval: number): number {
  let note = 72 + chord.offset + interval;
  while (note > 91) note -= 12;
  while (note < 64) note += 12;
  return note;
}

/** Мотивы заданы интервалами от тоники аккорда: так мелодия не спорит с гармонией. */
function motifIntervals(id: LeadMotifId, third: number): { steps: number[]; intervals: number[] } {
  switch (id) {
    case 'anthem':
      return { steps: [0, 2, 4, 6, 8, 10, 12, 14], intervals: [0, 7, 12, 7, 14, 12, 7, third] };
    case 'call':
      return { steps: [0, 2, 4, 8, 10, 12, 14], intervals: [12, 12, 7, 12, 14, 12, 7] };
    case 'arc':
      return { steps: [0, 2, 4, 6, 10, 12, 14], intervals: [0, 7, 12, 14, 12, 7, third] };
    case 'rise':
      return { steps: [0, 2, 4, 6, 8, 10, 12, 14], intervals: [0, third, 7, 12, 14, 12, 19, 24] };
    case 'arp':
      return { steps: [0, 2, 4, 6, 8, 10, 12, 14], intervals: [0, 7, 12, 12 + third, 12, 7, 12, 19] };
    case 'pulse':
      return { steps: [0, 2, 4, 6, 8, 10, 12, 14], intervals: [0, 0, 7, 7, 12, 12, 7, 7] };
    case 'steps':
      return { steps: [0, 2, 4, 6, 8, 10, 12, 14], intervals: [0, third, 7, 12, 7, third, 7, 12] };
    case 'sparse':
    default:
      return { steps: [0, 4, 8, 12, 14], intervals: [0, 7, 12, third, 7] };
  }
}

function makeLeadFromMotif(motif: LeadMotifId, chord: ChordStepDef, transpose = 0): Step[] {
  const third = chord.quality === 'min' || chord.quality === 'min7' ? 3 : 4;
  const { steps, intervals } = motifIntervals(motif, third);
  const map = new Map<number, number>();
  steps.forEach((step, i) => {
    map.set(step, leadNote(chord, intervals[i] + transpose));
  });
  return Array.from({ length: 16 }, (_, i) => ({
    on: map.has(i),
    note: map.get(i) ?? leadNote(chord, transpose),
  }));
}

interface BuildContext {
  genre: GenreId;
  mood: MoodId;
  def: GenreDef;
  progression: ChordStepDef[];
  mode: ScaleMode;
  bpm: number;
  instruments: InstrumentId[];
}

function hasInstrument(ctx: BuildContext, id: InstrumentId): boolean {
  return ctx.instruments.includes(id);
}

/** Сирена: длинные высокие ноты в хуках и разгоне. */
function makeSiren(chord: ChordStepDef, bar: number): Step[] {
  const third = chord.quality === 'min' || chord.quality === 'min7' ? 3 : 4;
  const notes = new Map<number, number>();
  notes.set(0, 79 + chord.offset);
  notes.set(8, 79 + chord.offset + (bar % 2 === 0 ? third + 5 : 7));
  return Array.from({ length: 16 }, (_, i) => ({ on: notes.has(i), note: notes.get(i) ?? 79 + chord.offset }));
}

function bassIntervals(style: BassStyle): (number | null)[] {
  const n = null;
  switch (style) {
    case 'offbeat':
      return [n, n, 0, n, n, n, 12, n, n, n, 0, n, n, n, 7, n];
    case 'rolling':
      return [n, n, 0, n, n, n, 0, n, n, n, 0, n, n, n, 12, 7];
    case 'dnb':
      return [0, n, n, 0, n, n, 12, n, n, n, 0, n, 7, n, 12, n];
    case 'boom':
      return [0, n, n, n, n, n, 0, n, n, n, 7, n, 12, n, n, n];
    case 'pulse':
      return [0, n, 0, n, 12, n, 0, n, 0, n, 12, n, 0, n, 7, n];
    case 'disco':
      return [0, n, 12, n, 0, n, 12, n, 0, n, 12, n, 0, n, 12, 7];
    case 'trap':
      return [0, n, n, n, n, n, 0, n, n, n, 12, n, n, n, 7, n];
    case 'long':
    default:
      return [0, n, n, n, n, n, n, n, 7, n, n, n, n, n, n, n];
  }
}

function makeBass(style: BassStyle, chord: ChordStepDef, gate = 1): Step[] {
  const root = 36 + chord.offset;
  const intervals = bassIntervals(style);
  return Array.from({ length: 16 }, (_, i) => {
    const interval = intervals[i];
    const on = interval !== null && (gate > 0.6 || (i < 8 ? gate > 0.2 : gate > 0.5));
    return { on, note: root + (interval ?? 0) };
  });
}

function chordHits(kind: SectionKind, def: GenreDef, bar: number, bars: number): number[] {
  const groove = def.chordRhythm;
  if (kind === 'intro' || kind === 'breakdown' || kind === 'bridge' || kind === 'outro') {
    return [0, 8];
  }
  if (kind === 'build') {
    return bar < bars - 1 ? [0, 4, 8, 12] : [0, 2, 4, 6, 8, 10, 12, 14];
  }
  if (groove === 'sustain') return [0, 8];
  if (groove === 'offbeat') return [2, 6, 10, 14];
  if (groove === 'pulse') return [0, 2, 4, 6, 8, 10, 12, 14];
  return [0, 3, 6, 10, 12];
}

function buildBuildSnare(bar: number, bars: number): string {
  const progress = (bar + 1) / Math.max(1, bars);
  let mask = '';
  for (let i = 0; i < 16; i++) {
    let on: boolean;
    if (progress < 0.45) on = i % 4 === 0 || i === 14;
    else if (progress < 0.8) on = i % 2 === 0;
    else on = i >= 4 || i === 0;
    mask += on ? 'x' : '.';
  }
  return mask;
}

function leadForKind(
  ctx: BuildContext,
  kind: SectionKind,
  bar: number,
  bars: number,
  chord: ChordStepDef,
  variant: number,
): { steps: Step[] | null; motif: LeadMotifId | null } {
  const { def, progression } = ctx;
  if (!def.melodic) return { steps: null, motif: null };
  let options = def.leadMotifs;
  if (hasInstrument(ctx, 'bells')) options = ['arp', 'arc', 'call'];
  else if (hasInstrument(ctx, 'chip')) options = ['arp', 'steps', 'pulse'];
  else if (hasInstrument(ctx, 'flute')) options = ['arc', 'call', 'sparse'];
  else if (hasInstrument(ctx, 'sax')) options = ['call', 'arc', 'steps'];
  else if (hasInstrument(ctx, 'vocal')) options = ['anthem', 'arc', 'call'];
  else if (hasInstrument(ctx, 'guitar')) options = ['steps', 'anthem', 'arc'];
  else if (hasInstrument(ctx, 'piano')) options = ['arc', 'call', 'anthem'];
  if (hasInstrument(ctx, 'siren')) {
    // Сирена ведёт хук вместо обычного мотива.
    if (kind === 'chorus' || kind === 'drop' || kind === 'chorusFinal' || kind === 'build') {
      return { steps: makeSiren(chord, bar), motif: null };
    }
  }
  if (hasInstrument(ctx, 'piano') && (kind === 'verse' || kind === 'verse2')) {
    return { steps: makeLeadFromMotif('sparse', chord, 0), motif: 'sparse' };
  }
  const choose = (fallback: LeadMotifId): LeadMotifId => options[(variant + fallback.length) % options.length] ?? fallback;

  if (kind === 'intro') {
    const transpose = bar % 2 === 0 ? 0 : 12;
    return { steps: makeLeadFromMotif('sparse', chord, transpose), motif: 'sparse' };
  }
  if (kind === 'verse' || kind === 'verse2') {
    const motif: LeadMotifId = kind === 'verse2' ? choose('call') : 'sparse';
    return { steps: makeLeadFromMotif(motif, chord, kind === 'verse2' ? 12 : 0), motif };
  }
  if (kind === 'build') {
    return { steps: makeLeadFromMotif('steps', chord, bar >= bars - 1 ? 12 : 0), motif: 'steps' };
  }
  if (kind === 'breakdown' || kind === 'bridge') {
    const motif: LeadMotifId = ctx.genre === 'ambient' ? 'arc' : 'sparse';
    const altChord = progression[(bar + 1) % progression.length] ?? chord;
    return { steps: makeLeadFromMotif(motif, altChord, 0), motif };
  }
  if (kind === 'outro') {
    return { steps: makeLeadFromMotif('sparse', chord, 0), motif: 'sparse' };
  }
  // chorus / drop / chorusFinal — главный хук
  const motif = kind === 'drop' ? choose('anthem') : options[0];
  const transpose = kind === 'chorusFinal' ? 12 : 0;
  return { steps: makeLeadFromMotif(motif, chord, transpose), motif };
}

function buildBar(ctx: BuildContext, kind: SectionKind, bar: number, bars: number, sectionIndex: number): Pattern {
  const { def, progression, genre, mood } = ctx;
  const chord = progression[(bar + sectionIndex) % progression.length] ?? progression[0];
  const chordQual: ChordQuality = def.sevenths ? qualityForSeven(chord.quality, true) : chord.quality;
  const chordOffset = chord.offset;
  const chordForBar: ChordStepDef = { offset: chordOffset, quality: chordQual };

  const padRoot = 48 + chordOffset;
  const chordRoot = 60 + chordOffset;

  const layers: Partial<Record<keyof Pattern, Step[]>> = {};
  const isLight = kind === 'intro' || kind === 'breakdown' || kind === 'bridge' || kind === 'outro';
  const isHook = kind === 'chorus' || kind === 'drop' || kind === 'chorusFinal';

  // --- Кик ---
  let kickMask = '';
  if (kind === 'intro' || kind === 'outro') {
    kickMask = def.introKick ? def.kick : '.'.repeat(16);
    if (mood === 'calm' && !def.introKick) kickMask = '.'.repeat(16);
  } else if (isLight) {
    kickMask = kind === 'bridge' && (genre === 'house' || genre === 'trance' || genre === 'disco') ? 'x.......x.......' : '.'.repeat(16);
  } else if (kind === 'build') {
    const progress = (bar + 1) / Math.max(1, bars);
    if (progress < 0.45) kickMask = def.kick;
    else if (progress < 0.8) kickMask = genre === 'dnb' || genre === 'lofi' || genre === 'hiphop' ? '.'.repeat(16) : def.kick;
    else kickMask = def.kick;
  } else {
    kickMask = def.kick;
  }
  if (mood === 'calm' && (kind === 'verse' || kind === 'chorus') && genre !== 'house' && genre !== 'disco' && genre !== 'dnb') {
    // В спокойных жанрах оставляем от бочки только первую и третью доли.
    kickMask = 'x.......x.......';
  }
  layers.kick = maskToSteps(kickMask);

  // --- Снейр / клэп ---
  let snareMask = '.'.repeat(16);
  if (kind === 'build') {
    snareMask = buildBuildSnare(bar, bars);
    if (mood === 'calm') snareMask = snareMask.replace(/x/g, (_, i) => (i % 4 === 0 ? 'x' : '.'));
  } else if (kind === 'verse' || kind === 'verse2' || kind === 'chorus' || kind === 'drop' || kind === 'chorusFinal') {
    if (genre !== 'ambient') snareMask = def.snare;
    if (kind === 'verse' && (genre === 'techno' || genre === 'trance') && bar % 2 === 0) snareMask = '.'.repeat(16);
  } else if (kind === 'intro' || kind === 'outro') {
    if ((genre === 'house' || genre === 'disco') && (bar === bars - 1 || genre === 'disco')) snareMask = def.snare;
  }
  if ((kind === 'chorus' || kind === 'drop' || kind === 'chorusFinal') && bar === bars - 1 && bars >= 4) {
    snareMask = def.snareFill;
  }
  layers.snare = maskToSteps(snareMask);

  // --- Хэт ---
  let hatMask = '.'.repeat(16);
  if (isLight) {
    hatMask = kind === 'breakdown' ? def.hat : def.hatLight;
    if (kind === 'intro' && def.introKick) hatMask = def.hat;
    if (kind === 'outro') hatMask = def.hatLight;
  } else if (kind === 'build') {
    hatMask = def.hatBusy;
  } else if (isHook) {
    hatMask = kind === 'chorus' ? def.hat : def.hatBusy;
    if (genre === 'dnb' || genre === 'lofi' || genre === 'hiphop' || genre === 'synthwave') hatMask = def.hatBusy;
  } else {
    hatMask = def.hat;
  }
  if (mood === 'calm' && genre !== 'lofi' && genre !== 'ambient') {
    hatMask = kind === 'intro' || kind === 'breakdown' || kind === 'outro' ? def.hatLight : def.hat;
  }
  layers.hat = maskToSteps(hatMask);

  // --- Бас ---
  let bassGate = 0;
  if (kind === 'verse' || kind === 'verse2' || kind === 'chorus') bassGate = 1;
  else if (kind === 'drop' || kind === 'chorusFinal') bassGate = 1;
  else if (kind === 'build') bassGate = bar >= bars - 1 ? 0.4 : 0;
  else if (kind === 'bridge') bassGate = 0.7;
  else if (kind === 'intro' || kind === 'outro') bassGate = 0;
  if (genre === 'ambient') {
    if (kind === 'chorus') bassGate = 1;
    else if (kind === 'verse' || kind === 'outro') bassGate = 0.6;
  }
  if (genre === 'lofi' && (kind === 'outro' || kind === 'intro')) bassGate = 0.65;
  if (mood === 'calm' && (kind === 'drop' || kind === 'chorusFinal')) bassGate = 0.8;
  // Деталь «мощный бас»: бас звучит плотнее и чаще, даже в тихих секциях.
  if (hasInstrument(ctx, 'bass') && kind !== 'outro') bassGate = Math.max(bassGate, kind === 'intro' ? 0.65 : 1);
  layers.bass = makeBass(def.bassStyle, chordForBar, bassGate);

  // --- Аккорды ---
  let chordSteps = chordHits(kind, def, bar, bars);
  if (mood === 'calm' && (kind === 'chorus' || kind === 'drop') && def.chordRhythm === 'offbeat') {
    chordSteps = [0, 4, 8, 12];
  }
  // Пианино и струнные: более частые аккордовые удары.
  if (hasInstrument(ctx, 'piano') && !isLight && kind !== 'build') {
    chordSteps = [0, 2, 3, 6, 8, 10, 11, 14];
  } else if (hasInstrument(ctx, 'strings') && isLight) {
    chordSteps = [0, 4, 8, 12];
  } else if (hasInstrument(ctx, 'organ') && !isLight) {
    chordSteps = [0, 3, 6, 8, 11, 14];
  } else if (hasInstrument(ctx, 'guitar') && (kind === 'verse' || kind === 'verse2' || isHook)) {
    chordSteps = [0, 2, 4, 6, 8, 10, 12, 14];
  }
  layers.chords = indicesToSteps(chordSteps).map((step) => ({
    ...step,
    notes: chordNotes(chordRoot, chordQual),
  }));

  // --- Пэд ---
  let padIndices: number[];
  if (isLight) padIndices = [0, 8];
  else if (kind === 'build') padIndices = [0, 8];
  else if (kind === 'verse' || kind === 'verse2') padIndices = def.padInVerse ? [0, 8] : [];
  else padIndices = [0];
  layers.pad = indicesToSteps(padIndices).map((step) => ({
    ...step,
    notes: chordNotes(padRoot, chordQual),
  }));

  // --- Лид ---
  const motifInfo = leadForKind(ctx, kind, bar, bars, chordForBar, sectionIndex);
  if (motifInfo.steps) layers.lead = motifInfo.steps;

  // --- Гитара: аккордовый бой, если в запросе есть слово «гитара» ---
  if (hasInstrument(ctx, 'guitar')) {
    const guitarSteps = isLight ? [0, 8] : kind === 'build' ? [0, 4, 8, 12] : [0, 2, 4, 6, 8, 10, 12, 14];
    layers.guitar = indicesToSteps(guitarSteps).map((step) => ({
      ...step,
      notes: chordNotes(48 + chordOffset, chordQual),
    }));
  }

  return withTracks(layers);
}

function makeKit(def: GenreDef, mood: MoodId, instruments: InstrumentId[] = [], rng?: () => number): SoundProfile {
  const kit: SoundProfile = { ...DEFAULT_KIT, ...def.kit };
  switch (mood) {
    case 'happy':
      kit.bassCutoff *= 1.08;
      kit.chordCutoff *= 1.15;
      kit.leadCutoff *= 1.12;
      kit.padCutoff *= 1.12;
      break;
    case 'dark':
      kit.bassCutoff *= 0.74;
      kit.chordCutoff *= 0.74;
      kit.leadCutoff *= 0.72;
      kit.padCutoff *= 0.72;
      kit.kickDecay *= 1.12;
      kit.reverb *= 1.12;
      break;
    case 'sad':
      kit.bassCutoff *= 0.8;
      kit.chordCutoff *= 0.82;
      kit.leadCutoff *= 0.8;
      kit.padCutoff *= 0.9;
      kit.padAttack *= 1.15;
      kit.reverb *= 1.18;
      break;
    case 'calm':
      kit.bassCutoff *= 0.82;
      kit.chordCutoff *= 0.84;
      kit.leadCutoff *= 0.82;
      kit.padCutoff *= 0.9;
      kit.hatDecay *= 0.85;
      kit.reverb *= 1.2;
      kit.padAttack *= 1.15;
      break;
    case 'energetic':
      kit.kickClick += 0.08;
      kit.chordCutoff *= 1.08;
      kit.leadCutoff *= 1.08;
      kit.bassCutoff *= 1.05;
      break;
    case 'epic':
      kit.reverb *= 1.25;
      kit.delay *= 1.12;
      kit.padCutoff *= 1.08;
      break;
  }

  // Инструменты и детали из запроса меняют тембр и характер звука.
  if (instruments.includes('siren')) {
    kit.leadWave = 'sawtooth';
    kit.leadCutoff = Math.max(kit.leadCutoff, 4200);
    kit.leadRelease = 0.26;
    kit.delay = Math.max(kit.delay, 0.3);
    kit.reverb = Math.max(kit.reverb, 0.34);
  }
  if (instruments.includes('piano')) {
    kit.chordWave = 'triangle';
    kit.chordCutoff = Math.max(kit.chordCutoff, 3200);
    kit.chordAttack = 0.006;
    kit.leadWave = 'triangle';
    kit.leadRelease = 0.14;
    kit.delay = Math.max(kit.delay, 0.2);
  }
  if (instruments.includes('guitar')) {
    kit.bassWave = 'sawtooth';
    kit.bassCutoff = Math.max(kit.bassCutoff, 880);
    kit.bassQ = Math.max(kit.bassQ, 2.2);
    kit.leadWave = 'sawtooth';
    kit.leadCutoff = Math.max(kit.leadCutoff, 2400);
    kit.kickClick += 0.08;
    kit.snareNoise = Math.min(0.92, kit.snareNoise + 0.08);
    // Гитара звучит с перегрузом в энергичных и тёмных жанрах, чисто — в спокойных.
    const driven = mood === 'dark' || mood === 'energetic';
    kit.guitarWave = driven ? 'sawtooth' : 'triangle';
    kit.guitarCutoff = driven ? 2300 : 3000;
    kit.guitarDecay = driven ? 0.55 : 0.7;
    kit.guitarDrive = driven ? 0.8 : 0.12;
  }
  if (instruments.includes('bells')) {
    kit.leadWave = 'sine';
    kit.leadCutoff = Math.max(kit.leadCutoff, 4600);
    kit.leadRelease = 0.32;
    kit.delay = Math.max(kit.delay, 0.32);
    kit.reverb = Math.max(kit.reverb, 0.32);
  }
  if (instruments.includes('chip')) {
    kit.leadWave = 'square';
    kit.leadCutoff = Math.max(kit.leadCutoff, 3800);
    kit.leadRelease = 0.035;
    kit.bassWave = 'square';
    kit.bassCutoff = Math.max(kit.bassCutoff, 900);
    kit.bassQ = Math.max(kit.bassQ, 3);
    kit.hatDecay = Math.min(kit.hatDecay, 0.035);
    kit.snareDecay = Math.min(kit.snareDecay, 0.11);
  }
  if (instruments.includes('strings')) {
    kit.padWave = 'sawtooth';
    kit.padCutoff = Math.max(kit.padCutoff, 1500);
    kit.padAttack = Math.max(kit.padAttack, 0.24);
    kit.chordWave = 'sawtooth';
    kit.chordAttack = Math.max(kit.chordAttack, 0.06);
    kit.reverb = Math.max(kit.reverb, 0.34);
  }
  if (instruments.includes('flute')) {
    kit.leadWave = 'triangle';
    kit.leadCutoff = 2400;
    kit.leadRelease = 0.2;
    kit.reverb = Math.max(kit.reverb, 0.3);
  }
  if (instruments.includes('organ')) {
    kit.chordWave = 'square';
    kit.chordCutoff = Math.min(kit.chordCutoff, 1900);
    kit.chordAttack = 0.006;
    kit.padWave = 'square';
    kit.padCutoff = Math.min(kit.padCutoff, 1100);
  }
  if (instruments.includes('sax')) {
    kit.leadWave = 'sawtooth';
    kit.leadCutoff = Math.min(kit.leadCutoff, 2000);
    kit.leadRelease = 0.16;
    kit.delay = Math.max(kit.delay, 0.22);
  }
  if (instruments.includes('vocal')) {
    kit.padWave = 'triangle';
    kit.chordWave = 'triangle';
    kit.chordCutoff = Math.min(kit.chordCutoff, 2000);
    kit.leadWave = 'triangle';
    kit.leadRelease = 0.22;
    kit.reverb = Math.max(kit.reverb, 0.4);
  }
  if (instruments.includes('drums')) {
    kit.kickClick += 0.1;
    kit.snareNoise = Math.min(0.92, kit.snareNoise + 0.1);
    kit.hatDecay = Math.max(kit.hatDecay, 0.07);
  }
  if (instruments.includes('bass')) {
    kit.bassSub = Math.min(0.95, kit.bassSub + 0.15);
    kit.bassCutoff *= 1.12;
  }
  // Небольшой разброс тембра от запроса к запросу: даже один жанр звучит по-новому.
  if (rng) {
    kit.kickFreq *= 0.94 + rng() * 0.12;
    kit.kickDecay *= 0.9 + rng() * 0.2;
    kit.snareTone *= 0.93 + rng() * 0.14;
    kit.hatDecay *= 0.86 + rng() * 0.28;
    kit.leadCutoff *= 0.84 + rng() * 0.4;
    kit.chordCutoff *= 0.86 + rng() * 0.34;
    kit.bassCutoff *= 0.86 + rng() * 0.32;
    kit.delay *= 0.88 + rng() * 0.24;
  }
  kit.kickFreq = Math.min(68, Math.max(36, kit.kickFreq));
  kit.bassCutoff = Math.min(2600, Math.max(160, kit.bassCutoff));
  kit.chordCutoff = Math.min(6000, Math.max(450, kit.chordCutoff));
  kit.leadCutoff = Math.min(6000, Math.max(600, kit.leadCutoff));
  kit.padCutoff = Math.min(3200, Math.max(320, kit.padCutoff));
  kit.reverb = Math.min(0.6, Math.max(0.1, kit.reverb));
  kit.delay = Math.min(0.42, Math.max(0.06, kit.delay));
  return kit;
}

/** Готовые формы прилагательных по родам: хаус (м), техно (ср), волна (ж). */
const TITLE_WORDS: Record<MoodId, { m: string[]; f: string[]; n: string[] }> = {
  happy: {
    m: ['Солнечный', 'Тёплый', 'Яркий', 'Летний'],
    f: ['Солнечная', 'Тёплая', 'Яркая', 'Летняя'],
    n: ['Солнечное', 'Тёплое', 'Яркое', 'Летнее'],
  },
  sad: {
    m: ['Дождливый', 'Тихий', 'Вечерний'],
    f: ['Дождливая', 'Тихая', 'Вечерняя'],
    n: ['Дождливое', 'Тихое', 'Вечернее'],
  },
  dark: {
    m: ['Ночной', 'Тёмный', 'Холодный'],
    f: ['Ночная', 'Тёмная', 'Холодная'],
    n: ['Ночное', 'Тёмное', 'Холодное'],
  },
  calm: {
    m: ['Мягкий', 'Уютный', 'Спокойный'],
    f: ['Мягкая', 'Уютная', 'Спокойная'],
    n: ['Мягкое', 'Уютное', 'Спокойное'],
  },
  energetic: {
    m: ['Быстрый', 'Дерзкий', 'Разгонный'],
    f: ['Быстрая', 'Дерзкая', 'Разгонная'],
    n: ['Быстрое', 'Дерзкое', 'Разгонное'],
  },
  epic: {
    m: ['Космический', 'Большой', 'Эпичный'],
    f: ['Космическая', 'Большая', 'Эпичная'],
    n: ['Космическое', 'Большое', 'Эпичное'],
  },
};

const TITLE_NEUTER_GENRES: GenreId[] = ['techno', 'disco'];
const TITLE_FEMININE_GENRES: GenreId[] = ['synthwave'];
const TITLE_GENRES: Record<GenreId, string> = {
  house: 'хаус',
  techno: 'техно',
  dnb: 'драм-н-бейс',
  lofi: 'lo-fi',
  synthwave: 'волна',
  trance: 'транс',
  hiphop: 'хип-хоп',
  ambient: 'эмбиент',
  disco: 'диско',
  rock: 'рок',
  dubstep: 'дабстеп',
  phonk: 'фонк',
};

function makeTitle(mood: MoodId, genre: GenreId, rng: () => number): string {
  const words = TITLE_WORDS[mood];
  const list = TITLE_FEMININE_GENRES.includes(genre) ? words.f : TITLE_NEUTER_GENRES.includes(genre) ? words.n : words.m;
  return `${pick(list, rng)} ${TITLE_GENRES[genre]}`;
}

function durationOf(bpm: number, sections: { bars: number }[]): number {
  const totalBars = sections.reduce((sum, section) => sum + section.bars, 0);
  return (totalBars * 4 * 60) / bpm;
}

/** Правилами собирает трек из 4–8 секций. Один и тот же запрос + seed = один и тот же трек. */
export function generateSong(prompt: string, seed?: number, options?: { titleHint?: string }): GeneratedSong {
  const parsed = parsePrompt(prompt);
  const actualSeed = seed ?? hashString(`${normalize(prompt)}|${Date.now()}`);
  const rng = makeRng(actualSeed);
  const def = GENRE_DEFS[parsed.genre];
  const { chords, mode } = progressionFor(parsed.mood, def);

  const ctx: BuildContext = {
    genre: parsed.genre,
    mood: parsed.mood,
    def,
    progression: chords,
    mode,
    bpm: parsed.bpm,
    instruments: parsed.instruments,
  };

  // Небольшая вариация структуры от запроса к запросу: где-то нет разгона, где-то появляется бридж.
  let kinds = [...def.sections];
  const structureRoll = rng();
  if (kinds.includes('build') && !kinds.includes('drop') && structureRoll < 0.3) {
    kinds = kinds.filter((kind) => kind !== 'build');
  } else if (structureRoll > 0.72 && !kinds.includes('bridge') && !kinds.includes('verse2') && kinds.length < 8) {
    const outroIndex = kinds.indexOf('outro');
    if (outroIndex > 0) kinds.splice(outroIndex, 0, 'bridge');
  }

  const sections: SongSection[] = kinds.map((kind, sectionIndex) => {
    const meta = SECTION_META[kind];
    const bars = meta.bars * def.barsScale;
    const patterns: Pattern[] = [];
    for (let bar = 0; bar < bars; bar++) {
      patterns.push(buildBar(ctx, kind, bar, bars, sectionIndex));
    }
    const energy =
      kind === 'build' ? 0.55 + (0.22 * (sectionIndex + 1)) / Math.max(1, kinds.length) : meta.energy;
    return {
      id: `${kind}-${sectionIndex}`,
      name: meta.name,
      kind,
      bars,
      energy: Number(Math.min(1, energy).toFixed(2)),
      description: meta.description,
      patterns,
    };
  });

  const title = options?.titleHint?.trim() || makeTitle(parsed.mood, parsed.genre, rng);

  return {
    title,
    prompt: parsed.prompt,
    seed: actualSeed,
    bpm: parsed.bpm,
    mood: parsed.mood,
    moodLabel: MOOD_LABELS[parsed.mood],
    genre: parsed.genre,
    genreLabel: GENRE_LABELS[parsed.genre],
    keyLabel: mode === 'minor' ? 'до минор' : 'до мажор',
    scale: mode,
    bpmSource: parsed.bpmSource,
    moodWord: parsed.moodWord,
    genreWord: parsed.genreWord,
    bpmInPrompt: parsed.bpmInPrompt,
    instruments: parsed.instruments,
    instrumentLabels: parsed.instrumentLabels,
    genreInferred: parsed.genreInferred,
    moodInferred: parsed.moodInferred,
    swing: def.swing,
    kit: makeKit(def, parsed.mood, parsed.instruments, rng),
    sections,
    createdAt: Date.now(),
  };
}

export function songDuration(song: GeneratedSong): number {
  return durationOf(song.bpm, song.sections);
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/** Первый «главный» бар трека: дроп, иначе припев/финал, иначе куплет. */
export function mainSectionIndex(song: GeneratedSong): number {
  const priority: SectionKind[] = ['drop', 'chorus', 'chorusFinal', 'verse', 'intro'];
  for (const kind of priority) {
    const index = song.sections.findIndex((section) => section.kind === kind);
    if (index >= 0) return index;
  }
  return 0;
}

/** Короткое описание секции для карточек. */
export function sectionSummary(section: SongSection): string {
  const pattern = section.patterns[0];
  const layers: string[] = [];
  if (activeSteps(pattern.kick).length > 0) layers.push('кик');
  if (activeSteps(pattern.bass).length > 0) layers.push('бас');
  if (activeSteps(pattern.chords).length > 0) layers.push('аккорды');
  if (activeSteps(pattern.lead).length > 0) layers.push('лид');
  if (activeSteps(pattern.guitar).length > 0) layers.push('гитара');
  return layers.join(' · ') || 'атмосфера';
}

/** Демо-трек для первого открытия генератора: не запускает звук само по себе. */
export const DEMO_PROMPT = 'весёлый летний хаус 120 bpm';

