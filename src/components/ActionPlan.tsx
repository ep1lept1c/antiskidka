import { useState } from 'react';
import type { ActionKit } from '../contracts';
import { STUDIO_MECHANICS } from '../content/mechanics';
import { copyTextWithFallback } from '../export/share';

interface ActionPlanProps {
  kit: ActionKit;
}

export function ActionPlan({ kit }: ActionPlanProps) {
  const [openDayIdx, setOpenDayIdx] = useState<number>(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    }
  };

  return (
    <section id="sec-plan" className="section" aria-labelledby="plan-title">
      <div className="container">
        <div className="section__header">
          <p className="eyebrow">06&nbsp;— План эксперимента и&nbsp;скрипты</p>
          <h2 id="plan-title" className="section__title">
            {kit.focusHeadline}
          </h2>
          <p className="section__lead">
            Порядок шагов подстроен под вашу главную точку роста. Скрипты адаптированы под выбранную
            нишу&nbsp;— копируйте и&nbsp;тестируйте уже завтра.
          </p>
        </div>

        <div className="plan-grid">
          {/* 7-Day Editorial Accordion */}
          <div>
            <p className="eyebrow" style={{ marginBottom: 14 }}>
              Эксперимент на 7 дней
            </p>
            <div className="days-list">
              {kit.days.map((day, idx) => {
                const isOpen = openDayIdx === idx;
                return (
                  <div key={day.dayLabel} className="day-item">
                    <button
                      type="button"
                      className="day-item__btn"
                      aria-expanded={isOpen}
                      onClick={() => setOpenDayIdx(isOpen ? -1 : idx)}
                    >
                      <span className="day-item__left">
                        <span className="day-item__num">{day.dayLabel}</span>
                        <span className="day-item__title">{day.title}</span>
                      </span>
                      <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                        {isOpen ? '−' : '+'}
                      </span>
                    </button>
                    <div
                      className={`day-item__body${isOpen ? '' : ' day-item__body--collapsed'}`}
                    >
                      <p style={{ margin: 0 }}>{day.detail}</p>
                      <p className="day-item__deliverable">
                        <strong>Результат шага:</strong> {day.deliverable}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5 Ready-to-Send Scripts */}
          <div>
            <p className="eyebrow" style={{ marginBottom: 14 }}>
              5 готовых скриптов под вашу нишу
            </p>
            <div className="scripts-stack">
              {kit.scripts.map((script) => {
                const mechanic = STUDIO_MECHANICS[script.mechanicSlug];
                const isCopied = copiedId === script.id;
                return (
                  <article key={script.id} className="script-card">
                    <div className="script-card__top">
                      <div>
                        <h3 className="script-card__title">{script.title}</h3>
                        <p className="script-card__channel">
                          {script.channel} · {script.context}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => handleCopy(script.id, script.text)}
                      >
                        {isCopied ? 'Скопировано' : 'Скопировать'}
                      </button>
                    </div>
                    <p className="script-card__text">{script.text}</p>
                    <div className="script-card__footer">
                      <span>Связанная механика студии:</span>
                      <a href={mechanic.url} target="_blank" rel="noopener noreferrer">
                        {mechanic.title} ↗
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
