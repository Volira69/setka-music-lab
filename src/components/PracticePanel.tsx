import { useEffect, useState } from 'react';
import { Check, CheckCircle2, ChevronDown, ChevronUp, CircleDashed, Lightbulb, ListChecks, Target, X } from 'lucide-react';
import type { StudioSnapshot } from '../types';
import { PRACTICE_TASKS } from '../music/tasks';
import { readStorage, writeStorage } from '../lib/storage';

interface PracticePanelProps {
  snapshot: StudioSnapshot;
  completed: string[];
  onComplete: (id: string) => void;
}

const COLLAPSE_KEY = 'setka.practicePanel.collapsed.v1';

/** Сворачиваемая панель практики справа в студии. */
export function PracticePanel({ snapshot, completed, onComplete }: PracticePanelProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => readStorage<boolean>(COLLAPSE_KEY, false) === true);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [newlyDone, setNewlyDone] = useState<string | null>(null);

  const doneCount = PRACTICE_TASKS.filter((task) => completed.includes(task.id)).length;

  // Когда паттерн меняется, старые результаты проверки больше не актуальны.
  useEffect(() => {
    setResults({});
    setNewlyDone(null);
  }, [snapshot]);

  const toggleCollapsed = () => {
    setCollapsed((previous) => {
      const next = !previous;
      writeStorage(COLLAPSE_KEY, next);
      return next;
    });
  };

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

  if (collapsed) {
    return (
      <aside className="practice-panel is-collapsed" aria-label="Практика" data-testid="practice-panel">
        <button
          type="button"
          className="practice-strip"
          onClick={toggleCollapsed}
          aria-expanded={false}
          data-testid="practice-collapse"
        >
          <ListChecks size={16} />
          <span className="practice-strip-title">Практика</span>
          <span className="practice-strip-count">
            {doneCount}/{PRACTICE_TASKS.length}
          </span>
          <span className="practice-strip-action">
            развернуть <ChevronDown size={15} />
          </span>
        </button>
      </aside>
    );
  }

  return (
    <aside className="practice-panel card" aria-label="Практика" data-testid="practice-panel">
      <header className="practice-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <ListChecks size={13} /> Практика
          </span>
          <h2>Задания для студии</h2>
          <p className="practice-progress">
            Выполнено <strong>{doneCount}</strong> из {PRACTICE_TASKS.length}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn icon-btn-dark practice-collapse"
          onClick={toggleCollapsed}
          aria-label="Свернуть практику"
          aria-expanded
          title="Свернуть панель"
          data-testid="practice-collapse"
        >
          <ChevronUp size={16} />
        </button>
      </header>
      <div className="practice-list">
        {PRACTICE_TASKS.map((task, index) => {
          const checked = task.id in results;
          const passed = results[task.id] === true;
          const failed = checked && !passed;
          const isCompleted = completed.includes(task.id);
          const justDone = newlyDone === task.id;
          return (
            <article
              key={task.id}
              className={`practice-task ${passed || justDone ? 'is-passed' : ''} ${failed ? 'is-failed' : ''} ${
                isCompleted ? 'is-done' : ''
              }`}
              data-testid={`studio-task-${task.id}`}
            >
              <header className="practice-task-head">
                <span className="task-num">{String(index + 1).padStart(2, '0')}</span>
                <div className="practice-task-title">
                  <h3>{task.title}</h3>
                  <span className="practice-task-level">{task.level}</span>
                </div>
                <span
                  className={`task-badge ${isCompleted ? 'is-done' : ''}`}
                  title={isCompleted ? 'Задание выполнено' : 'Ещё не выполнено'}
                  data-testid={`studio-task-badge-${task.id}`}
                >
                  {isCompleted ? <CheckCircle2 size={18} /> : <CircleDashed size={18} />}
                </span>
              </header>
              <p className="practice-task-desc">{task.description}</p>
              <div className="task-criterion">
                <Target size={13} />
                <span>{task.criterion}</span>
              </div>
              {(passed || justDone) && (
                <div className="task-result task-result-ok" role="status">
                  <Check size={15} />
                  <span>{justDone ? 'Готово! Галочка загорелась.' : 'Верно! В студии сейчас именно то, что нужно.'}</span>
                </div>
              )}
              {failed && (
                <div className="task-result task-result-fail" role="status">
                  <Lightbulb size={15} />
                  <span>
                    <strong>Пока не сходится.</strong> {task.hint}
                  </span>
                </div>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm practice-check"
                onClick={() => handleCheck(task.id)}
                data-testid={`studio-task-check-${task.id}`}
              >
                {passed ? <Check size={14} /> : failed ? <X size={14} /> : null}
                {checked ? 'Проверить ещё раз' : 'Проверить'}
              </button>
            </article>
          );
        })}
        <p className="practice-foot-note">Панель можно свернуть в полоску кнопкой со стрелкой — она не помешает собирать трек.</p>
      </div>
    </aside>
  );
}
