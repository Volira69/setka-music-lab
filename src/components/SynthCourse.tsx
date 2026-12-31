import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Keyboard, Play, RotateCcw, Square, Star } from 'lucide-react';
import { engine } from '../audio/engine';
import { DEFAULT_KIT, midiToName } from '../music/theory';
import {
  SYNTH_KEYS,
  SYNTH_SONGS,
  getSynthStages,
  songLengthBeats,
  synthKeyForMidi,
  type SongNote,
} from '../music/keyboardSongs';
import { VoiceTracks } from './VoiceTracks';
import type { StudioAudioClip, StudioAudioClipRuntime } from '../types';

const PROGRESS_KEY = 'setka.synthCourse.v1';
const HIT_WINDOW = 280;
const PERFECT_WINDOW = 90;
const GOOD_WINDOW = 180;
const LOOKAHEAD_MS = 2200;
/** Линия удара в дорожке: bottom 22px при высоте 230px. */
const HIT_LINE_PCT = 90;

/** Яркий синт-звук для курса и игры: отличается от студийного лида. */
const SYNTH_KIT = {
  ...DEFAULT_KIT,
  leadWave: 'sawtooth' as OscillatorType,
  leadCutoff: 3400,
  leadRelease: 0.12,
};

interface StageProgress {
  stages: boolean[];
  best: number;
}

type Progress = Record<string, StageProgress>;

interface RunNote {
  note: SongNote;
  index: number;
  absMs: number;
  judged: 'hit' | 'miss' | null;
  offset: number;
}

interface Run {
  notes: RunNote[];
  startAt: number;
  endAt: number;
  beatMs: number;
  stageIndex: number;
  songId: string;
  passedThreshold: number;
  active: boolean;
  score: number;
  hits: number;
  wrong: number;
}

interface RunResult {
  accuracy: number;
  misses: number;
  hits: number;
  total: number;
  passed: boolean;
  wrong: number;
}

function loadProgress(): Progress {
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}') as Progress;
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    /* хранилище недоступно */
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable;
}

interface SynthCourseProps {
  /** Открыта ли вкладка «Уроки»: клавиатура работает только на ней. */
  active: boolean;
  /** Записи с микрофона и файлы: голос можно включить вместе с песней. */
  audioClips: StudioAudioClipRuntime[];
  onAddAudioClip: (clip: StudioAudioClipRuntime) => void;
  onUpdateAudioClip: (id: string, patch: Partial<StudioAudioClip>) => void;
  onRemoveAudioClip: (id: string) => void;
}

/**
 * Курс синтезатора через клавиатуру компьютера: 15 песен, три шага проверки
 * и оценка точности. Ноты падают по вертикали, как в пианоролле.
 */
export function SynthCourse({ active, audioClips, onAddAudioClip, onUpdateAudioClip, onRemoveAudioClip }: SynthCourseProps) {
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [selectedId, setSelectedId] = useState<string>(SYNTH_SONGS[0].id);
  const [stageIndex, setStageIndex] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'playing' | 'result'>('idle');
  const [pressedMidi, setPressedMidi] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [result, setResult] = useState<RunResult | null>(null);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [, forcePaint] = useState(0);

  const song = SYNTH_SONGS.find((item) => item.id === selectedId) ?? SYNTH_SONGS[0];
  const stages = useMemo(() => getSynthStages(song), [song]);
  const stage = stages[Math.min(stageIndex, stages.length - 1)];
  const songProgress = progress[song.id];
  const stageDone = stageIndex === 0 ? songProgress?.stages?.[0] === true : stageIndex === 1 ? songProgress?.stages?.[1] === true : songProgress?.stages?.[2] === true;

  const runRef = useRef<Run | null>(null);
  const rafRef = useRef(0);
  const phaseRef = useRef(phase);
  const stageRef = useRef(stage);
  const songRef = useRef(song);
  const activeRef = useRef(active);
  const phaseTimersRef = useRef<number[]>([]);
  const listenToggleRef = useRef<HTMLButtonElement>(null);

  phaseRef.current = phase;
  stageRef.current = stage;
  songRef.current = song;
  activeRef.current = active;

  const stopDemo = () => {
    for (const timer of phaseTimersRef.current) window.clearTimeout(timer);
    phaseTimersRef.current = [];
    setDemoPlaying(false);
  };

  const stopRun = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (runRef.current) runRef.current.active = false;
    runRef.current = null;
  };

  // Смена песни, шага или уход со вкладки останавливает прогон и демо.
  useEffect(() => {
    stopRun();
    stopDemo();
    setPhase('idle');
    phaseRef.current = 'idle';
    setResult(null);
    setPressedMidi(null);
    return () => {
      stopRun();
      stopDemo();
    };
  }, [selectedId, stageIndex, active]);

  useEffect(() => {
    return () => {
      stopRun();
      stopDemo();
    };
  }, []);

  const finishRun = (run: Run) => {
    if (!run.active) return;
    run.active = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    for (const item of run.notes) {
      if (item.judged === null) item.judged = 'miss';
    }
    const total = run.notes.length;
    const missedNotes = run.notes.filter((item) => item.judged === 'miss').length;
    const accuracy = total > 0 ? Math.round((run.score / total) * 100) : 0;
    const passed = accuracy >= run.passedThreshold;
    const outcome: RunResult = {
      accuracy,
      misses: missedNotes + run.wrong,
      hits: run.hits,
      total,
      passed,
      wrong: run.wrong,
    };
    setResult(outcome);
    setPhase('result');
    phaseRef.current = 'result';
    setPressedMidi(null);
    if (passed) {
      setProgress((previous) => {
        const prevEntry = previous[run.songId] ?? { stages: [false, false, false], best: 0 };
        const nextStages = [...prevEntry.stages];
        nextStages[run.stageIndex] = true;
        const next: Progress = {
          ...previous,
          [run.songId]: {
            stages: [nextStages[0] === true, nextStages[1] === true, nextStages[2] === true],
            best: Math.max(prevEntry.best, accuracy),
          },
        };
        saveProgress(next);
        return next;
      });
    }
    forcePaint((value) => value + 1);
  };

  const startRun = () => {
    if (phase === 'countdown' || phase === 'playing') return;
    stopDemo();
    const currentStage = stageRef.current;
    const currentSong = songRef.current;
    const beatMs = 60000 / currentSong.bpm / currentStage.speed;
    const startAt = Date.now() + Math.max(700, beatMs * 2);
    const lastBeat = currentStage.notes.reduce((max, note) => Math.max(max, note.beat + note.dur), 0);
    const run: Run = {
      notes: currentStage.notes.map((note, index) => ({
        note,
        index,
        absMs: startAt + note.beat * beatMs,
        judged: null,
        offset: 0,
      })),
      startAt,
      endAt: startAt + lastBeat * beatMs + 550,
      beatMs,
      stageIndex: currentStage.index,
      songId: currentSong.id,
      passedThreshold: currentStage.pass,
      active: true,
      score: 0,
      hits: 0,
      wrong: 0,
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

  const stopRunByUser = () => {
    const current = runRef.current;
    if (!current) return;
    stopRun();
    setPhase('idle');
    phaseRef.current = 'idle';
    setResult(null);
  };

  const handleNote = (midi: number) => {
    const key = synthKeyForMidi(midi);
    if (!key) return;
    void engine.playNote('lead', midi, SYNTH_KIT);
    setPressedMidi(midi);
    window.setTimeout(() => {
      setPressedMidi((prev) => (prev === midi ? null : prev));
    }, 150);

    const run = runRef.current;
    if (!run || !run.active || phaseRef.current !== 'playing') return;
    const t = Date.now();
    let best: RunNote | null = null;
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const item of run.notes) {
      if (item.judged !== null || item.note.midi !== midi) continue;
      const delta = Math.abs(t - item.absMs);
      if (delta <= HIT_WINDOW && delta < bestDelta) {
        best = item;
        bestDelta = delta;
      }
    }
    if (best) {
      best.judged = 'hit';
      best.offset = t - best.absMs;
      run.hits += 1;
      run.score += bestDelta <= PERFECT_WINDOW ? 1 : bestDelta <= GOOD_WINDOW ? 0.85 : 0.7;
    } else {
      run.wrong += 1;
      run.score -= 0.25;
    }
    forcePaint((value) => value + 1);
  };

  const handleNoteRef = useRef(handleNote);
  handleNoteRef.current = handleNote;

  // Клавиатура компьютера: A W S E D F T G Y H U J K.
  useEffect(() => {
    if (!active) return;
    const handleDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      const key = SYNTH_KEYS.find((item) => item.code === event.code);
      if (!key) return;
      event.preventDefault();
      handleNoteRef.current(key.midi);
    };
    window.addEventListener('keydown', handleDown);
    return () => window.removeEventListener('keydown', handleDown);
  }, [active]);

  /** Демо: играет песню сама, чтобы её можно было послушать перед проверкой. */
  const handleDemo = () => {
    if (demoPlaying) {
      stopDemo();
      return;
    }
    if (phase === 'countdown' || phase === 'playing') return;
    stopDemo();
    const currentSong = songRef.current;
    const beatMs = 60000 / currentSong.bpm;
    const notes = currentSong.notes;
    setDemoPlaying(true);
    const lastBeat = songLengthBeats(currentSong);
    notes.forEach((note) => {
      const timer = window.setTimeout(() => {
        void engine.playNote('lead', note.midi, SYNTH_KIT);
        setPressedMidi(note.midi);
        window.setTimeout(() => setPressedMidi((prev) => (prev === note.midi ? null : prev)), Math.max(120, note.dur * beatMs * 0.8));
      }, 120 + note.beat * beatMs);
      phaseTimersRef.current.push(timer);
    });
    const doneTimer = window.setTimeout(() => {
      setDemoPlaying(false);
      setPressedMidi(null);
    }, 200 + lastBeat * beatMs);
    phaseTimersRef.current.push(doneTimer);
  };

  const completedSongs = SYNTH_SONGS.filter((item) => progress[item.id]?.stages?.every(Boolean)).length;
  const completedStages = SYNTH_SONGS.reduce((sum, item) => sum + (progress[item.id]?.stages?.filter(Boolean).length ?? 0), 0);
  const stageNoteSet = useMemo(() => new Set(stage.notes.map((note) => note.midi)), [stage]);

  const run = runRef.current;
  const runActive = phase === 'countdown' || phase === 'playing';
  const expectedKey = useMemo(() => {
    if (!runActive || !run) return null;
    const next = run.notes.find((item) => item.judged === null && item.absMs >= now - HIT_WINDOW);
    return next ? synthKeyForMidi(next.note.midi)?.key ?? null : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runActive, phase, now, song.id, stageIndex]);

  const previewNotes = stage.notes;

  return (
    <section className="synth-course card" aria-label="Курс синтезатора" data-testid="synth-course">
      <div className="synth-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <Keyboard size={13} /> Курс синтезатора · 15 уроков
          </span>
          <h2>Играй песни на клавиатуре компьютера</h2>
          <p className="synth-lead">
            Раскладка как в FL Studio: <strong>A W S E D F T G Y H U J K</strong> — от до до до следующей октавы. В каждом
            уроке своя песня или законченный отрывок: сначала слушай демо, потом проходи три шага — первая половина медленно,
            весь отрывок в учебном темпе и на полной скорости. «Сетка» проверит точность и аккуратность.
          </p>
        </div>
        <div className="synth-progress-box">
          <strong data-testid="synth-progress">Пройдено уроков: {completedSongs} из {SYNTH_SONGS.length}</strong>
          <span>Заданий сдано: {completedStages} из {SYNTH_SONGS.length * 3}</span>
          <div className="linear-progress" aria-hidden="true">
            <span style={{ width: `${Math.round((completedStages / (SYNTH_SONGS.length * 3)) * 100)}%` }} />
          </div>
        </div>
      </div>

      <div className="synth-layout">
        <ol className="synth-list" aria-label="Уроки синтезатора">
          {SYNTH_SONGS.map((item, index) => {
            const doneCount = progress[item.id]?.stages?.filter(Boolean).length ?? 0;
            const complete = doneCount >= 3;
            const current = item.id === song.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`synth-song ${current ? 'is-active' : ''} ${complete ? 'is-done' : ''}`}
                  onClick={() => {
                    setSelectedId(item.id);
                    setStageIndex(0);
                  }}
                  aria-current={current ? 'true' : undefined}
                  data-testid={`synth-song-${item.id}`}
                >
                  <span className="synth-song-num">{String(index + 1).padStart(2, '0')}</span>
                  <span className="synth-song-body">
                    <strong>{item.title}</strong>
                    <small>{item.bpm} BPM · {item.notes.length} нот · {doneCount}/3</small>
                  </span>
                  <span className={`synth-song-check ${complete ? 'is-on' : ''}`} aria-hidden="true">
                    {complete ? <Check size={13} strokeWidth={3} /> : <span>{doneCount}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="synth-panel">
          <div className="synth-song-head">
            <div>
              <span className="eyebrow eyebrow-muted">Урок {SYNTH_SONGS.findIndex((item) => item.id === song.id) + 1} из {SYNTH_SONGS.length}</span>
              <h3>{song.title}</h3>
              <p>{song.subtitle}</p>
            </div>
            <div className="synth-actions">
              <button
                type="button"
                ref={listenToggleRef}
                className={`btn btn-secondary btn-sm ${demoPlaying ? 'is-playing' : ''}`}
                onClick={handleDemo}
                disabled={runActive}
                data-testid="synth-demo"
              >
                {demoPlaying ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                {demoPlaying ? 'Стоп демо' : 'Слушать демо'}
              </button>
            </div>
          </div>

          <div className="synth-stage-tabs" role="group" aria-label="Шаги задания">
            {stages.map((item) => {
              const done = progress[song.id]?.stages?.[item.index] === true;
              return (
                <button
                  key={item.index}
                  type="button"
                  className={`synth-stage ${stage.index === item.index ? 'is-active' : ''} ${done ? 'is-done' : ''}`}
                  onClick={() => setStageIndex(item.index)}
                  aria-pressed={stage.index === item.index}
                  data-testid={`synth-stage-${item.index}`}
                  disabled={runActive}
                >
                  <span className="synth-stage-num">Шаг {item.index + 1}</span>
                  <strong>{item.label}</strong>
                  <small>{item.hint} · сдать от {item.pass}%{done ? ' · ✓' : ''}</small>
                </button>
              );
            })}
          </div>

          <div
            className={`synth-lane ${runActive ? 'is-live' : ''}`}
            data-testid="synth-lane"
            data-phase={phase}
            data-start-at={runActive && run ? Math.round(run.startAt) : ''}
            data-beat-ms={runActive && run ? Math.round(run.beatMs) : ''}
            style={{ ['--col' as string]: `${100 / SYNTH_KEYS.length}%` }}
          >
            {!runActive && (
              <div className="synth-preview">
                <span className="synth-preview-label">Ноты задания по порядку</span>
                <div className="synth-chips">
                  {previewNotes.map((note, index) => {
                    const key = synthKeyForMidi(note.midi);
                    return (
                      <span key={index} className={`synth-chip ${key?.black ? 'is-black' : ''}`} title={midiToName(note.midi)}>
                        {key?.key ?? '?'}
                      </span>
                    );
                  })}
                </div>
                {result && phase === 'result' && (
                  <div className={`synth-result ${result.passed ? 'is-pass' : 'is-fail'}`} role="status" data-testid="synth-result">
                    <strong>{result.passed ? 'Задание сдано!' : 'Пока не сдано'}</strong>
                    <span data-testid="synth-result-accuracy">Точность: {result.accuracy}%</span>
                    <span>Попаданий: {result.hits} из {result.total}</span>
                    <span>Промахов: {result.misses}</span>
                    <span>{result.passed ? 'Шаг отмечен, можно идти дальше.' : `Нужно не меньше ${stage.pass}% — попробуй ещё раз.`}</span>
                  </div>
                )}
                {phase === 'idle' && !result && (
                  <p className="synth-preview-hint">
                    Сейчас шаг «{stage.label}»: {stage.notes.length} нот. Нажми «Начать проверку», затем играй на клавишах, когда ноты
                    доходят до линии.
                  </p>
                )}
              </div>
            )}
            {runActive &&
              run &&
              run.notes.map((item) => {
                const key = synthKeyForMidi(item.note.midi);
                if (!key) return null;
                const col = SYNTH_KEYS.findIndex((k) => k.midi === item.note.midi);
                // Будущие ноты стартуют сверху (0%) и падают вниз к линии удара.
                const top = HIT_LINE_PCT - ((item.absMs - now) / LOOKAHEAD_MS) * 100;
                const visible = top > -14 && top < 104;
                return (
                  <span
                    key={item.index}
                    className={`synth-note ${key.black ? 'is-black' : ''} ${item.judged === 'hit' ? 'is-hit' : ''} ${item.judged === 'miss' ? 'is-miss' : ''}`}
                    style={{ left: `calc(${col} * var(--col))`, top: `${top}%`, width: `var(--col)` }}
                    data-testid={`synth-note-${item.index}`}
                    data-midi={item.note.midi}
                    data-beat={item.note.beat}
                    data-key={key.key}
                    data-judged={item.judged ?? 'pending'}
                    hidden={!visible && item.judged !== 'hit'}
                  >
                    {item.note.midi}
                  </span>
                );
              })}
            {phase === 'countdown' && <div className="synth-countdown">Приготовься…</div>}
            <div className="synth-hitline" aria-hidden="true" />
          </div>

          <div className="synth-controls">
            {runActive ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={stopRunByUser} data-testid="synth-stop">
                <Square size={14} fill="currentColor" /> Остановить
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={startRun}
                data-testid="synth-start"
              >
                {result ? <RotateCcw size={14} /> : <Play size={14} fill="currentColor" />}
                {result ? 'Попробовать ещё раз' : 'Начать проверку'}
              </button>
            )}
            <span className="synth-controls-hint">
              {runActive
                ? `Играй клавишами: ${stage.label.toLowerCase()}, ${Math.round(stage.speed * 100)}% темпа. Точность важнее скорости.`
                : `Шаг ${stage.index + 1} из 3 · темп ${Math.round(song.bpm * stage.speed)} BPM · сдать от ${stage.pass}%`}
            </span>
            {stageDone && (
              <span className="synth-step-done">
                <Check size={13} /> Шаг сдан
              </span>
            )}
          </div>

          <div className="synth-keyboard" role="group" aria-label="Клавиатура синтезатора">
            {SYNTH_KEYS.map((key) => {
              const pressed = pressedMidi === key.midi;
              const expected = expectedKey === key.key;
              const inStage = stageNoteSet.has(key.midi);
              return (
                <button
                  key={key.code}
                  type="button"
                  className={`synth-key ${key.black ? 'is-black' : 'is-white'} ${pressed ? 'is-pressed' : ''} ${expected ? 'is-expected' : ''} ${inStage ? 'is-used' : ''}`}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    handleNote(key.midi);
                  }}
                  aria-label={`Клавиша ${key.key}, нота ${midiToName(key.midi)}`}
                  data-testid={`synth-key-${key.key}`}
                  data-midi={key.midi}
                >
                  <kbd>{key.key}</kbd>
                  <span>{midiToName(key.midi)}</span>
                </button>
              );
            })}
          </div>

          <p className="synth-foot">
            <Star size={13} /> Все ноты курса лежат в одной октаве: белые клавиши — A S D F G H J K, чёрные — W E T Y U. Когда
            печатаешь в поле, клавиатура не мешает.
          </p>
        </div>
      </div>

      <VoiceTracks
        clips={audioClips}
        active={active}
        loopActive={active && (runActive || demoPlaying)}
        onAdd={onAddAudioClip}
        onUpdate={onUpdateAudioClip}
        onRemove={onRemoveAudioClip}
        testPrefix="synth"
      />
    </section>
  );
}
