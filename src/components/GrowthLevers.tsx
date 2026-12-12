import type { FinancialReport, LeverId } from '../contracts';
import { LEVER_ORDER } from '../contracts';
import { STUDIO_MECHANICS } from '../content/mechanics';
import { formatRub } from '../core/format';

interface GrowthLeversProps {
  report: FinancialReport;
  horizon: 'monthly' | 'annual';
  onToggleLever: (id: LeverId) => void;
}

export function GrowthLevers({ report, horizon, onToggleLever }: GrowthLeversProps) {
  return (
    <div className="levers-list" role="group" aria-label="Пять рычагов роста без рекламы и скидок">
      {LEVER_ORDER.map((id) => {
        const lever = report.levers[id];
        const mechanic = STUDIO_MECHANICS[lever.mechanicSlug];
        const isTop = report.topOpportunityId === id;
        const delta =
          horizon === 'annual' ? lever.twelveCohortDelta : lever.monthlyCohortDelta;
        const standalone =
          horizon === 'annual'
            ? lever.standaloneTwelveCohortDelta
            : lever.standaloneMonthlyDelta;

        return (
          <div
            key={id}
            className={`lever-card${isTop ? ' lever-card--top' : ''}${
              !lever.enabled || !lever.isApplicable ? ' lever-card--disabled' : ''
            }`}
          >
            <div className="lever-card__top">
              <label className="lever-toggle">
                <input
                  type="checkbox"
                  checked={lever.enabled && lever.isApplicable}
                  disabled={!lever.isApplicable}
                  onChange={() => onToggleLever(id)}
                />
                <div>
                  <p className="lever-card__title">{lever.title}</p>
                  <p className="lever-card__sub">
                    {!lever.isApplicable && lever.disabledReason
                      ? lever.disabledReason
                      : lever.subtitle}
                  </p>
                </div>
              </label>

              <span
                className={`lever-card__delta ${
                  !lever.enabled || !lever.isApplicable
                    ? ''
                    : delta >= 0
                      ? 'val-accent'
                      : 'val-loss'
                }`}
              >
                {lever.enabled && lever.isApplicable
                  ? formatRub(delta, { signed: true, approx: true })
                  : formatRub(standalone, { signed: true, approx: true })}
              </span>
            </div>

            <div className="lever-card__meta">
              <span>{lever.assumptionSummary}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {isTop && <span className="tag-pill tag-pill--accent">Точка роста № 1</span>}
                {lever.isOneTime && <span className="tag-pill">Разовая кампания</span>}
                <a
                  href={mechanic.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={mechanic.shortDesc}
                >
                  {mechanic.title} ↗
                </a>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
