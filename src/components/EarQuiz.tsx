import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Ear,
  Lightbulb,
  Play,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { engine } from '../audio/engine';
import { useEngineState } from '../audio/hooks';
import { readStorage, writeStorage } from '../lib/storage';
import {
  EAR_QUIZ_QUESTIONS,
  QUIZ_KIND_LABELS,
  type EarQuizKind,
} from '../music/earQuiz';

const BEST_KEY = 'setka.earQuiz.best.v1';

function loadBest(): number {
  const raw = readStorage<unknown>(BEST_KEY, 0);
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
}

function resultTitle(score: number, total: number): string {
  const share = score / total;
  if (share === 1) return 'Идеальный слух — как у звукорежиссёра!';
  if (share >= 0.7) return 'Хороший слух: ты уверенно слышишь разницу.';
  if (share >= 0.4) return 'Уже неплохо, но есть что подтянуть.';
  return 'Есть куда расти — переслушай примеры и попробуй ещё раз.';
}

/** Короткий тест «Угадай на слух»: жанр, звук и ошибка в миксе. */
export function EarQuiz() {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Array<number | null>>(() => EAR_QUIZ_QUESTIONS.map(() => null));
  const [finished, setFinished] = useState(false);
  const [best, setBest] = useState<number>(loadBest);

  const engineState = useEngineState();
  const isPlaying = engineState.playing && engineState.mode === 'loop' && engineState.sourceId === 'quiz';

  const total = EAR_QUIZ_QUESTIONS.length;
  const safeIndex = Math.min(index, total - 1);
  const question = EAR_QUIZ_QUESTIONS[safeIndex];
  const answer = answers[safeIndex];
  const answered = answer !== null;
  const isRight = answered && answer === question.correct;
  const correctCount = EAR_QUIZ_QUESTIONS.filter((item, itemIndex) => answers[itemIndex] === item.correct).length;

  const playExample = () => {
    if (isPlaying) {
      engine.stop();
      return;
    }
    void engine.playLoop(() => question.snapshot, {
      sourceId: 'quiz',
      maxSteps: question.steps,
      tail: 0.5,
    });
  };

  const handleSelect = (optionIndex: number) => {
    if (answered) return;
    engine.stop();
    setAnswers((previous) => previous.map((value, itemIndex) => (itemIndex === safeIndex ? optionIndex : value)));
  };

  const handleNext = () => {
    engine.stop();
    if (safeIndex + 1 >= total) {
      const score = EAR_QUIZ_QUESTIONS.filter((item, itemIndex) => answers[itemIndex] === item.correct).length;
      setBest((previous) => {
        const next = Math.max(previous, score);
        writeStorage(BEST_KEY, next);
        return next;
      });
      setFinished(true);
      return;
    }
    setIndex(safeIndex + 1);
  };

  const restart = () => {
    engine.stop();
    setAnswers(EAR_QUIZ_QUESTIONS.map(() => null));
    setIndex(0);
    setFinished(false);
  };

  const kinds: EarQuizKind[] = ['genre', 'instrument', 'mix'];

  return (
    <section className="ear-quiz card" aria-label="Угадай на слух" data-testid="ear-quiz">
      <header className="ear-quiz-head">
        <div>
          <span className="eyebrow eyebrow-muted">
            <Ear size={13} /> Угадай на слух
          </span>
          <h2>Проверь слух: жанр, звук и микс</h2>
          <p className="ear-quiz-lead">
            Короткий тест из {total} вопросов. Послушай пример и выбери ответ — сразу увидишь, верно ли, и почему.
          </p>
        </div>
        {!finished && (
          <div className="ear-quiz-progress" data-testid="quiz-progress">
            <span>
              Вопрос <strong>{safeIndex + 1}</strong> из {total}
            </span>
            <span>
              Верно: <strong>{correctCount}</strong>
            </span>
          </div>
        )}
      </header>

      {finished ? (
        <div className="ear-result" data-testid="quiz-result">
          <span className="ear-result-score">
            {correctCount} / {total}
          </span>
          <h3>{resultTitle(correctCount, total)}</h3>
          <div className="ear-breakdown">
            {kinds.map((kind) => {
              const items = EAR_QUIZ_QUESTIONS.map((item, itemIndex) => ({ item, given: answers[itemIndex] }))
                .filter(({ item }) => item.kind === kind);
              const right = items.filter(({ item, given }) => given === item.correct).length;
              return (
                <span key={kind} className={`ear-breakdown-chip kind-${kind}`}>
                  {QUIZ_KIND_LABELS[kind]}: <strong>{right}</strong> из {items.length}
                </span>
              );
            })}
          </div>
          <p className="ear-best">Лучший результат: {best} из {total}</p>
          <button type="button" className="btn btn-primary" onClick={restart} data-testid="quiz-restart">
            <RotateCcw size={16} /> Пройти ещё раз
          </button>
        </div>
      ) : (
        <div className="ear-quiz-body">
          <div className="ear-listen">
            <button
              type="button"
              className={`ear-play ${isPlaying ? 'is-playing' : ''}`}
              onClick={playExample}
              aria-pressed={isPlaying}
              data-testid="quiz-play"
            >
              {isPlaying ? <Square size={17} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
              <span>{isPlaying ? 'Стоп' : 'Слушать пример'}</span>
            </button>
            <span className={`ear-kind kind-${question.kind}`}>{QUIZ_KIND_LABELS[question.kind]}</span>
            <p className="ear-prompt">{question.prompt}</p>
            <small className="ear-hint">Пример играет 2 такта и останавливается сам. Слушай сколько нужно.</small>
          </div>

          <div className="ear-options" role="group" aria-label="Варианты ответа">
            {question.options.map((option, optionIndex) => {
              const isCorrectOption = optionIndex === question.correct;
              const isChosen = answer === optionIndex;
              const stateClass = answered
                ? isCorrectOption
                  ? 'is-correct'
                  : isChosen
                    ? 'is-wrong'
                    : 'is-dim'
                : '';
              return (
                <button
                  key={option}
                  type="button"
                  className={`ear-option ${stateClass}`}
                  onClick={() => handleSelect(optionIndex)}
                  disabled={answered}
                  data-testid={`quiz-option-${optionIndex}`}
                >
                  <span className="ear-option-letter">{String.fromCharCode(1040 + optionIndex)}</span>
                  <span className="ear-option-text">{option}</span>
                  {answered && isCorrectOption && <Check size={16} />}
                  {answered && isChosen && !isCorrectOption && <X size={16} />}
                </button>
              );
            })}
          </div>

          {answered && (
            <div className={`ear-feedback ${isRight ? 'is-correct' : 'is-wrong'}`} role="status" data-testid="quiz-feedback">
              {isRight ? <CheckCircle2 size={18} /> : <Lightbulb size={18} />}
              <span>
                <strong>{isRight ? 'Верно!' : 'Не угадал.'}</strong> {question.explanation}
              </span>
            </div>
          )}

          {answered && (
            <div className="ear-foot">
              <button type="button" className="btn btn-primary" onClick={handleNext} data-testid="quiz-next">
                {safeIndex + 1 >= total ? 'Показать результат' : 'Следующий вопрос'} <ArrowRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
