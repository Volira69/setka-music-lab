import type { Pattern, StudioSnapshot, TrackId } from '../types';
import { activeSteps, countActive, exactly } from './theory';

export type TaskLevel = 'лёгкое' | 'среднее' | 'сложное';

export interface PracticeTask {
  id: string;
  title: string;
  description: string;
  criterion: string;
  hint: string;
  level: TaskLevel;
  check: (snapshot: StudioSnapshot) => boolean;
}

function patternsEqual(a: Pattern | undefined, b: Pattern | undefined): boolean {
  if (!a || !b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

function allMuted(snapshot: StudioSnapshot, ids: TrackId[]): boolean {
  return ids.every((id) => snapshot.mix?.[id]?.mute === true);
}

/** Мини-задания проверяют то, что собрано в секвенсоре. */
export const PRACTICE_TASKS: PracticeTask[] = [
  {
    id: 'first-beats',
    title: 'Первые доли',
    description: 'Собери бит на 120 BPM с бочкой на 1 и 3. Лишние удары бочки убери.',
    criterion: 'BPM = 120 · кик только на шагах 1 и 9',
    hint: 'Поставь 120 BPM и оставь у кика только шаги 1 и 9. Шаги 5 и 13 выключи.',
    level: 'лёгкое',
    check: ({ bpm, pattern }) => Math.round(bpm) === 120 && exactly(pattern, 'kick', [0, 8]),
  },
  {
    id: 'snare-backbeat',
    title: 'Снейр на 2 и 4',
    description: 'Хлопок должен отвечать бочке на 2-й и 4-й долях. Хэт пока не нужен.',
    criterion: 'снейр только на шагах 5 и 13 · хэт выключен',
    hint: 'Включи снейр на шагах 5 и 13, остальные шаги снейра выключи. Хэт выключи полностью.',
    level: 'лёгкое',
    check: ({ pattern }) => exactly(pattern, 'snare', [4, 12]) && countActive(pattern, 'hat') === 0,
  },
  {
    id: 'house-pulse',
    title: 'Разгон до 128',
    description: 'Собери хаус-пульс: бочка на каждой доле, хэт между долями и темп 128 BPM.',
    criterion: 'BPM = 128 · кик на 1, 5, 9, 13 · хэт на 3, 7, 11, 15',
    hint: 'Поставь 128 BPM. У кика включи шаги 1, 5, 9, 13. У хэта — шаги 3, 7, 11, 15.',
    level: 'лёгкое',
    check: ({ bpm, pattern }) =>
      Math.round(bpm) === 128 && exactly(pattern, 'kick', [0, 4, 8, 12]) && exactly(pattern, 'hat', [2, 6, 10, 14]),
  },
  {
    id: 'bass-drive',
    title: 'Бас-драйв',
    description: 'Бас должен звучать не реже шести раз за такт и начинаться с первой доли.',
    criterion: 'бас включён на шаге 1 · активных шагов баса ≥ 6',
    hint: 'Выбери у баса паттерн «Восьмые» или «Октавы» — или включи шаги вручную.',
    level: 'среднее',
    check: ({ pattern }) => pattern.bass[0]?.on === true && activeSteps(pattern.bass).length >= 6,
  },
  {
    id: 'harmony-melody',
    title: 'Гармония и мелодия',
    description: 'Добавь аккорд с первой доли, оставь пэд и сделай лид плотнее: минимум 8 нот за такт.',
    criterion: 'аккорды на шаге 1 · пэд на шаге 1 · активных шагов лида ≥ 8',
    hint: 'У аккордов выбери паттерн «Доли», у лида — «Восхождение» или «Арпеджио». Пэд уже включён на шаге 1.',
    level: 'среднее',
    check: ({ pattern }) =>
      pattern.chords[0]?.on === true && pattern.pad[0]?.on === true && activeSteps(pattern.lead).length >= 8,
  },
  {
    id: 'full-groove',
    title: 'Финал: всё вместе',
    description: 'Собери полноценный грув: звучат все семь дорожек, бас — «Синкопа» или «Октавы», темп 118–128 BPM.',
    criterion: 'все 7 дорожек активны · бас: «Синкопа» или «Октавы» · BPM 118–128',
    hint: 'Включи все дорожки. У баса выбери «Синкопа» или «Октавы». Темп держи в диапазоне 118–128 BPM.',
    level: 'сложное',
    check: ({ bpm, pattern, settings }) => {
      const allTracks = (['kick', 'snare', 'hat', 'bass', 'chords', 'lead', 'pad'] as const).every(
        (id) => countActive(pattern, id) > 0,
      );
      return (
        allTracks &&
        ['syncopation', 'octaves'].includes(settings.bassPattern) &&
        Math.round(bpm) >= 118 &&
        Math.round(bpm) <= 128
      );
    },
  },
  {
    id: 'mute-bass',
    title: 'Приглуши бас',
    description: 'Нажми «Mute» на дорожке баса. Паттерн не должен пропасть: клетки баса остаются на месте.',
    criterion: 'бас приглушён · активных шагов баса ≥ 1 · кик звучит',
    hint: 'Найди дорожку «Бас» и нажми кнопку «Mute» справа от названия. Клетки баса при этом не стираются.',
    level: 'лёгкое',
    check: ({ pattern, mix }) =>
      mix?.bass?.mute === true && countActive(pattern, 'bass') > 0 && countActive(pattern, 'kick') > 0,
  },
  {
    id: 'mute-hat',
    title: 'Тихий хэт',
    description: 'Приглуши хэт кнопкой «Mute». Его рисунок должен сохраниться, чтобы потом включить обратно.',
    criterion: 'хэт приглушён · активных шагов хэта ≥ 1',
    hint: 'На дорожке «Клош / хэт» нажми «Mute». Клетки останутся на месте, но звук исчезнет.',
    level: 'лёгкое',
    check: ({ pattern, mix }) => mix?.hat?.mute === true && countActive(pattern, 'hat') > 0,
  },
  {
    id: 'drums-only',
    title: 'Только ударные',
    description: 'Приглуши все мелодические дорожки: бас, аккорды, лид, пэд и гитару. Оставь звучать кик, снейр и хэт.',
    criterion: 'бас, аккорды, лид, пэд и гитара приглушены · кик, снейр и хэт звучат',
    hint: 'Нажми «Mute» на дорожках «Бас», «Аккорды», «Лид», «Пэд» и «Гитара». Ударные не трогай.',
    level: 'среднее',
    check: ({ pattern, bpm, settings, mix }) =>
      allMuted({ pattern, bpm, settings, mix }, ['bass', 'chords', 'lead', 'pad', 'guitar']) &&
      (['kick', 'snare', 'hat'] as TrackId[]).every(
        (id) => mix?.[id]?.mute !== true && countActive(pattern, id) > 0,
      ),
  },
  {
    id: 'muted-intro',
    title: 'Лёгкое интро',
    description: 'Оставь только аккорды, лид и пэд без ударных, баса и гитары. Приглуши кик, снейр, хэт, бас и гитару.',
    criterion: 'кик, снейр, хэт, бас и гитара приглушены · аккорды и лид звучат',
    hint: 'Нажми «Mute» на кике, снейре, хэте, басе и гитаре. Аккорды, лид и пэд оставь включёнными.',
    level: 'среднее',
    check: ({ pattern, bpm, settings, mix }) => {
      const snap: StudioSnapshot = { pattern, bpm, settings, mix };
      return (
        allMuted(snap, ['kick', 'snare', 'hat', 'bass', 'guitar']) &&
        mix?.chords?.mute !== true &&
        mix?.lead?.mute !== true &&
        countActive(pattern, 'chords') > 0 &&
        countActive(pattern, 'lead') > 0
      );
    },
  },
  {
    id: 'tempo-fast',
    title: 'Скоростной пульс',
    description: 'Разгони трек до 140–160 BPM: бочка на каждой доле, хэт не реже четырёх ударов за такт.',
    criterion: 'BPM 140–160 · кик на 1, 5, 9, 13 · активных шагов хэта ≥ 4',
    hint: 'Подними BPM до 140–160. У кика включи шаги 1, 5, 9, 13, у хэта — минимум четыре любых шага.',
    level: 'среднее',
    check: ({ bpm, pattern }) =>
      Math.round(bpm) >= 140 && Math.round(bpm) <= 160 && exactly(pattern, 'kick', [0, 4, 8, 12]) && countActive(pattern, 'hat') >= 4,
  },
  {
    id: 'major-chords',
    title: 'Мажорное настроение',
    description: 'Переведи аккорды в мажор (или мажор-7), включи их на первой доле и держи темп 120–128 BPM.',
    criterion: 'тип аккорда: мажор или мажор-7 · аккорд на шаге 1 · BPM 120–128',
    hint: 'В дорожке «Аккорды» смени тип на «Мажор» или «Мажор 7». Включи шаг 1 у аккордов и поставь 120–128 BPM.',
    level: 'среднее',
    check: ({ bpm, pattern, settings }) =>
      (settings.chordType === 'maj' || settings.chordType === 'maj7') &&
      pattern.chords[0]?.on === true &&
      Math.round(bpm) >= 120 &&
      Math.round(bpm) <= 128,
  },
  {
    id: 'kick-hard',
    title: 'Смена бочки',
    description: 'Выбери у бочки пресет «Хард-техно» и поставь удары на все четыре доли.',
    criterion: 'пресет кика «Хард-техно» · кик на шагах 1, 5, 9, 13',
    hint: 'В дорожке «Кик» открой список пресетов и выбери «Хард-техно». Включи шаги 1, 5, 9, 13.',
    level: 'лёгкое',
    check: ({ pattern, kitPresets }) => kitPresets?.kick === 'hard' && exactly(pattern, 'kick', [0, 4, 8, 12]),
  },
  {
    id: 'clap-snare',
    title: 'Хлопок вместо снейра',
    description: 'Поставь пресет снейра «Клэп» и включи его только на 2-й и 4-й долях.',
    criterion: 'пресет снейра «Клэп» · снейр на шагах 5 и 13',
    hint: 'В дорожке «Снейр» выбери пресет «Клэп». Оставь включёнными только шаги 5 и 13.',
    level: 'лёгкое',
    check: ({ pattern, kitPresets }) => kitPresets?.snare === 'clap' && exactly(pattern, 'snare', [4, 12]),
  },
  {
    id: 'bell-lead',
    title: 'Колокольчики',
    description: 'Смени тембр лида на «Колокольчик» и сделай так, чтобы звучало минимум четыре ноты.',
    criterion: 'пресет лида «Колокольчик» · активных шагов лида ≥ 4',
    hint: 'В дорожке «Лид» выбери пресет «Колокольчик» и паттерн «Фраза» или «Арпеджио».',
    level: 'среднее',
    check: ({ pattern, kitPresets }) => kitPresets?.lead === 'bell' && countActive(pattern, 'lead') >= 4,
  },
  {
    id: 'sub-bass',
    title: 'Саб-бас',
    description: 'Выбери у баса пресет «Саб» и включи не меньше шести нот за такт.',
    criterion: 'пресет баса «Саб» · активных шагов баса ≥ 6',
    hint: 'В дорожке «Бас» выбери пресет «Саб» и паттерн «Восьмые» или «Октавы».',
    level: 'среднее',
    check: ({ pattern, kitPresets }) => kitPresets?.bass === 'sub' && countActive(pattern, 'bass') >= 6,
  },
  {
    id: 'two-bars',
    title: 'Два такта',
    description: 'Переключи длину лупа на 2 такта и измени второй такт: хотя бы одна клетка должна отличаться от первого. Кик должен быть в обоих тактах.',
    criterion: 'длина лупа = 2 такта · такты отличаются · кик есть в обоих',
    hint: 'В блоке «Луп» нажми «2 такта», перейди на вкладку «Бар B» и поменяй пару клеток. Кик оставь включённым в обоих тактах.',
    level: 'сложное',
    check: ({ pattern, patterns, bars }) => {
      const list = patterns && patterns.length > 0 ? patterns : [pattern];
      return (
        (bars ?? 1) >= 2 &&
        list.length >= 2 &&
        countActive(list[0], 'kick') > 0 &&
        countActive(list[1], 'kick') > 0 &&
        !patternsEqual(list[0], list[1])
      );
    },
  },
  {
    id: 'generator-import',
    title: 'Из генератора в студию',
    description: 'Открой «Генератор», создай трек по своему запросу и нажми «В студии». Паттерн трека попадёт в секвенсор.',
    criterion: 'в студии загружен бар из генератора',
    hint: 'Вкладка «Генератор» → напиши запрос → «Создать трек» → кнопка «В студии».',
    level: 'лёгкое',
    check: ({ fromGenerator }) => fromGenerator === true,
  },
  {
    id: 'save-project',
    title: 'Сохрани проект',
    description: 'Собери что-нибудь своё и нажми «Сохранить проект» в студии. Проект останется в этом браузере.',
    criterion: 'в студии сохранён хотя бы один проект',
    hint: 'В студии введи название проекта и нажми «Сохранить». Список проектов появится рядом.',
    level: 'лёгкое',
    check: ({ projectCount }) => (projectCount ?? 0) >= 1,
  },
];

export const TASK_LEVELS: TaskLevel[] = ['лёгкое', 'среднее', 'сложное'];
