import { useState } from 'react';
import type { ChallengeQuestion } from '../contracts';
import { formatInt } from '../core/format';

interface ChallengeBannerProps {
  question: ChallengeQuestion;
  onStartOwn: () => void;
  onDismiss: () => void;
}

export function ChallengeBanner({
  question,
  onStartOwn,
  onDismiss,
}: ChallengeBannerProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const answered = picked !== null;
  const isCorrect = picked === question.correctVisits;

  return (
    <aside className="challenge-banner" aria-label="Финансовый вопрос от коллеги">
      <div className="container">
        <p className="challenge-banner__eyebrow">
          Вам переслали Антискидку&nbsp;— проверка интуиции за&nbsp;15&nbsp;секунд
        </p>
        <h2 className="challenge-banner__prompt">{question.prompt}</h2>

        <div className="challenge-options" role="group" aria-label="Варианты ответа">
          {question.options.map((opt) => {
            let cls = 'challenge-opt-btn';
            if (answered) {
              if (opt === question.correctVisits) {
                cls += ' challenge-opt-btn--correct';
              } else if (opt === picked) {
                cls += ' challenge-opt-btn--wrong';
              }
            }
            return (
              <button
                key={opt}
                type="button"
                className={cls}
                onClick={() => setPicked(opt)}
                aria-pressed={picked === opt}
              >
                {formatInt(opt)}
              </button>
            );
          })}
          {!answered && (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={onDismiss}
            >
              Скрыть вопрос
            </button>
          )}
        </div>

        {answered && (
          <div className="challenge-reveal">
            <p className="challenge-reveal__text">
              <strong>
                {isCorrect
                  ? 'Точно в цель!'
                  : `Правильный ответ\u00A0— ${formatInt(question.correctVisits)}.`}
              </strong>{' '}
              {question.revealText}
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn--primary" onClick={onStartOwn}>
                Посчитать для моего бизнеса ↓
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={onDismiss}>
                Скрыть
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
