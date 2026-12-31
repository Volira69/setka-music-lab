import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Gamepad2, Play, RotateCcw, Square, Star, Trophy } from 'lucide-react';
import { engine } from '../audio/engine';
import { DEFAULT_KIT, midiToName } from '../music/theory';
import { SYNTH_KEYS, synthKeyForMidi } from '../music/keyboardSongs';
import { GAME_LEVEL_ORDER, GAME_SONGS, gameLevelInfo } from '../music/gameSongs';
import { VoiceTracks } from '../components/VoiceTracks';
import type { StudioAudioClip, StudioAudioClipRuntime } from '../types';

const GAME_BEST_KEY = 'setka.game.v1';
const HIT_WINDOW = 220;
const PERFECT_WINDOW = 75;
const GOOD_WINDOW = 150;
const LOOKAHEAD_MS = 2100;
const TAIL_MS = 700;
/** Линия удара в дорожке: bottom 46px при высоте 380px. */
const HIT_LINE_PCT = 88;

const GAME_KIT = {
  ...DEFAULT_KIT,
  leadWave: 'sawtooth' as OscillatorType,
  leadCutoff: 3600,
  leadRelease: 0.1,
};

interface GameBest {
  accuracy: number;
  precision: number;
  misses: number;
  bestStreak: number;
  stars: number;
  at: number;
}

type GameProgress = Record<string, GameBest>;

interface GameNoteRun {
  index: number;
  beat: number;
  midi: number;
  absMs: number;
  judged: 'hit' | 'miss' | null;
  quality: 'perfect' | 'good' | 'ok' | null;
}

interface GameRun {
  songId: string;
  notes: GameNoteRun[];
  startAt: number;
  endAt: number;
  beatMs: number;
  active: boolean;
  score: number;
  hits: number;
  wrong: number;
  missed: number;
  streak: number;
  bestStreak: number;
}

interface GameResult {
  accuracy: number;
  precision: number;
  misses: number;
  bestStreak: number;
  stars: number;
  hits: number;
  total: number;
  wrong: number;
  missedNotes: number;
  newRecord: boolean;
}

function loadProgress(): GameProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(GAME_BEST_KEY) || '{}') as GameProgress;
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveProgress(progress: GameProgress): void {
  try {
    localStorage.setItem(GAME_BEST_KEY, JSON.stringify(progress));
  } catch {
    /* хранилище недоступно */
  }
}

function starsFor(accuracy: number): number {
  if (accuracy >= 92) return 3;
  if (accuracy >= 78) return 2;
  if (accuracy >= 55) return 1;
  return 0;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable;
}

function Stars({ value }: { value: number }) {
  return (
    <span className="game-stars" aria-label={`Звёзд: ${value} из 3`} data-stars={value}>
      {[1, 2, 3].map((index) => (
        <Star key={index} size={15} fill={index <= value ? 'currentColor' : 'none'} className={index <= value ? 'is-on' : ''} />
      ))}
    </span>
  );
}

interface GameProps {
  active: boolean;
  /** Записи с микрофона и файлы: голос можно включить вместе с песней. */
  audioClips: StudioAudioClipRuntime[];
  onAddAudioClip: (clip: StudioAudioClipRuntime) => void;
  onUpdateAudioClip: (id: string, patch: Partial<StudioAudioClip>) => void;
  onRemoveAudioClip: (id: string) => void;
}

/**
 * Режим «Игра»: выбираешь песню, ноты падают сверху, как в пианоролле,
 * а в конце «Сетка» считает точность, аккуратность, промахи, серию и звёзды.
 */
export function Game({ active, audioClips, onAddAudioClip, onUpdateAudioClip, onRemoveAudioClip }: GameProps) {
  const [progress, setProgress] = useState<GameProgress>(loadProgress);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'playing' | 'result'>('idle');
  const [now, setNow] = useState(() => Date.now());
  const [pressedMidi, setPressedMidi] = useState<number | null>(null);
  const [result, setResult] = useState<GameResult | null>(null);
  const [, forcePaint] = useState(0);

  const song = selectedId ? GAME_SONGS.find((item) => item.id === selectedId) ?? null : null;
  const runRef = useRef<GameRun | null>(null);
  const rafRef = useRef(0);
  const phaseRef = useRef(phase);
  const activeRef = useRef(active);
  const selectedRef = useRef(selectedId);
  const songRef = useRef(song);
  const handleNoteRef = useRef<(midi: number) => void>(() => undefined);
  phaseRef.current = phase;
  activeRef.current = active;
  selectedRef.current = selectedId;
  songRef.current = song;

  const stopRun = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (runRef.current) runRef.current.active = false;
    runRef.current = null;
  };

  // Смена песни и уход с вкладки останавливают игру.
  useEffect(() => {
    stopRun();
    setPhase('idle');
    phaseRef.current = 'idle';
    setResult(null);
    setPressedMidi(null);
    return () => stopRun();
  }, [selectedId, active]);

  useEffect(() => () => stopRun(), []);

  const finishRun = (run: GameRun) => {
    if (!run.active) return;
    run.active = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    for (const item of run.notes) {
      if (item.judged === null) {
        item.judged = 'miss';
        run.missed += 1;
      }
    }
    const total = run.notes.length;
    const accuracy = total > 0 ? Math.max(0, Math.min(100, Math.round((Math.max(0, run.score) / total) * 100))) : 0;
    const precision = run.hits + run.wrong > 0 ? Math.round((run.hits / (run.hits + run.wrong)) * 100) : 0;
    const stars = starsFor(accuracy);
    const misses = run.missed + run.wrong;
    const prev = progress[run.songId];
    const newRecord = !prev || accuracy > prev.accuracy || (accuracy === prev.accuracy && precision > prev.precision);
    const outcome: GameResult = {
      accuracy,
      precision,
      misses,
      bestStreak: run.bestStreak,
      stars,
      hits: run.hits,
      total,
      wrong: run.wrong,
      missedNotes: run.missed,
      newRecord,
    };
    if (newRecord) {
      setProgress((previous) => {
        const next: GameProgress = {
          ...previous,
          [run.songId]: {
            accuracy,
            precision,
            misses,
            bestStreak: run.bestStreak,
            stars,
            at: Date.now(),
          },
        };
        saveProgress(next);
        return next;
      });
    }
    setResult(outcome);
    setPhase('result');
    phaseRef.current = 'result';
    setPressedMidi(null);
    forcePaint((value) => value + 1);
  };

  const startRun = () => {
    const currentSong = songRef.current;
    if (!currentSong) return;
    if (phase === 'countdown' || phase === 'playing') return;
    stopRun();
    const beatMs = 60000 / currentSong.bpm;
    const startAt = Date.now() + Math.max(900, beatMs * 2);
    const lastNote = currentSong.notes.reduce((max, note) => Math.max(max, note.beat), 0);
    const run: GameRun = {
      songId: currentSong.id,
      notes: currentSong.notes.map((note, index) => ({
        index,
        beat: note.beat,
        midi: note.midi,
        absMs: startAt + note.beat * beatMs,
        judged: null,
        quality: null,
      })),
      startAt,
      endAt: startAt + lastNote * beatMs + TAIL_MS,
      beatMs,
      active: true,
      score: 0,
      hits: 0,
      wrong: 0,
      missed: 0,
      streak: 0,
      bestStreak: 0,
    };
    runRef.current = run;
    setResult(null);
    setPhase('countdown');
    phaseRef.current = 'countdown';
    setNow(Date.now());

    const tick = () => {
      const current = runRef.current;
      if (!current || !current.active) return;
      const t = Date.now();
      let missedNow = false;
      for (const item of current.notes) {
        if (item.judged === null && t > item.absMs + HIT_WINDOW) {
          item.judged = 'miss';
          current.missed += 1;
          current.streak = 0;
          missedNow = true;
        }
      }
      if (t >= current.startAt && phaseRef.current === 'countdown') {
        setPhase('playing');
        phaseRef.current = 'playing';
      }
      if (t >= current.endAt) {
        finishRun(current);
        return;
      }
      setNow(t);
      if (missedNow) forcePaint((value) => value + 1);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const stopByUser = () => {
    stopRun();
    setPhase('idle');
    phaseRef.current = 'idle';
    setResult(null);
  };

  const handleNote = (midi: number) => {
    const key = synthKeyForMidi(midi);
    if (!key) return;
    void engine.playNote('lead', midi, GAME_KIT);
    setPressedMidi(midi);
    window.setTimeout(() => {
      setPressedMidi((prev) => (prev === midi ? null : prev));
    }, 140);

    const run = runRef.current;
    if (!run || !run.active) return;
    const t = Date.now();
    // Первая нота звучит ровно в момент старта: не ждём кадра, который переключит фазу.
    if (t < run.startAt - HIT_WINDOW) return;
    let best: GameNoteRun | null = null;
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const item of run.notes) {
      if (item.judged !== null || item.midi !== midi) continue;
      const delta = Math.abs(t - item.absMs);
      if (delta <= HIT_WINDOW && delta < bestDelta) {
        best = item;
        bestDelta = delta;
      }
    }
    if (best) {
      best.judged = 'hit';
      const quality: 'perfect' | 'good' | 'ok' = bestDelta <= PERFECT_WINDOW ? 'perfect' : bestDelta <= GOOD_WINDOW ? 'good' : 'ok';
      best.quality = quality;
      run.score += quality === 'perfect' ? 1 : quality === 'good' ? 0.85 : 0.6;
      run.hits += 1;
      run.streak += 1;
      run.bestStreak = Math.max(run.bestStreak, run.streak);
    } else {
      run.wrong += 1;
      run.streak = 0;
      run.score -= 0.25;
    }
    forcePaint((value) => value + 1);
  };
  handleNoteRef.current = handleNote;

  // Клавиатура компьютера: A W S E D F T G Y H U J K.
  useEffect(() => {
    if (!active) return;
    const handleDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!selectedRef.current) return;
      if (isTypingTarget(event.target)) return;
      const key = SYNTH_KEYS.find((item) => item.code === event.code);
      if (!key) return;
      event.preventDefault();
      handleNoteRef.current(key.midi);
    };
    window.addEventListener('keydown', handleDown);
    return () => window.removeEventListener('keydown', handleDown);
  }, [active]);

  const run = runRef.current;
  const runActive = phase === 'countdown' || phase === 'playing';
  const expectedKey = useMemo(() => {
    if (!runActive || !run) return null;
    const next = run.notes.find((item) => item.judged === null && item.absMs >= now - HIT_WINDOW);
    return next ? synthKeyForMidi(next.midi)?.key ?? null : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runActive, phase, now, selectedId]);

  const levelGroups = GAME_LEVEL_ORDER.map((levelId) => ({
    level: gameLevelInfo(levelId),
    songs: GAME_SONGS.filter((item) => item.level === levelId),
  }));

  /* ------------------------------ список песен ------------------------------ */

  if (!song) {
    const totalStars = GAME_SONGS.reduce((sum, item) => sum + (progress[item.id]?.stars ?? 0), 0);
    const played = GAME_SONGS.filter((item) => progress[item.id]).length;
    return (
      <div className="page game-page" data-testid="game-page">
        <header className="page-head">
          <div>
            <span className="eyebrow eyebrow-muted">
              <Gamepad2 size={13} /> Режим «Игра» · {GAME_SONGS.length} песен
            </span>
            <h1>
              Лови ноты <span className="text-accent">в такт.</span>
            </h1>
            <p className="page-lead">
              Выбери песню — от «полного новичка» до мастера. Ноты падают сверху, как в пианоролле, на нужные клавиши
              <strong> A W S E D F T G Y H U J K</strong>. Нажимай вовремя: в конце «Сетка» покажет точность, аккуратность,
              промахи, лучшую серию и звёзды. Играть можно с клавиатуры или касанием по клавишам на экране.
            </p>
          </div>
        </header>

        <section className="game-summary card" aria-label="Твой прогресс в игре" data-testid="game-summary">
          <div>
            <strong>
              <Trophy size={16} /> Сыграно песен: {played} из {GAME_SONGS.length}
            </strong>
            <span>Собрано звёзд: {totalStars} из {GAME_SONGS.length * 3}. Лучший результат по каждой песне хранится в браузере.</span>
          </div>
          <div className="game-stars-big" aria-hidden="true">
            <Star size={16} fill="currentColor" /> {totalStars}
          </div>
        </section>

        <div className="game-levels" data-testid="game-list">
          {levelGroups.map(({ level, songs }) => (
            <section className="game-level card" key={level.id} data-testid={`game-level-${level.id}`}>
              <div className="game-level-head">
                <div>
                  <h2>{level.label}</h2>
                  <p>{level.hint}</p>
                </div>
                <span className="game-level-count">{songs.length} песен</span>
              </div>
              <div className="game-grid">
                {songs.map((item) => {
                  const best = progress[item.id];
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={`game-card ${best ? 'is-played' : ''}`}
                      onClick={() => setSelectedId(item.id)}
                      data-testid={`game-song-${item.id}`}
                      data-level={item.level}
                    >
                      <span className={`game-level-badge level-${item.level}`}>{level.label}</span>
                      <strong>{item.title}</strong>
                      <small>{item.subtitle}</small>
                      <span className="game-card-meta">
                        <span>{item.bpm} BPM</span>
                        <span>{item.notes.length} нот</span>
                        {best ? (
                          <span className="game-card-best">
                            <Star size={12} fill="currentColor" /> {best.accuracy}% · <Stars value={best.stars} />
                          </span>
                        ) : (
                          <span className="game-card-play">
                            <Play size={12} fill="currentColor" /> Играть
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    );
  }

  /* ------------------------------ экран игры ------------------------------ */

  const level = gameLevelInfo(song.level);
  const total = song.notes.length;
  const missedLive = run ? run.missed + run.wrong : 0;
  const hitsLive = run ? run.hits : 0;
  const streakLive = run ? run.streak : 0;
  const bestStreakLive = run ? run.bestStreak : 0;
  const progressPct = run ? Math.max(0, Math.min(100, Math.round(((now - run.startAt) / Math.max(1, run.endAt - run.startAt - TAIL_MS)) * 100))) : 0;
  const bestSaved = progress[song.id];

  return (
    <div className="page game-page game-play-page" data-testid="game-page" data-song={song.id}>
      <div className="game-topbar">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedId(null)} data-testid="game-back">
          <ArrowLeft size={15} /> К песням
        </button>
        <span className="game-topbar-meta">
          <span className={`game-level-badge level-${song.level}`}>{level.label}</span>
          {song.bpm} BPM · {total} нот
        </span>
      </div>

      <header className="page-head game-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <Gamepad2 size={13} /> Режим «Игра»
          </span>
          <h1>{song.title}</h1>
          <p className="page-lead">{song.subtitle}</p>
        </div>
        {bestSaved && (
          <div className="game-best-box" data-testid="game-best">
            <span>Лучший результат</span>
            <strong>{bestSaved.accuracy}%</strong>
            <Stars value={bestSaved.stars} />
            <small>аккуратность {bestSaved.precision}% · серия {bestSaved.bestStreak}</small>
          </div>
        )}
      </header>

      {phase === 'result' && result ? (
        <section className={`game-result card ${result.stars >= 2 ? 'is-good' : result.stars === 1 ? 'is-ok' : 'is-weak'}`} aria-label="Результат игры" data-testid="game-result" data-stars={result.stars}>
          <div className="game-result-head">
            <div>
              <span className="eyebrow eyebrow-muted">Песня «{song.title}» пройдена</span>
              <h2>{result.stars === 3 ? 'Идеальный ритм!' : result.stars === 2 ? 'Хорошо сыграно!' : result.stars === 1 ? 'Есть база — пробуй ещё' : 'Пока мимо нот'}</h2>
            </div>
            <div className="game-result-stars" data-testid="game-stars">
              {[1, 2, 3].map((index) => (
                <Star key={index} size={34} fill={index <= result.stars ? 'currentColor' : 'none'} className={index <= result.stars ? 'is-on' : ''} />
              ))}
            </div>
          </div>
          <div className="game-result-grid">
            <div className="game-stat">
              <span>Точность</span>
              <strong data-testid="game-accuracy">{result.accuracy}%</strong>
              <small>попадания и их точность по времени</small>
            </div>
            <div className="game-stat">
              <span>Аккуратность</span>
              <strong data-testid="game-precision">{result.precision}%</strong>
              <small>доля чистых нажатий без лишних клавиш</small>
            </div>
            <div className="game-stat">
              <span>Промахи</span>
              <strong data-testid="game-misses">{result.misses}</strong>
              <small>пропущено нот: {result.missedNotes} · лишних нажатий: {result.wrong}</small>
            </div>
            <div className="game-stat">
              <span>Лучшая серия</span>
              <strong data-testid="game-streak">{result.bestStreak}</strong>
              <small>попаданий подряд без промаха</small>
            </div>
          </div>
          <div className="game-result-foot">
            <span className="game-result-note">
              Попаданий: {result.hits} из {result.total}. {result.newRecord ? 'Это новый личный рекорд песни!' : 'Рекорд сохранён в списке песен.'}
            </span>
            <div className="game-result-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={startRun} data-testid="game-retry">
                <RotateCcw size={14} /> Ещё раз
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedId(null)} data-testid="game-back-2">
                <ArrowLeft size={14} /> К песням
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <div className="game-hud card" aria-label="Ход игры">
            <div className="game-hud-item">
              <span>Серия</span>
              <strong data-testid="game-combo">{streakLive}</strong>
              <small>лучшая: {bestStreakLive}</small>
            </div>
            <div className="game-hud-item">
              <span>Попадания</span>
              <strong data-testid="game-hits">{hitsLive} / {total}</strong>
            </div>
            <div className="game-hud-item">
              <span>Промахи</span>
              <strong data-testid="game-misses-live">{missedLive}</strong>
            </div>
            <div className="game-hud-progress">
              <div className="linear-progress" aria-hidden="true">
                <span style={{ width: `${runActive ? progressPct : 0}%` }} />
              </div>
              <small>{runActive ? (phase === 'countdown' ? 'Приготовься…' : 'Играй!') : 'Нажми «Играть», чтобы начать'}</small>
            </div>
          </div>

          <div
            className={`game-lane ${runActive ? 'is-live' : ''}`}
            data-testid="game-lane"
            data-phase={phase}
            data-start-at={runActive && run ? Math.round(run.startAt) : ''}
            data-beat-ms={runActive && run ? Math.round(run.beatMs) : ''}
            style={{ ['--col' as string]: `${100 / SYNTH_KEYS.length}%` }}
          >
            {!runActive && (
              <div className="game-lane-idle">
                <strong>Песня «{song.title}»</strong>
                <span>Ноты падают сверху на 13 клавиш. Нажимай нужную клавишу, когда нота доходит до линии внизу.</span>
                <div className="synth-chips">
                  {song.notes.map((note, index) => {
                    const key = synthKeyForMidi(note.midi);
                    return (
                      <span key={index} className={`synth-chip ${key?.black ? 'is-black' : ''}`} title={midiToName(note.midi)}>
                        {key?.key ?? '?'}
                      </span>
                    );
                  })}
                </div>
                <div className="game-lane-controls">
                  <button type="button" className="btn btn-primary" onClick={startRun} data-testid="game-start">
                    <Play size={17} fill="currentColor" /> Играть
                  </button>
                  <span>Пробел и Enter не нужны — просто жми клавиши, когда нота на линии.</span>
                </div>
              </div>
            )}
            {runActive &&
              run &&
              run.notes.map((item) => {
                const key = synthKeyForMidi(item.midi);
                if (!key) return null;
                const col = SYNTH_KEYS.findIndex((k) => k.midi === item.midi);
                // Будущие ноты стартуют сверху (0%) и падают вниз к линии удара.
                const top = HIT_LINE_PCT - ((item.absMs - now) / LOOKAHEAD_MS) * 100;
                const visible = top > -14 && top < 106;
                return (
                  <span
                    key={item.index}
                    className={`game-note ${key.black ? 'is-black' : ''} ${item.quality ?? ''} ${item.judged === 'hit' ? 'is-hit' : ''} ${item.judged === 'miss' ? 'is-miss' : ''}`}
                    style={{ left: `calc(${col} * var(--col))`, top: `${top}%`, width: `var(--col)` }}
                    data-testid={`game-note-${item.index}`}
                    data-midi={item.midi}
                    data-beat={item.beat}
                    data-key={key.key}
                    data-judged={item.judged ?? 'pending'}
                    hidden={!visible && item.judged !== 'hit'}
                  >
                    {key.key}
                  </span>
                );
              })}
            {phase === 'countdown' && <div className="synth-countdown">Приготовься…</div>}
            <div className="game-hitline" aria-hidden="true">
              <span>жми здесь</span>
            </div>
          </div>

          <div className="game-controls">
            {runActive ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={stopByUser} data-testid="game-stop">
                <Square size={14} fill="currentColor" /> Остановить
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={startRun} data-testid="game-start-bottom">
                <Play size={14} fill="currentColor" /> Играть
              </button>
            )}
            <span className="synth-controls-hint">
              {runActive
                ? `Жми клавишу, когда нота на линии. Темп ${song.bpm} BPM.`
                : `Темп ${song.bpm} BPM · ${total} нот · ${level.label.toLowerCase()}. Сдавать нечего: просто играй и смотри на точность и звёзды.`}
            </span>
          </div>

          <div className="synth-keyboard game-keyboard" role="group" aria-label="Клавиатура для игры">
            {SYNTH_KEYS.map((key) => {
              const pressed = pressedMidi === key.midi;
              const expected = expectedKey === key.key;
              return (
                <button
                  key={key.code}
                  type="button"
                  className={`synth-key game-key ${key.black ? 'is-black' : 'is-white'} ${pressed ? 'is-pressed' : ''} ${expected ? 'is-expected' : ''}`}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    handleNote(key.midi);
                  }}
                  aria-label={`Клавиша ${key.key}, нота ${midiToName(key.midi)}`}
                  data-testid={`game-key-${key.key}`}
                  data-midi={key.midi}
                >
                  <kbd>{key.key}</kbd>
                  <span>{midiToName(key.midi)}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <VoiceTracks
        clips={audioClips}
        active={active}
        loopActive={active && runActive}
        onAdd={onAddAudioClip}
        onUpdate={onUpdateAudioClip}
        onRemove={onRemoveAudioClip}
        testPrefix="game"
      />
    </div>
  );
}
