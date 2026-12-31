import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock,
  Headphones,
  Lightbulb,
  Mic,
  Play,
  Square,
  Wand2,
} from 'lucide-react';
import { engine } from '../audio/engine';
import { useEngineState, usePlayhead } from '../audio/hooks';
import { LESSONS, LESSON_LEVELS, demoSnapshot } from '../music/lessons';
import { LessonVisual } from '../components/LessonVisual';
import { formatDuration } from '../music/generator';
import { VocalPractice } from '../components/VocalPractice';
import { SynthCourse } from '../components/SynthCourse';
import type { StudioAudioClip, StudioAudioClipRuntime, VocalPracticeResult } from '../types';

interface LessonsProps {
  completed: string[];
  onToggleComplete: (id: string) => void;
  onOpenStudio: () => void;
  active: boolean;
  vocalProgress: Record<string, VocalPracticeResult>;
  onVocalResult: (lessonId: string, goodMs: number) => void;
  /** Записи с микрофона и файлы: голос можно включить вместе с песней курса. */
  audioClips: StudioAudioClipRuntime[];
  onAddAudioClip: (clip: StudioAudioClipRuntime) => void;
  onUpdateAudioClip: (id: string, patch: Partial<StudioAudioClip>) => void;
  onRemoveAudioClip: (id: string) => void;
}

const TOTAL = LESSONS.length;
const LEVEL_WORDS: Record<string, string> = { base: 'базовых', mid: 'средних', advanced: 'продвинутых', recording: 'по записи и гитаре', vocal: 'по вокалу' };

export function Lessons({
  completed,
  onToggleComplete,
  onOpenStudio,
  active,
  vocalProgress,
  onVocalResult,
  audioClips,
  onAddAudioClip,
  onUpdateAudioClip,
  onRemoveAudioClip,
}: LessonsProps) {
  const firstIncomplete = useMemo(() => LESSONS.find((lesson) => !completed.includes(lesson.id)), [completed]);
  const completedCount = useMemo(() => LESSONS.filter((lesson) => completed.includes(lesson.id)).length, [completed]);
  const progressPercent = Math.round((completedCount / TOTAL) * 100);
  const allDone = completedCount === TOTAL;

  const vocalLessons = useMemo(() => LESSONS.filter((item) => item.vocal), []);
  const vocalDoneCount = vocalLessons.filter((item) => completed.includes(item.id)).length;
  const vocalPassedCount = vocalLessons.filter((item) => vocalProgress[item.id]?.passed).length;
  const vocalPercent = Math.round((vocalDoneCount / Math.max(1, vocalLessons.length)) * 100);

  const [selectedId, setSelectedId] = useState<string>(() => firstIncomplete?.id ?? LESSONS[0].id);
  const [demoByLesson, setDemoByLesson] = useState<Record<string, string>>({});
  const cardRef = useRef<HTMLElement>(null);
  const engineState = useEngineState();

  const lesson = LESSONS.find((item) => item.id === selectedId) ?? LESSONS[0];
  const lessonIndex = LESSONS.findIndex((item) => item.id === lesson.id);
  const nextLesson = LESSONS[lessonIndex + 1];
  const done = completed.includes(lesson.id);
  const isLast = !nextLesson;

  const selectedDemo = useMemo(() => {
    const wanted = demoByLesson[lesson.id];
    return lesson.demos.find((demo) => demo.id === wanted) ?? lesson.demos[0];
  }, [demoByLesson, lesson]);

  const previewSource = engineState.playing && engineState.sourceId?.startsWith('lesson:') ? engineState.sourceId : null;
  const previewOwnedByCurrent = previewSource === `lesson:${lesson.id}:${selectedDemo.id}`;
  const previewActive = Boolean(previewSource);
  const playhead = usePlayhead(previewActive);

  const selectLesson = (lessonId: string, scroll = false) => {
    if (engine.getState().sourceId?.startsWith('lesson:')) engine.stop();
    setSelectedId(lessonId);
    if (scroll) {
      window.requestAnimationFrame(() => {
        cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const handleContinue = () => {
    if (allDone) {
      selectLesson(LESSONS[0].id, true);
      return;
    }
    const target = firstIncomplete ?? lesson;
    selectLesson(target.id, true);
  };

  const handleDemoClick = (demoId: string) => {
    const demo = lesson.demos.find((item) => item.id === demoId) ?? lesson.demos[0];
    const sourceId = `lesson:${lesson.id}:${demo.id}`;
    if (engine.getState().sourceId === sourceId) {
      engine.stop();
      return;
    }
    setDemoByLesson((previous) => ({ ...previous, [lesson.id]: demo.id }));
    void engine.playLoop(() => demoSnapshot(demo), {
      sourceId,
      initialBpm: demo.bpm,
      maxSteps: demo.bars * 16,
      tail: 0.45,
    });
  };

  const finishLesson = () => {
    if (!done) onToggleComplete(lesson.id);
    if (nextLesson) {
      selectLesson(nextLesson.id, true);
    }
  };

  const handlePrimary = () => {
    if (isLast) {
      if (!done) {
        onToggleComplete(lesson.id);
        return;
      }
      onOpenStudio();
      return;
    }
    finishLesson();
  };

  const primaryLabel = isLast ? (done ? 'Открыть студию' : 'Завершить курс') : done ? 'Следующий урок' : 'Понятно, дальше';

  return (
    <div className="page lessons-page">
      <section className="hero-card">
        <div className="hero-glow hero-glow-a" />
        <div className="hero-glow hero-glow-b" />
        <div className="hero-copy">
          <span className="eyebrow">
            <Wand2 size={14} /> Курс · {TOTAL} уроков: база, средний и продвинутый уровень, запись, гитара и пение
          </span>
          <h1>
            Пойми музыку <span className="text-accent">руками.</span>
          </h1>
          <p className="hero-lead">
            Короткие уроки со звуком, секвенсор как в FL Studio и генератор треков по текстовому запросу. Всё звучит прямо
            в браузере — без регистрации и музыкальной школы.
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={handleContinue} data-testid="hero-continue">
              {allDone ? 'Повторить уроки' : 'Продолжить курс'} <ArrowRight size={18} />
            </button>
            <button className="btn btn-secondary btn-lg" onClick={onOpenStudio}>
              <Headphones size={18} /> Открыть студию
            </button>
          </div>
          <div className="hero-notes">
            <span>
              <i className="dot dot-lime" /> {LESSON_LEVELS.map((level) => `${LESSONS.filter((item) => item.level === level.id).length} ${LEVEL_WORDS[level.id] ?? level.label.toLowerCase()}`).join(' · ')}
            </span>
            <span>
              <i className="dot dot-coral" /> примеры звучат в реальном времени
            </span>
          </div>
        </div>
        <div className="hero-progress">
          <div className="progress-ring">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle className="ring-track" cx="60" cy="60" r="50" />
              <circle
                className="ring-value"
                cx="60"
                cy="60"
                r="50"
                strokeDasharray={2 * Math.PI * 50}
                strokeDashoffset={2 * Math.PI * 50 * (1 - progressPercent / 100)}
              />
            </svg>
            <div className="ring-label">
              <strong>{completedCount}</strong>
              <span>из {TOTAL}</span>
            </div>
          </div>
          <div className="hero-progress-text">
            <span className="hero-progress-title">{allDone ? 'Курс пройден!' : 'Твой прогресс'}</span>
            <span className="hero-progress-sub">
              {allDone ? 'Загляни в студию и собери свой грув.' : 'Пройдено уроков: ' + completedCount + ' из ' + TOTAL}
            </span>
            <div className="linear-progress" aria-hidden="true">
              <span style={{ width: `${progressPercent}%` }} />
            </div>
            <div className="hero-levels">
              {LESSON_LEVELS.map((level) => {
                const levelLessons = LESSONS.filter((item) => item.level === level.id);
                const levelDone = levelLessons.filter((item) => completed.includes(item.id)).length;
                return (
                  <span key={level.id} className={`hero-level level-${level.id}`}>
                    {level.label} <b>{levelDone}/{levelLessons.length}</b>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
        <div className="hero-bars" aria-hidden="true">
          {[34, 58, 42, 78, 96, 64, 48, 72, 90, 54, 38, 66, 84, 50, 30].map((height, index) => (
            <span key={index} style={{ height: `${height}%`, animationDelay: `${index * 0.12}s` }} />
          ))}
        </div>
      </section>

      <section className="master-course card" aria-label="Мини-курс по мастерингу" data-testid="master-course">
        <div className="master-course-head">
          <div>
            <span className="eyebrow eyebrow-muted">Коротко · 4 шага</span>
            <h2>Мини-курс по мастерингу</h2>
            <p>Как сделать трек громче и чище и не перегрузить уши — без сложных плагинов.</p>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={onOpenStudio} data-testid="master-course-open">
            <Headphones size={15} /> Проверить микс в студии
          </button>
        </div>
        <ol className="master-course-steps">
          <li>
            <strong>1. Сначала баланс</strong>
            <span>Кик и бас — основа, они громче. Аккорды, лид, пэд и гитара — на втором плане. Выставь громкость дорожек, прежде чем что-то усиливать.</span>
          </li>
          <li>
            <strong>2. Убери лишнее</strong>
            <span>Кнопка Mute выключает дорожку, не стирая рисунок. Если инструмент не нужен в этой части, приглуши его — микс сразу станет чище.</span>
          </li>
          <li>
            <strong>3. Громче без грязи</strong>
            <span>На выходе студии уже стоит компрессор. Поднимай громкость дорожек по чуть-чуть, а не всё сразу: так трек становится плотнее и не искажается.</span>
          </li>
          <li>
            <strong>4. Проверь на слух</strong>
            <span>Слушай тихо и в наушниках. Следи за проверкой «не бьёт по ушам» в студии: если она загорелась — убавь подсказанные дорожки. В WAV для контроля убери запас и не гонись за громкостью: перегруз утомляет слух.</span>
          </li>
        </ol>
      </section>

      <section className="vocal-summary" aria-label="Прогресс уроков пения" data-testid="vocal-summary">
        <div className="vocal-summary-top">
          <strong>Пение с микрофоном · {vocalLessons.length} уроков</strong>
          <span data-testid="vocal-summary-count">
            Уроков пройдено: {vocalDoneCount} из {vocalLessons.length} · упражнений сдано: {vocalPassedCount} из {vocalLessons.length}
          </span>
        </div>
        <div className="linear-progress" aria-hidden="true">
          <span style={{ width: `${vocalPercent}%` }} />
        </div>
        <div className="vocal-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => selectLesson((vocalLessons.find((item) => !completed.includes(item.id)) ?? vocalLessons[0]).id, true)}
            data-testid="vocal-summary-open"
          >
            <Mic size={15} /> Перейти к пению
          </button>
          <span className="vocal-status">
            Дыхание, диафрагма, распевки, попадание в ноту, диапазон, дикция, фразировка и работа с микрофоном. Микрофон включается только во время упражнения.
          </span>
        </div>
      </section>

      <SynthCourse
        active={active}
        audioClips={audioClips}
        onAddAudioClip={onAddAudioClip}
        onUpdateAudioClip={onUpdateAudioClip}
        onRemoveAudioClip={onRemoveAudioClip}
      />

      <div className="lessons-layout">
        <aside className="lesson-rail card" aria-label="Список уроков">
          <div className="rail-head">
            <div>
              <span className="eyebrow eyebrow-muted">Программа</span>
              <h2>От пульса к треку</h2>
            </div>
            <span className="rail-count">{completedCount}/{TOTAL}</span>
          </div>
          <div className="lesson-list">
            {LESSON_LEVELS.map((level) => {
              const levelLessons = LESSONS.map((item, index) => ({ item, index })).filter(({ item }) => item.level === level.id);
              const levelDone = levelLessons.filter(({ item }) => completed.includes(item.id)).length;
              return (
                <div className="lesson-level-group" key={level.id} data-testid={`lesson-level-${level.id}`}>
                  <div className="lesson-level-head">
                    <div>
                      <span className={`lesson-level-tag level-${level.id}`}>{level.label}</span>
                      <small>{level.hint}</small>
                    </div>
                    <span className="lesson-level-count">
                      {levelDone}/{levelLessons.length}
                    </span>
                  </div>
                  <div className="linear-progress linear-progress-sm" aria-hidden="true">
                    <span style={{ width: `${Math.round((levelDone / Math.max(1, levelLessons.length)) * 100)}%` }} />
                  </div>
                  {levelLessons.map(({ item, index }) => {
                    const itemDone = completed.includes(item.id);
                    const active = item.id === lesson.id;
                    return (
                      <button
                        key={item.id}
                        className={`lesson-item ${active ? 'is-active' : ''} ${itemDone ? 'is-done' : ''}`}
                        onClick={() => selectLesson(item.id)}
                        aria-current={active ? 'true' : undefined}
                        data-testid={`lesson-item-${item.id}`}
                      >
                        <span className="lesson-item-num">{String(index + 1).padStart(2, '0')}</span>
                        <span className="lesson-item-body">
                          <small>{item.module}</small>
                          <strong>{item.title}</strong>
                        </span>
                        <span className={`lesson-item-check ${itemDone ? 'is-on' : ''}`} aria-label={itemDone ? 'Пройден' : 'Не пройден'}>
                          {itemDone ? <Check size={13} strokeWidth={3} /> : <Clock size={13} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </aside>

        <article className="lesson-card card" ref={cardRef} data-testid="lesson-card">
          <header className="lesson-head">
            <div className="lesson-kicker">
              <span className={`pill lesson-level-pill level-${lesson.level}`}>
                {LESSON_LEVELS.find((level) => level.id === lesson.level)?.label ?? lesson.level}
              </span>
              <span className="pill pill-accent">{lesson.module}</span>
              <span className="lesson-index">
                Урок {String(lessonIndex + 1).padStart(2, '0')} / {TOTAL}
              </span>
              <span className="lesson-minutes">
                <Clock size={13} /> {lesson.minutes} мин
              </span>
            </div>
            <h2>{lesson.title}</h2>
            <p className="lesson-subtitle">{lesson.subtitle}</p>
          </header>

          <div className="lesson-body">
            <p className="lesson-intro">{lesson.intro}</p>
            <ul className="lesson-bullets">
              {lesson.bullets.map((bullet, index) => (
                <li key={index}>
                  <span className="bullet-dot" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>

          <section className="demo-panel" aria-label="Пример со звуком">
            <div className="demo-panel-head">
              <div>
                <span className="eyebrow eyebrow-muted">
                  <Headphones size={13} /> Пример со звуком
                </span>
                <p className="demo-caption">{selectedDemo.caption}</p>
              </div>
              <span className="demo-length">
                {selectedDemo.bars} {selectedDemo.bars === 1 ? 'такт' : 'такта'} · {formatDuration((selectedDemo.bars * 4 * 60) / selectedDemo.bpm)}
              </span>
            </div>

            <LessonVisual
              lesson={lesson}
              demo={selectedDemo}
              step={playhead.step}
              progress={previewOwnedByCurrent ? playhead.progress : 0}
              playing={previewOwnedByCurrent}
            />

            <div className="demo-controls">
              {lesson.demos.map((demo) => {
                const sourceId = `lesson:${lesson.id}:${demo.id}`;
                const isThisPlaying = previewSource === sourceId;
                const isSelected = selectedDemo.id === demo.id;
                return (
                  <button
                    key={demo.id}
                    className={`demo-variant ${isSelected ? 'is-selected' : ''} ${isThisPlaying ? 'is-playing' : ''}`}
                    onClick={() => handleDemoClick(demo.id)}
                    aria-pressed={isThisPlaying}
                    data-testid={`demo-play-${lesson.id}-${demo.id}`}
                  >
                    <span className="demo-variant-icon">
                      {isThisPlaying ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                    </span>
                    <span className="demo-variant-label">{demo.label}</span>
                    <span className="demo-variant-state">{isThisPlaying ? 'стоп' : 'слушать'}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {lesson.vocal && (
            <VocalPractice
              lessonId={lesson.id}
              practice={lesson.vocal}
              best={vocalProgress[lesson.id]}
              onPass={(goodMs) => {
                onVocalResult(lesson.id, goodMs);
                if (!done) onToggleComplete(lesson.id);
              }}
            />
          )}

          <div className="lesson-tip">
            <div className="tip-icon">
              <Lightbulb size={18} />
            </div>
            <div>
              <span className="tip-title">Как в FL Studio</span>
              <p>{lesson.flTip}</p>
            </div>
          </div>

          <div className="takeaway">
            <span className="takeaway-label">Запомни</span>
            <p>{lesson.takeaway}</p>
          </div>

          {lesson.studioCta && (
            <button className="studio-cta" onClick={onOpenStudio}>
              <span>
                <strong>Пора пробовать</strong>
                <small>Открой студию: там уже играет демо-бит. Меняй шаги, темп и слушай, что получается.</small>
              </span>
              <ArrowUpRight size={20} />
            </button>
          )}

          {isLast && done && (
            <div className="finish-note">
              <Check size={16} /> Курс пройден. Теперь твой ход: собери бит в студии или попроси трек у генератора.
            </div>
          )}

          <footer className="lesson-footer">
            <button
              className={`done-toggle ${done ? 'is-done' : ''}`}
              onClick={() => onToggleComplete(lesson.id)}
              aria-pressed={done}
              data-testid="lesson-done-toggle"
            >
              <span className="done-circle">{done && <Check size={14} strokeWidth={3} />}</span>
              {done ? 'Пройдено' : 'Отметить пройденным'}
            </button>
            <button className="btn btn-primary" onClick={handlePrimary} data-testid="lesson-primary">
              {primaryLabel} <ArrowRight size={17} />
            </button>
          </footer>
        </article>
      </div>
    </div>
  );
}

