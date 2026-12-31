import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Download,
  Gauge,
  Heart,
  Layers,
  Music2,
  Play,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Wrench,
} from 'lucide-react';
import { engine } from '../audio/engine';
import { downloadBlob, safeFileName } from '../audio/wav';
import { useEngineState, usePlayhead } from '../audio/hooks';
import type { GeneratedSong, MoodId } from '../types';
import {
  DEMO_PROMPT,
  formatDuration,
  generateSong,
  mainSectionIndex,
  songDuration,
  type ParsedPrompt,
} from '../music/generator';
import { TRACK_META, clamp } from '../music/theory';
import { readStorage, writeStorage } from '../lib/storage';
import { MiniPattern } from '../components/MiniPattern';

interface GeneratorProps {
  onLoadInStudio: (song: GeneratedSong, sectionIndex: number, barIndex: number, switchTab: boolean) => void;
}

interface SavedTrack {
  id: string;
  title: string;
  prompt: string;
  bpm: number;
  moodLabel: string;
  genreLabel: string;
  sectionCount: number;
  savedAt: number;
  song: GeneratedSong;
}

const EXAMPLES = [
  'весёлый летний хаус 120 bpm',
  'мрак, тень, тьма',
  'мрачный техно для ночной езды',
  'спокойный lo-fi для учёбы',
  'энергичный драм-н-бейс для бега',
  'грустный синтвейв 100 bpm с пианино',
  'эпичный транс 138 bpm с сиреной',
  'злой рок с гитарой 140 bpm',
  'таинственный дабстеп с мощным басом',
  'нежный эмбиент с колокольчиками',
  'быстрый фонк 150 bpm',
  '8-бит мелодия в стиле старой приставки',
];

const SAVED_KEY = 'setka.savedTracks.v1';
const MAX_SAVED = 5;

const MOOD_ICON_COLOR: Record<MoodId, string> = {
  happy: '#E5E36B',
  sad: '#8FA3FF',
  dark: '#A78BFA',
  calm: '#5FE3B3',
  energetic: '#FF7A59',
  epic: '#6FE7F2',
};

function savedIdOf(song: GeneratedSong): string {
  return `${song.seed}-${song.createdAt}`;
}

function barsWord(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (last === 1 && lastTwo !== 11) return 'такт';
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'такта';
  return 'тактов';
}

function loadSaved(): SavedTrack[] {
  const raw = readStorage<unknown>(SAVED_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is SavedTrack => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Partial<SavedTrack>;
    return typeof candidate.id === 'string' && typeof candidate.title === 'string' && Boolean(candidate.song);
  });
}

/** Разбор запроса для панели «Что я понял». */
function parseDetails(song: GeneratedSong): ParsedPrompt {
  return {
    mood: song.mood,
    genre: song.genre,
    bpm: song.bpm,
    bpmSource: song.bpmSource,
    bpmInPrompt: song.bpmInPrompt,
    moodWord: song.moodWord,
    genreWord: song.genreWord,
    instruments: song.instruments ?? [],
    instrumentLabels: song.instrumentLabels ?? [],
    genreInferred: Boolean(song.genreInferred),
    moodInferred: Boolean(song.moodInferred),
    prompt: song.prompt,
  };
}

export function Generator({ onLoadInStudio }: GeneratorProps) {
  const [prompt, setPrompt] = useState(DEMO_PROMPT);
  const [song, setSong] = useState<GeneratedSong>(() => generateSong(DEMO_PROMPT, 7));
  const [selectedSection, setSelectedSection] = useState(() => mainSectionIndex(generateSong(DEMO_PROMPT, 7)));
  const [selectedBar, setSelectedBar] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedTrack[]>(loadSaved);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const engineState = useEngineState();
  const isPlaying = engineState.playing && engineState.mode === 'song' && engineState.sourceId === 'generator';
  const playhead = usePlayhead(isPlaying);

  const safeSelectedSection = Math.min(selectedSection, song.sections.length - 1);
  const section = song.sections[safeSelectedSection];
  const safeBar = Math.min(selectedBar, section.patterns.length - 1);
  const pattern = section.patterns[safeBar];

  const totalSteps = useMemo(() => song.sections.reduce((sum, item) => sum + item.bars * 16, 0), [song]);
  const sectionStarts = useMemo(() => {
    const starts: number[] = [];
    let cursor = 0;
    for (const item of song.sections) {
      starts.push(cursor);
      cursor += item.bars * 16;
    }
    return starts;
  }, [song]);

  const duration = songDuration(song);
  const songSavedId = savedIdOf(song);
  const isSaved = saved.some((item) => item.id === songSavedId);
  const parsed = parseDetails(song);
  const playingSectionIndex = isPlaying && playhead.sectionIndex >= 0 ? playhead.sectionIndex : -1;

  const stepFloat = isPlaying ? playhead.progress * totalSteps : 0;
  const activeSectionProgress =
    playingSectionIndex >= 0
      ? clamp(
          (stepFloat - sectionStarts[playingSectionIndex]) / (song.sections[playingSectionIndex].bars * 16),
          0,
          1,
        )
      : 0;

  const applyNewSong = (next: GeneratedSong, options: { play: boolean; load: boolean }) => {
    setSong(next);
    setPrompt(next.prompt);
    setError(null);
    setSaveNote(null);
    setExportNote(null);
    const main = mainSectionIndex(next);
    setSelectedSection(main);
    setSelectedBar(0);
    if (options.load) onLoadInStudio(next, main, 0, false);
    if (options.play) void engine.playSong(next, 'generator');
  };

  const handleGenerate = (rawPrompt: string = prompt) => {
    const clean = rawPrompt.trim();
    if (!clean) {
      setError('Напиши хотя бы одно слово: настроение, жанр или темп. Например: «мрачный техно 132 bpm».');
      inputRef.current?.focus();
      return;
    }
    applyNewSong(generateSong(clean, Math.floor(Math.random() * 1_000_000_000)), { play: true, load: true });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleGenerate();
  };

  const handleExample = (example: string) => {
    setPrompt(example);
    handleGenerate(example);
  };

  const handleRebuild = () => {
    if (!prompt.trim()) return;
    applyNewSong(generateSong(prompt, Math.floor(Math.random() * 1_000_000_000)), { play: true, load: true });
  };

  const handlePlay = () => {
    if (isPlaying) {
      engine.stop();
      return;
    }
    void engine.playSong(song, 'generator');
  };

  const selectSection = (index: number) => {
    setSelectedSection(index);
    setSelectedBar(0);
    onLoadInStudio(song, index, 0, false);
  };

  const selectBar = (index: number) => {
    setSelectedBar(index);
    onLoadInStudio(song, safeSelectedSection, index, false);
  };

  const openInStudio = () => {
    onLoadInStudio(song, safeSelectedSection, safeBar, true);
  };

  const handleSave = () => {
    if (isSaved) return;
    const entry: SavedTrack = {
      id: songSavedId,
      title: song.title,
      prompt: song.prompt,
      bpm: song.bpm,
      moodLabel: song.moodLabel,
      genreLabel: song.genreLabel,
      sectionCount: song.sections.length,
      savedAt: Date.now(),
      song,
    };
    const nextSaved = [entry, ...saved].slice(0, MAX_SAVED);
    setSaved(nextSaved);
    writeStorage(SAVED_KEY, nextSaved);
    setSaveNote(
      saved.length >= MAX_SAVED
        ? 'Трек сохранён. Самый старый трек удалён: в браузере хранится до 5 треков.'
        : 'Трек сохранён в этом браузере. Его можно открыть из списка справа.',
    );
  };

  const handleDownload = async () => {
    if (exporting) return;
    setExporting(true);
    setExportNote(null);
    try {
      const blob = await engine.renderSongWav(song);
      const fileName = `setka-${safeFileName(song.title)}.wav`;
      downloadBlob(blob, fileName);
      setExportNote(`WAV готов: ${fileName}. Файл сохранён в «Загрузки» — его можно слушать без браузера.`);
    } catch {
      setExportNote('Не получилось собрать WAV. Попробуй ещё раз или обнови страницу.');
    } finally {
      setExporting(false);
    }
  };

  const handleLoadSaved = (entry: SavedTrack) => {
    const next = entry.song;
    setSong(next);
    setPrompt(next.prompt);
    setError(null);
    setSaveNote(null);
    setExportNote(null);
    const main = mainSectionIndex(next);
    setSelectedSection(main);
    setSelectedBar(0);
    onLoadInStudio(next, main, 0, false);
    void engine.playSong(next, 'generator');
  };

  const handleDeleteSaved = (id: string) => {
    const next = saved.filter((item) => item.id !== id);
    setSaved(next);
    writeStorage(SAVED_KEY, next);
  };

  return (
    <div className="page generator-page">
      <header className="page-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <Sparkles size={14} /> Генератор по текстовому запросу
          </span>
          <h1>
            Опиши настроение <span className="text-muted">— получи трек</span>
          </h1>
          <p className="page-lead">
            Напиши жанр, настроение и темп обычными словами. Генератор разберёт запрос, соберёт трек из секций и сразу
            загрузит его главный паттерн в секвенсор, чтобы ты мог его доработать.
          </p>
        </div>
      </header>

      <section className="composer card" aria-label="Запрос для генератора">
        <form className="prompt-form" onSubmit={handleSubmit}>
          <div className="prompt-field">
            <Sparkles size={20} className="prompt-icon" />
            <input
              ref={inputRef}
              type="text"
              value={prompt}
              onChange={(event) => {
                setPrompt(event.target.value);
                if (error) setError(null);
              }}
              placeholder="Например: мрачный техно для ночной езды"
              aria-label="Опиши трек словами"
              autoComplete="off"
              spellCheck={false}
              data-testid="prompt-input"
            />
            {prompt && (
              <button
                type="button"
                className="prompt-clear"
                onClick={() => {
                  setPrompt('');
                  inputRef.current?.focus();
                }}
                aria-label="Очистить поле"
              >
                ×
              </button>
            )}
          </div>
          <button type="submit" className="btn btn-primary btn-lg generate-btn" data-testid="generate-button">
            <Sparkles size={18} /> Создать трек
          </button>
        </form>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="example-row">
          <span className="example-label">Попробуй:</span>
          {EXAMPLES.map((example, index) => (
            <button
              key={example}
              type="button"
              className="example-chip"
              onClick={() => handleExample(example)}
              data-testid={`example-chip-${index}`}
            >
              {example}
            </button>
          ))}
        </div>
        <p className="composer-note">
          Генератор работает по правилам, без внешних API и ключей: жанр задаёт грув и структуру, настроение — лад и тембр,
          темп — скорость.
        </p>
      </section>

      <div className="generator-layout">
        <div className="generator-main">
          <section className="song-card card" aria-label="Готовый трек">
            <div className="song-head">
              <div className="song-title-block">
                <span className="eyebrow eyebrow-muted">Трек готов</span>
                <h2 data-testid="song-title">{song.title}</h2>
                <p className="song-prompt">«{song.prompt}»</p>
                <div className="song-tags">
                  <span className="pill pill-accent">{song.genreLabel}</span>
                  <span className="pill">{song.moodLabel}</span>
                  <span className="pill" data-testid="song-bpm">
                    {song.bpm} BPM
                  </span>
                  <span className="pill">{song.keyLabel}</span>
                  <span className="pill">{formatDuration(duration)}</span>
                  <span className="pill">{song.sections.length} секций</span>
                </div>
              </div>
              <div className="song-actions">
                <button
                  className={`btn btn-primary btn-lg ${isPlaying ? 'is-playing' : ''}`}
                  onClick={handlePlay}
                  data-testid="generator-play"
                >
                  {isPlaying ? <Square size={17} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
                  {isPlaying ? 'Стоп' : 'Слушать'}
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={handleSave}
                  disabled={isSaved}
                  data-testid="generator-save"
                >
                  {isSaved ? <Check size={16} /> : <Bookmark size={16} />}
                  {isSaved ? 'Сохранено' : 'Сохранить'}
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => void handleDownload()}
                  disabled={exporting}
                  data-testid="generator-download"
                >
                  <Download size={16} /> {exporting ? 'Готовлю WAV…' : 'Скачать WAV'}
                </button>
                <button className="btn btn-ghost" onClick={handleRebuild} data-testid="generator-rebuild">
                  <Shuffle size={16} /> Другой вариант
                </button>
                <button className="btn btn-outline-accent" onClick={openInStudio} data-testid="generator-to-studio">
                  <SlidersHorizontal size={16} /> В студии
                </button>
              </div>
            </div>
            {exportNote && (
              <p className="save-note" role="status" data-testid="generator-export-note">
                <Check size={15} /> {exportNote}
              </p>
            )}
            {saveNote && (
              <p className="save-note" role="status">
                <Check size={15} /> {saveNote}
              </p>
            )}

            <div className="timeline-head">
              <div>
                <span className="eyebrow eyebrow-muted">Структура трека</span>
                <p className="timeline-hint">
                  {isPlaying
                    ? 'Трек играет: следи за секциями. Нажми на любую, чтобы посмотреть её паттерн в секвенсоре.'
                    : 'Нажми на секцию, чтобы загрузить её паттерн в секвенсор. Зелёная линия показывает прогресс.'}
                </p>
              </div>
            </div>
            <div className="section-strip" role="list">
              {song.sections.map((item, index) => {
                const playingThis = playingSectionIndex === index;
                const selectedThis = index === safeSelectedSection;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="listitem"
                    className={`section-card ${selectedThis ? 'is-selected' : ''} ${playingThis ? 'is-playing' : ''}`}
                    onClick={() => selectSection(index)}
                    aria-pressed={selectedThis}
                    data-testid={`section-${index}`}
                  >
                    <span className="section-top">
                      <span className="section-num">{String(index + 1).padStart(2, '0')}</span>
                      {playingThis && (
                        <span className="section-live">
                          <i /> звучит
                        </span>
                      )}
                    </span>
                    <strong>{item.name}</strong>
                    <small>
                      {item.bars} {barsWord(item.bars)} · {formatDuration((item.bars * 4 * 60) / song.bpm)}
                    </small>
                    <span className="energy-bar">
                      <i style={{ width: `${Math.round(item.energy * 100)}%` }} />
                    </span>
                    {playingThis && <span className="section-progress" style={{ width: `${Math.round(activeSectionProgress * 100)}%` }} />}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="pattern-panel card" aria-label="Паттерн выбранной секции">
            <div className="panel-head">
              <div>
                <span className="eyebrow eyebrow-muted">Паттерн в секвенсоре</span>
                <h3>
                  {section.name} · бар {safeBar + 1}
                </h3>
              </div>
              <button className="btn btn-primary btn-sm" onClick={openInStudio} data-testid="pattern-open-studio">
                Открыть в студии <ArrowUpRight size={15} />
              </button>
            </div>
            {section.patterns.length > 1 && (
              <div className="bar-switch" role="group" aria-label="Выбор бара">
                {section.patterns.map((_, index) => (
                  <button
                    key={index}
                    type="button"
                    className={`bar-chip ${index === safeBar ? 'is-active' : ''}`}
                    onClick={() => selectBar(index)}
                    aria-pressed={index === safeBar}
                    data-testid={`bar-${index}`}
                  >
                    Бар {index + 1}
                  </button>
                ))}
              </div>
            )}
            <div className="pattern-preview-wrap">
              <MiniPattern pattern={pattern} step={playingSectionIndex === safeSelectedSection ? playhead.step : -1} />
            </div>
            <p className="panel-hint">{section.description}</p>
            <p className="panel-loaded">
              <SlidersHorizontal size={14} /> Этот бар уже можно править в студии: меняй клетки, темп, громкость и панораму.
            </p>
            <div className="pattern-legend">
              {(['kick', 'snare', 'hat', 'bass', 'chords', 'lead', 'pad', 'guitar'] as const).map((id) => (
                <span key={id}>
                  <i style={{ backgroundColor: TRACK_META[id].color }} /> {TRACK_META[id].name}
                </span>
              ))}
            </div>
          </section>
        </div>

        <aside className="generator-side">
          <section className="parse-card card" aria-label="Разбор запроса">
            <div className="panel-head panel-head-tight">
              <div>
                <span className="eyebrow eyebrow-muted">Разбор запроса</span>
                <h3>Что я понял</h3>
              </div>
              <Layers size={18} className="panel-head-icon" />
            </div>
            <div className="parse-rows">
              <div className="parse-row">
                <span className="parse-icon" style={{ color: MOOD_ICON_COLOR[parsed.mood], backgroundColor: `${MOOD_ICON_COLOR[parsed.mood]}1c` }}>
                  <Heart size={16} />
                </span>
                <div>
                  <small>Настроение</small>
                  <strong>{song.moodLabel}</strong>
                  <em>{song.moodWord ? `из слова «${song.moodWord}»` : 'по умолчанию для жанра'}</em>
                </div>
              </div>
              <div className="parse-row">
                <span className="parse-icon parse-icon-cyan">
                  <Music2 size={16} />
                </span>
                <div>
                  <small>Жанр</small>
                  <strong>{song.genreLabel}</strong>
                  <em>{song.genreWord ? `из слова «${song.genreWord}»` : 'не назван — подобран по смыслу'}</em>
                </div>
              </div>
              <div className="parse-row">
                <span className="parse-icon parse-icon-lime">
                  <Gauge size={16} />
                </span>
                <div>
                  <small>Темп</small>
                  <strong>{song.bpm} BPM</strong>
                  <em>
                    {song.bpmSource === 'prompt'
                      ? 'указан в запросе'
                      : song.bpmSource === 'tempo'
                        ? 'по слову о скорости'
                        : 'выбран по жанру и настроению'}
                  </em>
                </div>
              </div>
              <div className="parse-row parse-row-wide">
                <span className="parse-icon parse-icon-pink">
                  <Wrench size={16} />
                </span>
                <div>
                  <small>Инструменты и детали</small>
                  {parsed.instrumentLabels.length > 0 ? (
                    <div className="parse-chips" data-testid="parse-instruments">
                      {parsed.instrumentLabels.map((label) => (
                        <span className="parse-chip" key={label}>
                          {label}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <strong className="parse-none">не указаны</strong>
                  )}
                  <em>{parsed.instrumentLabels.length > 0 ? 'из текста запроса — меняют тембр и рисунок' : 'чистый жанр без добавок'}</em>
                </div>
              </div>
            </div>
            <div className="parse-result">
              <span>Лад и тональность</span>
              <strong>{song.keyLabel}</strong>
              <span>·</span>
              <span>{song.sections.length} секций</span>
              <span>·</span>
              <span>свинг {Math.round(song.swing * 100)}%</span>
            </div>
          </section>

          <section className="saved-card card" aria-label="Сохранённые треки">
            <div className="panel-head panel-head-tight">
              <div>
                <span className="eyebrow eyebrow-muted">Мои треки</span>
                <h3>Сохранённые</h3>
              </div>
              <span className="saved-count">
                {saved.length}/{MAX_SAVED}
              </span>
            </div>
            {saved.length === 0 ? (
              <p className="saved-empty">
                Пока пусто. Нажми «Сохранить» — трек останется в этом браузере, даже если закрыть вкладку.
              </p>
            ) : (
              <div className="saved-list">
                {saved.map((item) => (
                  <div className="saved-item" key={item.id}>
                    <div className="saved-info">
                      <strong>{item.title}</strong>
                      <small>«{item.prompt}»</small>
                      <div className="saved-meta">
                        {item.bpm} BPM · {item.moodLabel} · {item.sectionCount} секций
                      </div>
                    </div>
                    <div className="saved-actions">
                      <button
                        type="button"
                        className="icon-btn icon-btn-dark"
                        onClick={() => handleLoadSaved(item)}
                        title="Слушать"
                        aria-label={`Слушать трек ${item.title}`}
                      >
                        <Play size={14} fill="currentColor" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-dark"
                        onClick={() => onLoadInStudio(item.song, mainSectionIndex(item.song), 0, true)}
                        title="Открыть в студии"
                        aria-label={`Открыть трек ${item.title} в студии`}
                      >
                        <SlidersHorizontal size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-dark icon-btn-danger"
                        onClick={() => handleDeleteSaved(item.id)}
                        title="Удалить"
                        aria-label={`Удалить трек ${item.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="saved-note">Хранятся только в этом браузере. Новый трек вытесняет самый старый.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
