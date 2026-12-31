import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, CheckCircle2, CircleDashed, Lightbulb, SlidersHorizontal, Target, X } from 'lucide-react';
import type { StudioSnapshot } from '../types';
import { PRACTICE_TASKS } from '../music/tasks';
import { TRACK_META, activeSteps } from '../music/theory';
import { EarQuiz } from '../components/EarQuiz';

interface TasksProps {
  snapshot: StudioSnapshot;
  completed: string[];
  onComplete: (id: string) => void;
  onOpenStudio: () => void;
}

const SUMMARY_TRACKS = ['kick', 'snare', 'hat', 'bass', 'chords', 'lead', 'pad', 'guitar'] as const;

export function Tasks({ snapshot, completed, onComplete, onOpenStudio }: TasksProps) {
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [newlyDone, setNewlyDone] = useState<string | null>(null);
  const doneCount = PRACTICE_TASKS.filter((task) => completed.includes(task.id)).length;
  const percent = Math.round((doneCount / PRACTICE_TASKS.length) * 100);

  // Когда паттерн в студии меняется, старые результаты проверки больше не актуальны.
  useEffect(() => {
    setResults({});
    setNewlyDone(null);
  }, [snapshot]);

  const handleCheck = (taskId: string) => {
    const task = PRACTICE_TASKS.find((item) => item.id === taskId);
    if (!task) return;
    const ok = task.check(snapshot);
    setResults((previous) => ({ ...previous, [taskId]: ok }));
    if (ok) {
      const firstTime = !completed.includes(task.id);
      onComplete(task.id);
      setNewlyDone(firstTime ? task.id : null);
    } else {
      setNewlyDone(null);
    }
  };

  return (
    <div className="page tasks-page">
      <header className="page-head">
        <div>
          <span className="eyebrow eyebrow-muted">Практика · проверка в один клик</span>
          <h1>
            Мини-задания <span className="text-muted">для студии</span>
          </h1>
          <p className="page-lead">
            Все задания живут прямо в студии: там справа есть сворачиваемая панель «Практика» — выполняй и проверяй, не
            уходя из секвенсора. Здесь те же задания собраны карточками: можно читать описание и проверять себя.
          </p>
        </div>
        <div className="page-head-actions">
          <button className="btn btn-secondary btn-sm" onClick={onOpenStudio} data-testid="tasks-open-studio">
            <SlidersHorizontal size={15} /> Открыть студию
          </button>
        </div>
      </header>

      <EarQuiz />

      <section className="tasks-overview card">
        <div className="tasks-progress">
          <div className="tasks-progress-head">
            <div>
              <span className="eyebrow eyebrow-muted">Твой счёт</span>
              <h2>
                Выполнено {doneCount} из {PRACTICE_TASKS.length}
              </h2>
            </div>
            <span className="tasks-progress-percent">{percent}%</span>
          </div>
          <div className="linear-progress linear-progress-lg" aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </div>
          <p className="tasks-progress-note">
            {doneCount === PRACTICE_TASKS.length
              ? 'Все задания выполнены. Отличная работа — теперь попробуй собрать трек в генераторе.'
              : 'Подсказка появится, если проверка не пройдёт. Задания можно выполнять в любом порядке.'}
          </p>
        </div>
        <div className="studio-snapshot">
          <span className="eyebrow eyebrow-muted">Сейчас в студии</span>
          <div className="snapshot-bpm">
            <strong>{snapshot.bpm}</strong>
            <span>BPM</span>
          </div>
          <div className="snapshot-tracks">
            {SUMMARY_TRACKS.map((id) => {
              const count = activeSteps(snapshot.pattern[id]).length;
              return (
                <span
                  key={id}
                  className={`snapshot-chip ${count > 0 ? 'is-active' : ''}`}
                  style={count > 0 ? { borderColor: `${TRACK_META[id].color}66`, color: TRACK_META[id].color } : undefined}
                >
                  {TRACK_META[id].name} <b>{count}</b>
                </span>
              );
            })}
          </div>
        </div>
      </section>

      <div className="tasks-grid">
        {PRACTICE_TASKS.map((task, index) => {
          const checked = task.id in results;
          const passed = results[task.id] === true;
          const failed = checked && !passed;
          const isCompleted = completed.includes(task.id);
          const justDone = newlyDone === task.id;
          return (
            <article
              key={task.id}
              className={`task-card card ${passed || justDone ? 'is-passed' : ''} ${failed ? 'is-failed' : ''}`}
              data-testid={`task-${task.id}`}
            >
              <header className="task-head">
                <span className="task-num">{String(index + 1).padStart(2, '0')}</span>
                <div className="task-title">
                  <h3>
                    {task.title} <span className="practice-task-level">{task.level}</span>
                  </h3>
                  <p>{task.description}</p>
                </div>
                <span className={`task-badge ${isCompleted ? 'is-done' : ''}`} title={isCompleted ? 'Задание выполнено' : 'Ещё не выполнено'}>
                  {isCompleted ? <CheckCircle2 size={18} /> : <CircleDashed size={18} />}
                </span>
              </header>

              <div className="task-criterion">
                <Target size={14} />
                <span>{task.criterion}</span>
              </div>

              {(passed || justDone) && (
                <div className="task-result task-result-ok" role="status">
                  <Check size={16} />
                  <span>{justDone ? 'Готово! Задание выполнено — галочка в карточке загорелась.' : 'Верно! В студии сейчас именно то, что нужно.'}</span>
                </div>
              )}
              {failed && (
                <div className="task-result task-result-fail" role="status">
                  <Lightbulb size={16} />
                  <span>
                    <strong>Пока не сходится.</strong> {task.hint}
                  </span>
                </div>
              )}

              <footer className="task-footer">
                <button className="btn btn-primary btn-sm" onClick={() => handleCheck(task.id)} data-testid={`task-check-${task.id}`}>
                  {passed ? <Check size={15} /> : failed ? <X size={15} /> : null}
                  {checked ? 'Проверить ещё раз' : 'Проверить'}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={onOpenStudio}>
                  В студию <ArrowUpRight size={15} />
                </button>
              </footer>
            </article>
          );
        })}
      </div>
    </div>
  );
}
