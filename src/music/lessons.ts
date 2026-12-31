import type { Pattern, PlaybackSnapshot, SoundProfile, VocalPracticeSpec } from '../types';
import {
  DEFAULT_KIT,
  DEFAULT_MIX,
  DEFAULT_STUDIO_BPM,
  DEFAULT_STUDIO_SETTINGS,
  buildMix,
  buildStudioPattern,
  makeBassTrack,
  makeChordTrack,
  makeLeadTrack,
  makePadTrack,
  maskToSteps,
  withTracks,
} from './theory';
import type { PartialMix } from './theory';
import { MID_LESSONS } from './lessonsMid';
import { ADVANCED_LESSONS } from './lessonsAdv';
import { REC_LESSONS } from './lessonsRec';
import { VOCAL_LESSONS } from './lessonsVocal';

export type LessonModule =
  | 'Ритм'
  | 'Барабаны'
  | 'Гармония'
  | 'Структура'
  | 'Микс'
  | 'Практика'
  | 'Звук'
  | 'Синтез'
  | 'Сведение'
  | 'Аранжировка'
  | 'Жанры'
  | 'Запись'
  | 'Гитара'
  | 'Пение';
export type LessonVisual = 'grid' | 'bpm' | 'beat' | 'structure' | 'balance' | 'eq' | 'pan';
export type LessonLevel = 'base' | 'mid' | 'advanced' | 'recording' | 'vocal';

export interface LessonDemo {
  id: string;
  label: string;
  caption: string;
  bpm: number;
  bars: number;
  pattern: Pattern;
  swing?: number;
  kit?: Partial<SoundProfile>;
  mix?: PartialMix;
}

export interface Lesson {
  id: string;
  level: LessonLevel;
  module: LessonModule;
  title: string;
  subtitle: string;
  minutes: number;
  intro: string;
  bullets: string[];
  flTip: string;
  takeaway: string;
  visual: LessonVisual;
  demos: LessonDemo[];
  studioCta?: boolean;
  /** Практика через микрофон для уроков пения. */
  vocal?: VocalPracticeSpec;
}

/* ------------------------------------------------------------------ */
/* Демо-паттерны для уроков                                            */
/* ------------------------------------------------------------------ */

const fullGroove = (bpm = 118): LessonDemo => {
  const pattern = withTracks({
    kick: maskToSteps('x...x...x...x...'),
    snare: maskToSteps('....x.......x...'),
    hat: maskToSteps('..x.x.x...x.x.x.'),
    bass: makeBassTrack(36, 'offbeat'),
    chords: makeChordTrack(60, 'min7', 'syncopation'),
    lead: makeLeadTrack(72, 'phrase'),
    pad: makePadTrack(48, 'min7', [0, 8]),
  });
  return {
    id: 'groove',
    label: `Полный грув · ${bpm} BPM`,
    caption: 'Все семь дорожек вместе: ритм, низ, гармония и мелодия.',
    bpm,
    bars: 2,
    pattern,
  };
};

const drumsOnly = (kick: string, snare: string, hat: string, bass = true) =>
  withTracks({
    kick: maskToSteps(kick),
    snare: maskToSteps(snare),
    hat: maskToSteps(hat),
    bass: makeBassTrack(36, 'offbeat'),
    ...(bass ? {} : { bass: [] }),
  });

/* ------------------------------------------------------------------ */
/* 15 уроков                                                           */
/* ------------------------------------------------------------------ */

type LessonSeed = Omit<Lesson, 'level'>;

const BASE_LESSONS: LessonSeed[] = [
  {
    id: 'rhythm',
    module: 'Ритм',
    title: 'Ритм и пульс',
    subtitle: 'Почему тело само начинает качать головой',
    minutes: 2,
    intro:
      'Ритм — это чередование звуков и паузы между ними. Ровные повторяющиеся удары создают пульс. Именно пульс помогает слушателю поймать трек и начать двигаться.',
    bullets: [
      'Послушай пример: бочка бьёт ровно, а хэт и снейр добавляют рисунок.',
      'Повтор — главный инструмент ритма: один и тот же рисунок легко узнать.',
      'Паузы важны не меньше звуков. Без них ритм превращается в шум.',
    ],
    flTip:
      'В FL Studio звуки лежат в Channel Rack — это список инструментов. Шаги включают кликом по квадратикам.',
    takeaway: 'Ритм = повтор + паузы. Сначала поймай пульс, потом украшай.',
    visual: 'grid',
    demos: [
      {
        id: 'pulse',
        label: 'Пульс · 110 BPM',
        caption: 'Бочка на каждой доле, снейр на 2 и 4, хэт между долями.',
        bpm: 110,
        bars: 2,
        pattern: drumsOnly('x...x...x...x...', '....x.......x...', '..x...x...x...x.', false),
      },
    ],
  },
  {
    id: 'bpm',
    module: 'Ритм',
    title: 'BPM — скорость трека',
    subtitle: 'Что значит «120 BPM» и почему это важно',
    minutes: 2,
    intro:
      'BPM (beats per minute) — число долей в минуту. Чем больше BPM, тем быстрее звучит трек. При 120 BPM одна доля длится полсекунды, а один такт из четырёх долей — две секунды.',
    bullets: [
      'Включи «Медленно», затем «Быстро»: рисунок один и тот же, меняется только скорость.',
      'Медленный темп (70–95 BPM) звучит спокойно, средний (115–130) — танцевально, быстрый (140+) — гонка.',
      'BPM не равен жанру, но помогает ему: техно обычно 125–140, драм-н-бейс — около 170.',
    ],
    flTip:
      'В FL Studio темп находится на верхней панели рядом с кнопкой Play. Его можно менять прямо во время игры.',
    takeaway: 'BPM задаёт скорость. Смени темп — и тот же рисунок зазвучит по-другому.',
    visual: 'bpm',
    demos: [
      {
        id: 'slow',
        label: 'Медленно · 88 BPM',
        caption: 'Тот же рисунок, но спокойный и широкий.',
        bpm: 88,
        bars: 2,
        pattern: drumsOnly('x...x...x...x...', '....x.......x...', '..x...x...x...x.', false),
      },
      {
        id: 'fast',
        label: 'Быстро · 144 BPM',
        caption: 'Тот же рисунок в два раза энергичнее.',
        bpm: 144,
        bars: 2,
        pattern: drumsOnly('x...x...x...x...', '....x.......x...', '..x...x...x...x.', false),
      },
    ],
  },
  {
    id: 'beat-bar',
    module: 'Ритм',
    title: 'Доля и такт',
    subtitle: 'Считаем «раз-и-два-и-три-и-четыре-и»',
    minutes: 3,
    intro:
      'Доля — это один удар пульса. В популярной музыке доли обычно собираются в такт из четырёх долей: 1, 2, 3, 4. Такой размер называют 4/4. Один такт в нашей сетке — это 16 шагов, по четыре шага на долю.',
    bullets: [
      'Шаги 1–4 — первая доля, 5–8 — вторая, 9–12 — третья, 13–16 — четвёртая.',
      'Бочка в примере стоит на шагах 1, 5, 9, 13 — это и есть «раз, два, три, четыре».',
      'Снейр отвечает на 2 и 4 (шаги 5 и 13), а хэт заполняет промежутки.',
    ],
    flTip:
      'В Piano Roll и Playlist сетка тоже делится на такты. Включи метроном — он отбивает каждую долю.',
    takeaway: '1 такт = 4 доли = 16 шагов. Считай до четырёх — и не потеряешься.',
    visual: 'beat',
    demos: [
      {
        id: 'bar',
        label: 'Такт 4/4 · 100 BPM',
        caption: 'Шестнадцать шагов: считай доли и слушай, где стоят бочка и снейр.',
        bpm: 100,
        bars: 2,
        pattern: drumsOnly('x...x...x...x...', '....x.......x...', 'x.x.x.x.x.x.x.x.', false),
      },
    ],
  },
  {
    id: 'kick',
    module: 'Барабаны',
    title: 'Бочка (кик)',
    subtitle: 'Низкий удар, который держит трек на земле',
    minutes: 3,
    intro:
      'Кик — самый низкий барабан. Он звучит как короткий «бум» и даёт телу ощущение опоры. В танцевальной музыке кик часто ставят на каждую долю: 1, 2, 3, 4.',
    bullets: [
      'Послушай: в примере только бочка, без других инструментов.',
      'Ровная бочка на каждой доле — основа хауса, техно и диско.',
      'Если убрать часть ударов, появится место для баса и грува.',
    ],
    flTip:
      'Бочку в FL Studio обычно ставят в Channel Rack или сразу на Playlist. Начни с 4 ударов на такт.',
    takeaway: 'Кик — фундамент. Он задаёт, где слушатель ставит ногу.',
    visual: 'grid',
    demos: [
      {
        id: 'four',
        label: 'Бочка 4/4 · 115 BPM',
        caption: 'Четыре удара на такт. Ровно и без украшений.',
        bpm: 115,
        bars: 2,
        pattern: withTracks({ kick: maskToSteps('x...x...x...x...') }),
      },
    ],
  },
  {
    id: 'snare',
    module: 'Барабаны',
    title: 'Снейр и хлопок',
    subtitle: 'Ответ на 2 и 4, который собирает ритм',
    minutes: 3,
    intro:
      'Снейр — резкий и звонкий барабан. Вместе с хлопком (клэпом) он обычно звучит на второй и четвёртой долях. Бочка спрашивает — снейр отвечает. Этот приём называют бэкбитом.',
    bullets: [
      'В примере бочка стоит на 1, 2, 3, 4, а снейр — только на 2 и 4 (шаги 5 и 13).',
      'Снейр занимает середину и верх: он не спорит с низкой бочкой.',
      'Попробуй в студии выключить снейр и включить снова — разница слышна сразу.',
    ],
    flTip:
      'Клипы снейра и клэпа удобно держать на отдельных дорожках Playlist, чтобы включать их в нужных секциях.',
    takeaway: 'Бочка + снейр на 2 и 4 = базовый бит почти любого танцевального трека.',
    visual: 'grid',
    demos: [
      {
        id: 'backbeat',
        label: 'Бочка + снейр · 115 BPM',
        caption: 'Бочка на каждой доле, снейр — на второй и четвёртой.',
        bpm: 115,
        bars: 2,
        pattern: drumsOnly('x...x...x...x...', '....x.......x...', '................', false),
      },
    ],
  },
  {
    id: 'hat',
    module: 'Барабаны',
    title: 'Хай-хэт и клош',
    subtitle: 'Тарелочки, которые добавляют движение',
    minutes: 3,
    intro:
      'Хай-хэт (у нас — «клош / хэт») — короткий высокий звук из шума. Он почти не занимает низ и середину, зато отлично заполняет пространство между бочкой и снейром. Восьмые хэты звучат ровно, шестнадцатые — суетливо и энергично.',
    bullets: [
      'Сравни два примера: сначала хэт на каждую вторую клетку, потом на каждую.',
      'Закрытый хэт звучит коротко, открытый — дольше и ярче.',
      'В хаусе любят хэт на слабые доли: между ударами бочки.',
    ],
    flTip:
      'Хэт удобно рисовать в Piano Roll: чем ровнее сетка нот, тем стабильнее грув. Не бойся убирать лишние ноты.',
    takeaway: 'Хэт — это «дыхание» ритма. Меняя его плотность, ты меняешь энергию.',
    visual: 'grid',
    demos: [
      {
        id: 'eighths',
        label: 'Восьмые · 112 BPM',
        caption: 'Хэт через одну клетку — спокойное движение.',
        bpm: 112,
        bars: 2,
        pattern: drumsOnly('x...x...x...x...', '....x.......x...', 'x.x.x.x.x.x.x.x.'),
      },
      {
        id: 'sixteenths',
        label: 'Шестнадцатые · 112 BPM',
        caption: 'Хэт на каждом шаге — плотнее и энергичнее.',
        bpm: 112,
        bars: 2,
        pattern: drumsOnly('x...x...x...x...', '....x.......x...', 'xxxxxxxxxxxxxxxx'),
      },
    ],
  },
  {
    id: 'bass',
    module: 'Гармония',
    title: 'Бас',
    subtitle: 'Низкая нота, которая дружит с бочкой',
    minutes: 3,
    intro:
      'Бас — это низкие ноты, которые держат гармонию и добавляют груву вес. Если бочка — скелет, то бас — мышцы. Бас не обязательно играет постоянно: часто он звучит между ударами бочки, чтобы не мешать ей.',
    bullets: [
      'Сравни примеры: сначала только бочка и хэт, потом добавляется бас.',
      'В примере бас играет между бочками — это приём «оффбит».',
      'Одна нота баса может звучать долго, но для танцевального трека важнее ритм.',
    ],
    flTip:
      'Бас в FL Studio часто делают в плагине вроде 3x Osc или FLEX и рисуют ноты в Piano Roll. Следи, чтобы бас не попадал ровно на кик слишком часто.',
    takeaway: 'Бас даёт низ и движение. Начни с одной ноты и короткого ритма.',
    visual: 'grid',
    demos: [
      {
        id: 'no-bass',
        label: 'Без баса',
        caption: 'Бочка и хэт — основа уже есть, но не хватает веса.',
        bpm: 116,
        bars: 2,
        pattern: withTracks({
          kick: maskToSteps('x...x...x...x...'),
          hat: maskToSteps('..x...x...x...x.'),
        }),
      },
      {
        id: 'with-bass',
        label: 'С басом',
        caption: 'Бас встал между бочками — трек сразу стал плотнее.',
        bpm: 116,
        bars: 2,
        pattern: withTracks({
          kick: maskToSteps('x...x...x...x...'),
          hat: maskToSteps('..x...x...x...x.'),
          bass: makeBassTrack(36, 'offbeat'),
        }),
        kit: { bassCutoff: 760, bassQ: 4 },
      },
    ],
  },
  {
    id: 'chords',
    module: 'Гармония',
    title: 'Аккорды',
    subtitle: 'Несколько нот вместе — и появляется настроение',
    minutes: 3,
    intro:
      'Аккорд — это несколько нот, которые звучат одновременно. Самые простые — трезвучия из трёх нот. Минорный аккорд звучит грустнее, мажорный — светлее. В примере звучит Cm7: до, ми-бемоль, соль и си-бемоль.',
    bullets: [
      'Сравни «Без аккордов» и «С аккордами»: мелодия пока одна и та же, меняется только подложка.',
      'Короткие аккорды-стаккато добавляют ритм, длинные — атмосферу.',
      'Один аккорд может держаться целый такт. Не обязательно менять его каждый шаг.',
    ],
    flTip:
      'В Piano Roll аккорд рисуют несколькими нотами одна под другой. Начни с Cm (до — ми-бемоль — соль) и пробуй добавлять седьмую ноту.',
    takeaway: 'Аккорды задают настроение. Минор — темнее, мажор — светлее.',
    visual: 'grid',
    demos: [
      {
        id: 'no-chords',
        label: 'Без аккордов',
        caption: 'Бочка, хэт и бас — есть движение, но нет настроения.',
        bpm: 114,
        bars: 2,
        pattern: withTracks({
          kick: maskToSteps('x...x...x...x...'),
          snare: maskToSteps('....x.......x...'),
          hat: maskToSteps('..x...x...x...x.'),
          bass: makeBassTrack(36, 'syncopation'),
        }),
      },
      {
        id: 'with-chords',
        label: 'С аккордами Cm7',
        caption: 'Добавился Cm7 — появилась гармония и «цвет».',
        bpm: 114,
        bars: 2,
        pattern: withTracks({
          kick: maskToSteps('x...x...x...x...'),
          snare: maskToSteps('....x.......x...'),
          hat: maskToSteps('..x...x...x...x.'),
          bass: makeBassTrack(36, 'syncopation'),
          chords: makeChordTrack(60, 'min7', 'syncopation'),
          pad: makePadTrack(48, 'min7', [0, 8]),
        }),
        kit: { chordWave: 'sawtooth', chordCutoff: 2300, chordAttack: 0.03, padCutoff: 1000 },
      },
    ],
  },
  {
    id: 'melody',
    module: 'Гармония',
    title: 'Мелодия и лид',
    subtitle: 'Короткая фраза, которую хочется напеть',
    minutes: 3,
    intro:
      'Мелодия — это последовательность нот, которую можно напеть. Лид — главный мелодический инструмент трека. Хорошая мелодия часто состоит из короткой фразы и паузы: слушателю нужно время, чтобы её запомнить.',
    bullets: [
      'Сравни примеры: сначала грув без лида, потом та же основа с мелодией.',
      'Фраза «до — ми-бемоль — соль — ми-бемоль…» начинается с паузы — это нормально.',
      'Лид держится в средних и высоких частотах, чтобы не спорить с басом.',
    ],
    flTip:
      'Мелодию рисуют в Piano Roll. Попробуй сыграть фразу из 3–5 нот и повторить её с небольшим изменением в конце.',
    takeaway: 'Мелодия = короткая фраза + пауза + повтор. Не перегружай её нотами.',
    visual: 'grid',
    demos: [
      {
        id: 'no-lead',
        label: 'Грув без лида',
        caption: 'Бочка, снейр, хэт, бас и аккорды — фундамент готов.',
        bpm: 116,
        bars: 2,
        pattern: withTracks({
          kick: maskToSteps('x...x...x...x...'),
          snare: maskToSteps('....x.......x...'),
          hat: maskToSteps('..x...x...x...x.'),
          bass: makeBassTrack(36, 'eighths'),
          chords: makeChordTrack(60, 'min7', 'syncopation'),
        }),
      },
      {
        id: 'with-lead',
        label: 'С лидом',
        caption: 'Короткая фраза лида выводит трек на первый план.',
        bpm: 116,
        bars: 2,
        pattern: withTracks({
          kick: maskToSteps('x...x...x...x...'),
          snare: maskToSteps('....x.......x...'),
          hat: maskToSteps('..x...x...x...x.'),
          bass: makeBassTrack(36, 'eighths'),
          chords: makeChordTrack(60, 'min7', 'syncopation'),
          lead: makeLeadTrack(72, 'phrase'),
          pad: makePadTrack(48, 'min7', [0]),
        }),
        kit: { leadWave: 'sawtooth', leadCutoff: 3200, delay: 0.2, reverb: 0.24 },
      },
    ],
  },
  {
    id: 'structure',
    module: 'Структура',
    title: 'Структура трека',
    subtitle: 'Интро, куплет, припев, дроп, аутро',
    minutes: 3,
    intro:
      'Трек — это не один бесконечный повтор, а история из секций. Интро знакомит с атмосферой, куплет несёт основной грув, припев или дроп дают пик энергии, а аутро плавно завершает. Обычно секции длятся по 4, 8 или 16 тактов.',
    bullets: [
      'Интро: меньше инструментов, больше воздуха и намёк на тему.',
      'Куплет: ритм, бас и аккорды. Припев или дроп: всё вместе плюс яркая мелодия.',
      'Брейкдаун перед финалом убирает барабаны — после него возвращение звучит мощнее.',
    ],
    flTip:
      'В FL Studio секции собирают на Playlist: один и тот же паттерн можно растянуть на 4 или 8 тактов, а потом добавить или убрать дорожки.',
    takeaway: 'Секции управляют вниманием: напряжение — пик — пауза — возвращение.',
    visual: 'structure',
    demos: [fullGroove(120)],
  },
  {
    id: 'drop',
    module: 'Структура',
    title: 'Разгон и дроп',
    subtitle: 'Как напряжение превращается в энергию',
    minutes: 3,
    intro:
      'Дроп — самый мощный момент трека. К нему слушателя готовят: убирают бас, учащают дробь снейра, добавляют шум и поднимают напряжение. Когда после паузы возвращаются все инструменты, энергия ощущается ярче.',
    bullets: [
      'Включи «Разгон»: бочка и дробь снейра, баса пока нет — это создаёт ожидание.',
      'Затем «Дроп»: возвращаются бас, аккорды и плотный хэт, лид выходит на первый план.',
      'Сравни громкость и плотность: в дропе звучит больше слоёв одновременно.',
    ],
    flTip:
      'В Playlist перед дропом часто ставят автоматизацию громкости или фильтра: она плавно открывает звук. Для новичка достаточно просто убрать бас и добавить снейр-ролл.',
    takeaway: 'Дроп — это контраст. Чем тише и напряжённее разгон, тем сильнее удар.',
    visual: 'grid',
    demos: [
      {
        id: 'build',
        label: 'Разгон',
        caption: 'Дробь снейра, бочка и хэт. Баса нет — он ждёт своего момента.',
        bpm: 124,
        bars: 2,
        pattern: withTracks({
          kick: maskToSteps('x...x...x...x...'),
          snare: maskToSteps('x.x.x.x.xxxxxxxx'),
          hat: maskToSteps('.x.x.x.x.x.x.x.x'),
          chords: makeChordTrack(60, 'min', 'quarters'),
          pad: makePadTrack(48, 'min', [0, 8]),
          lead: makeLeadTrack(72, 'rise'),
        }),
        kit: { chordCutoff: 1500, leadCutoff: 1700, leadWave: 'square' },
      },
      {
        id: 'drop',
        label: 'Дроп',
        caption: 'Бас вернулся, аккорды и лид звучат плотно — это пик энергии.',
        bpm: 124,
        bars: 2,
        pattern: withTracks({
          kick: maskToSteps('x...x...x...x...'),
          snare: maskToSteps('....x.......x...'),
          hat: maskToSteps('.x.x.x.x.x.x.x.x'),
          bass: makeBassTrack(36, 'syncopation'),
          chords: makeChordTrack(60, 'min', 'offbeat'),
          pad: makePadTrack(48, 'min', [0]),
          lead: makeLeadTrack(72, 'arp'),
        }),
        kit: { chordCutoff: 2800, leadCutoff: 3400, leadWave: 'sawtooth', delay: 0.22 },
      },
    ],
  },
  {
    id: 'volume',
    module: 'Микс',
    title: 'Громкость и баланс',
    subtitle: 'Почему «громче» не значит «лучше»',
    minutes: 3,
    intro:
      'Сведение (микс) начинается с баланса громкости. Если один инструмент громче всех, остальные теряются. Хороший баланс — когда слышно каждый элемент и при этом ничего не режет ухо.',
    bullets: [
      'Сравни «Перекос» и «Баланс»: в первом бас заглушает аккорды и лид.',
      'Бочка и бас — самые громкие, но они не должны перекрывать мелодию.',
      'В студии двигай ползунки громкости у дорожек и слушай, что выходит вперёд.',
    ],
    flTip:
      'В FL Studio громкость и панорама каждой дорожки находятся в Mixer. Начни с баланса, потом добавляй эффекты.',
    takeaway: 'Громкость — это иерархия. Слушатель должен понимать, что главное.',
    visual: 'balance',
    demos: [
      {
        id: 'unbalanced',
        label: 'Перекос: бас громко',
        caption: 'Бас на максимуме, а аккорды и лид почти не слышны.',
        bpm: 116,
        bars: 2,
        pattern: fullGroove(116).pattern,
        mix: { bass: { volume: 1.05 }, chords: { volume: 0.1 }, lead: { volume: 0.08 }, pad: { volume: 0.12 } },
      },
      {
        id: 'balanced',
        label: 'Баланс: слышно всех',
        caption: 'Каждый инструмент на своём месте: низ плотный, верх читается.',
        bpm: 116,
        bars: 2,
        pattern: fullGroove(116).pattern,
        mix: { bass: { volume: 0.62 }, chords: { volume: 0.52 }, lead: { volume: 0.58 }, pad: { volume: 0.38 } },
      },
    ],
  },
  {
    id: 'eq',
    module: 'Микс',
    title: 'Эквалайзер',
    subtitle: 'Низ, середина и верх — кто где живёт',
    minutes: 3,
    intro:
      'Эквалайзер (EQ) — это регулятор частот. Низкие частоты (20–200 Гц) отвечают за бас и бочку, средние (200–5000 Гц) — за голос, аккорды и лид, высокие (5000+ Гц) — за хэт и воздух. EQ помогает развести инструменты, чтобы они не мешали друг другу.',
    bullets: [
      'Послушай «Глухо»: высокие частоты срезаны, звук как из-за стены.',
      'Затем «Ярко»: фильтры открыты, и трек дышит.',
      'Простое правило: бас — вниз, хэт — вверх, аккорды и лид — в середине.',
    ],
    flTip:
      'В FL Studio эквалайзер обычно стоит на канале Mixer (плагин Fruity Parametric EQ 2). Для старта достаточно убрать лишний низ у хэта и лида.',
    takeaway: 'EQ не делает звук «лучше» — он освобождает место для других.',
    visual: 'eq',
    demos: [
      {
        id: 'dull',
        label: 'Глухо · фильтр закрыт',
        caption: 'Все фильтры низко срезаны: звук тёмный, высокие почти не слышны.',
        bpm: 116,
        bars: 2,
        pattern: fullGroove(116).pattern,
        kit: { bassCutoff: 170, chordCutoff: 560, leadCutoff: 620, padCutoff: 420, hatDecay: 0.035 },
      },
      {
        id: 'bright',
        label: 'Ярко · фильтр открыт',
        caption: 'Те же ноты, но фильтры открыты — появляются детали и воздух.',
        bpm: 116,
        bars: 2,
        pattern: fullGroove(116).pattern,
        kit: { bassCutoff: 980, chordCutoff: 3300, leadCutoff: 3900, padCutoff: 1700, hatDecay: 0.075 },
      },
    ],
  },
  {
    id: 'pan',
    module: 'Микс',
    title: 'Панорама',
    subtitle: 'Лево, право и центр — объём без лишних плагинов',
    minutes: 3,
    intro:
      'Панорама решает, из какой стороны звучит инструмент: слева, справа или по центру. Бочка, бас и снейр обычно остаются в центре, а хэт, аккорды, лид и пэд можно развести по сторонам. Так трек становится шире, и инструменты меньше мешают друг другу.',
    bullets: [
      'Лучше слушать в наушниках: в колонках стереоэффект слабее.',
      'Сравни «Всё в центре» и «Стерео»: во втором примере звук стал объёмным.',
      'Не разводи всё в крайности: лёгкое смещение звучит естественнее.',
    ],
    flTip:
      'Панорама каждой дорожки — крутилка Pan в Mixer. В FL Studio есть и плагины вроде Fruity Stereo Enhancer, но начни с простой панорамы.',
    takeaway: 'Панорама создаёт сцену: низ — в центре, детали — по бокам.',
    visual: 'pan',
    demos: [
      {
        id: 'mono',
        label: 'Всё в центре',
        caption: 'Все инструменты в одной точке — звук плоский.',
        bpm: 116,
        bars: 2,
        pattern: fullGroove(116).pattern,
        mix: { kick: { pan: 0 }, snare: { pan: 0 }, hat: { pan: 0 }, bass: { pan: 0 }, chords: { pan: 0 }, lead: { pan: 0 }, pad: { pan: 0 } },
      },
      {
        id: 'stereo',
        label: 'Стерео',
        caption: 'Хэт справа, аккорды и пэд слева, лид чуть правее центра. Надень наушники.',
        bpm: 116,
        bars: 2,
        pattern: fullGroove(116).pattern,
        mix: {
          kick: { pan: 0 },
          snare: { pan: 0 },
          hat: { pan: 0.65 },
          bass: { pan: 0 },
          chords: { pan: -0.55 },
          lead: { pan: 0.35 },
          pad: { pan: -0.35 },
        },
      },
    ],
  },
  {
    id: 'first-track',
    module: 'Практика',
    title: 'Собери свой первый трек',
    subtitle: 'Повторяем весь путь: от пульса до секций',
    minutes: 4,
    intro:
      'Ты уже знаешь все детали. Осталось собрать их вместе: выбери темп, поставь бочку и снейр, добавь хэт, бас, аккорды и мелодию. Затем собери из паттерна секции: интро, куплет, припев или дроп и аутро.',
    bullets: [
      'Послушай референс — это полный грув в духе хауса на 122 BPM.',
      'Открой студию, включи плеер и меняй дорожки по одной. Слушай, что делает каждый слой.',
      'Когда паттерн понравится, переходи в «Генератор»: попроси трек текстом и посмотри, как правила собирают секции.',
    ],
    flTip:
      'В FL Studio путь такой: звуки в Channel Rack → паттерн в Piano Roll → раскладка на Playlist → баланс в Mixer. В «Сетке» всё это собрано на одном экране.',
    takeaway: 'Начни с простого лупа, аранжируй его в секции — и трек готов.',
    visual: 'grid',
    studioCta: true,
    demos: [
      {
        id: 'reference',
        label: 'Референс · хаус 122 BPM',
        caption: 'Полный грув: бочка, снейр, хэт, бас, аккорды, лид и пэд.',
        bpm: DEFAULT_STUDIO_BPM + 2,
        bars: 4,
        pattern: buildStudioPattern({ ...DEFAULT_STUDIO_SETTINGS, chordRoot: 60, chordType: 'min7' }),
        kit: { ...DEFAULT_KIT, leadWave: 'sawtooth', leadCutoff: 3200, chordCutoff: 2600 },
      },
    ],
  },
];

export const LESSON_MODULES: LessonModule[] = [
  'Ритм',
  'Барабаны',
  'Гармония',
  'Структура',
  'Микс',
  'Звук',
  'Синтез',
  'Сведение',
  'Аранжировка',
  'Жанры',
  'Практика',
  'Запись',
  'Гитара',
  'Пение',
];

export interface LessonLevelInfo {
  id: LessonLevel;
  label: string;
  hint: string;
}

export const LESSON_LEVELS: LessonLevelInfo[] = [
  { id: 'base', label: 'База', hint: 'Первые шаги: ритм, доли, инструменты и простой микс' },
  { id: 'mid', label: 'Средний', hint: 'Гармония, грув, звук и работа с секвенсором' },
  { id: 'advanced', label: 'Продвинутый', hint: 'Сведение, синтез, аранжировка и разбор жанров' },
  { id: 'recording', label: 'Запись и гитара', hint: 'Вокал под луп, выравнивание записи, гитара на бит и баланс голоса с музыкой' },
  { id: 'vocal', label: 'Пение', hint: 'Дыхание, диафрагма, распевки, попадание в ноту, диапазон, дикция, фразировка и микрофон — с практикой через микрофон' },
];

export const ALL_LESSONS: Lesson[] = [
  ...BASE_LESSONS.map((item) => ({ ...item, level: 'base' as const })),
  ...MID_LESSONS,
  ...ADVANCED_LESSONS,
  ...REC_LESSONS,
  ...VOCAL_LESSONS,
];

export const LESSONS: Lesson[] = ALL_LESSONS;

/** Готовит снимок для движка из демо урока. */
export function demoSnapshot(demo: LessonDemo): PlaybackSnapshot {
  return {
    pattern: demo.pattern,
    bpm: demo.bpm,
    swing: demo.swing ?? 0,
    kit: { ...DEFAULT_KIT, ...(demo.kit ?? {}) },
    mix: demo.mix ? buildMix(demo.mix) : DEFAULT_MIX,
  };
}
