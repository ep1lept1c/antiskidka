import type { FinancialReport, NicheId, NichePreset, ScenarioInputs } from '../contracts';
import { formatPct, formatRub } from '../core/format';

interface HeroProps {
  inputs: ScenarioInputs;
  report: FinancialReport;
  presets: readonly NichePreset[];
  isCustomEdited: boolean;
  onSelectNiche: (niche: NicheId) => void;
  onChangeDiscountPct: (pct: number) => void;
  onChangeMarginPct: (pct: number) => void;
  onScrollToInputs: () => void;
  onScrollToRetention: () => void;
}

export function Hero({
  inputs,
  report,
  presets,
  isCustomEdited,
  onSelectNiche,
  onChangeDiscountPct,
  onChangeMarginPct,
  onScrollToInputs,
  onScrollToRetention,
}: HeroProps) {
  const discountPct = Math.round(inputs.discountRate * 100);
  const marginPct = Math.round(inputs.marginRate * 100);
  const { perVisit } = report;

  const lossShareText = formatPct(perVisit.lossShare, { decimals: 0 });
  const liftText = formatPct(perVisit.requiredVolumeLift, {
    decimals: 0,
    capAt1000: true,
  });

  const activePreset = presets.find((p) => p.id === inputs.niche) ?? presets[0];

  return (
    <section className="section section--hero" aria-labelledby="hero-title">
      <div className="container">
        <div className="hero-grid">
          <div>
            <p className="eyebrow">01 — Реальная цена скидки</p>
            <h1 id="hero-title" className="hero-sentence">
              Скидка{' '}
              <span className="hero-inline-chip">
                <input
                  type="number"
                  className="hero-inline-input"
                  aria-label="Процент скидки"
                  min={0}
                  max={50}
                  step={1}
                  value={discountPct}
                  onChange={(e) => onChangeDiscountPct(Number(e.target.value))}
                />
                <span>%</span>
              </span>{' '}
              при марже{' '}
              <span className="hero-inline-chip">
                <input
                  type="number"
                  className="hero-inline-input"
                  aria-label="Маржинальность в процентах"
                  min={5}
                  max={95}
                  step={1}
                  value={marginPct}
                  onChange={(e) => onChangeMarginPct(Number(e.target.value))}
                />
                <span>%</span>
              </span>{' '}
              {inputs.discountRate === 0 ? (
                <>
                  сохраняет <span className="hero-emphasis-accent">100&nbsp;%</span> маржинального
                  дохода с&nbsp;визита.
                </>
              ) : perVisit.discountMakesLoss ? (
                <>
                  уводит каждый чек со&nbsp;скидкой{' '}
                  <span className="hero-emphasis-loss">в&nbsp;минус</span> — объёмом её
                  не&nbsp;отбить.
                </>
              ) : (
                <>
                  забирает <span className="hero-emphasis-loss">{lossShareText}</span>{' '}
                  маржинального дохода с&nbsp;визита — чтобы отбить, нужно на{' '}
                  <span className="hero-emphasis-accent">{liftText}</span> больше клиентов.
                </>
              )}
            </h1>

            <p className="hero-subnote">
              Нажмите на цифры прямо в&nbsp;заголовке или выберите нишу ниже.{' '}
              {isCustomEdited
                ? 'Считаем по вашим цифрам.'
                : `Сейчас подставлен ориентир для ниши «${activePreset?.name ?? 'Салон красоты'}» (пример, не статистика).`}
            </p>

            <div className="niche-strip" role="group" aria-label="Выбор ниши бизнеса">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`niche-chip${preset.id === inputs.niche ? ' niche-chip--active' : ''}`}
                  aria-pressed={preset.id === inputs.niche}
                  onClick={() => onSelectNiche(preset.id)}
                >
                  {preset.shortName}
                </button>
              ))}
            </div>

            <div className="hero-actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={onScrollToInputs}
              >
                Подставить мои цифры ↓
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={onScrollToRetention}
              >
                А если часть клиентов уйдёт?
              </button>
            </div>
          </div>

          <aside className="hero-ledger" aria-label="Ключевые показатели сценария">
            <span className="hero-ledger__badge">
              {isCustomEdited ? 'Ваши цифры' : 'Ориентир ниши'}
            </span>

            <div className="ledger-metric">
              <p className="ledger-metric__label">Уходит на скидки за 12 когорт</p>
              <p className="ledger-metric__value ledger-metric__value--loss">
                {formatRub(report.annualDiscountDrain, { approx: true, compact: true })}
              </p>
              <p className="ledger-metric__meta tnum">
                ≈&nbsp;{formatRub(report.monthlyDiscountDrain, { approx: true })}/мес из
                маржинального дохода
              </p>
            </div>

            <div className="ledger-metric">
              <p className="ledger-metric__label">Потенциал 5 механик без рекламы и скидок</p>
              <p className="ledger-metric__value ledger-metric__value--accent">
                {formatRub(report.totalTwelveCohortDelta, {
                  signed: true,
                  approx: true,
                  compact: true,
                })}
              </p>
              <p className="ledger-metric__meta tnum">
                за&nbsp;12 когорт (разовый возврат базы учтён один раз)
              </p>
            </div>

            <div className="ledger-metric">
              <p className="ledger-metric__label">Главная точка роста прямо сейчас</p>
              <p className="ledger-metric__meta">
                <strong>
                  {report.topOpportunityId
                    ? report.levers[report.topOpportunityId].title
                    : 'Сначала проверьте себестоимость и маржу'}
                </strong>
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
