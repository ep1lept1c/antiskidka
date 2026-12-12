import type { FinancialReport, ScenarioAssumptions, ScenarioInputs } from '../contracts';
import { PARAM_BOUNDS } from '../contracts';
import { formatInt, formatPct, formatRub, ruPlural } from '../core/format';

interface ScenarioControlsProps {
  inputs: ScenarioInputs;
  report: FinancialReport;
  onUpdateField: <K extends keyof Omit<ScenarioInputs, 'niche' | 'assumptions' | 'enabledLevers'>>(
    key: K,
    value: ScenarioInputs[K],
  ) => void;
  onUpdateAssumption: <K extends keyof ScenarioAssumptions>(
    key: K,
    value: ScenarioAssumptions[K],
  ) => void;
  onResetPreset: () => void;
  onScrollToWaterfall: () => void;
}

const LOG_MIN = Math.log(PARAM_BOUNDS.avgCheck.min);
const LOG_MAX = Math.log(PARAM_BOUNDS.avgCheck.max);

function checkToLogPos(value: number): number {
  const clamped = Math.max(PARAM_BOUNDS.avgCheck.min, Math.min(PARAM_BOUNDS.avgCheck.max, value));
  return Math.round(((Math.log(clamped) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 1000);
}

function logPosToCheck(pos: number): number {
  const raw = Math.exp(LOG_MIN + (pos / 1000) * (LOG_MAX - LOG_MIN));
  if (raw >= 50_000) return Math.round(raw / 1000) * 1000;
  if (raw >= 5_000) return Math.round(raw / 500) * 500;
  if (raw >= 1_000) return Math.round(raw / 100) * 100;
  return Math.round(raw / 50) * 50;
}

export function ScenarioControls({
  inputs,
  report,
  onUpdateField,
  onUpdateAssumption,
  onResetPreset,
  onScrollToWaterfall,
}: ScenarioControlsProps) {
  const maxProportionalPct = Math.round(Math.max(0, 1 - inputs.marginRate) * 100);

  return (
    <section id="sec-inputs" className="section" aria-labelledby="inputs-title">
      <div className="container">
        <div className="section__header">
          <p className="eyebrow">02 — Ваши цифры</p>
          <h2 id="inputs-title" className="section__title">
            Шесть параметров, которые владелец знает по&nbsp;памяти
          </h2>
          <p className="section__lead">
            Двигайте ползунки или вводите числа вручную — пересчёт идёт мгновенно в&nbsp;браузере,
            без регистрации и&nbsp;передачи данных на&nbsp;сервер.
          </p>
        </div>

        <div className="controls-layout">
          <div>
            <div className="inputs-grid">
              {/* 1. New clients */}
              <div className="field-card">
                <div className="field-card__top">
                  <label htmlFor="inp-new-clients" className="field-card__label">
                    Новых клиентов в&nbsp;месяц
                  </label>
                  <div className="num-input-wrap">
                    <input
                      id="inp-new-clients"
                      type="number"
                      className="num-input num-input--sm"
                      min={PARAM_BOUNDS.newClients.min}
                      max={PARAM_BOUNDS.newClients.max}
                      step={5}
                      value={inputs.newClients}
                      onChange={(e) => onUpdateField('newClients', Number(e.target.value))}
                    />
                    <span className="num-input__unit">чел.</span>
                  </div>
                </div>
                <input
                  type="range"
                  className="slider"
                  aria-label="Новых клиентов в месяц"
                  aria-valuetext={`${formatInt(inputs.newClients)} ${ruPlural(inputs.newClients, 'клиент', 'клиента', 'клиентов')}`}
                  min={0}
                  max={600}
                  step={5}
                  value={Math.min(600, inputs.newClients)}
                  onChange={(e) => onUpdateField('newClients', Number(e.target.value))}
                />
                <p className="field-card__hint">
                  Платящие первичные клиенты за&nbsp;типичный месяц (можно ввести до&nbsp;5&nbsp;000).
                </p>
              </div>

              {/* 2. Average check (log slider + numeric) */}
              <div className="field-card">
                <div className="field-card__top">
                  <label htmlFor="inp-avg-check" className="field-card__label">
                    Средний чек до&nbsp;скидки
                  </label>
                  <div className="num-input-wrap">
                    <input
                      id="inp-avg-check"
                      type="number"
                      className="num-input"
                      min={PARAM_BOUNDS.avgCheck.min}
                      max={PARAM_BOUNDS.avgCheck.max}
                      step={100}
                      value={inputs.avgCheck}
                      onChange={(e) => onUpdateField('avgCheck', Number(e.target.value))}
                    />
                    <span className="num-input__unit">₽</span>
                  </div>
                </div>
                <input
                  type="range"
                  className="slider"
                  aria-label="Средний чек до скидки"
                  aria-valuetext={`${formatInt(inputs.avgCheck)} рублей`}
                  min={0}
                  max={1000}
                  step={5}
                  value={checkToLogPos(inputs.avgCheck)}
                  onChange={(e) => onUpdateField('avgCheck', logPosToCheck(Number(e.target.value)))}
                />
                <p className="field-card__hint">
                  Логарифмическая шкала от&nbsp;100&nbsp;₽ до&nbsp;300&nbsp;000&nbsp;₽ для любых ниш.
                </p>
              </div>

              {/* 3. Margin */}
              <div className="field-card">
                <div className="field-card__top">
                  <label htmlFor="inp-margin" className="field-card__label">
                    Маржинальность с&nbsp;визита
                  </label>
                  <div className="num-input-wrap">
                    <input
                      id="inp-margin"
                      type="number"
                      className="num-input num-input--sm"
                      min={5}
                      max={95}
                      step={1}
                      value={Math.round(inputs.marginRate * 100)}
                      onChange={(e) => onUpdateField('marginRate', Number(e.target.value) / 100)}
                    />
                    <span className="num-input__unit">%</span>
                  </div>
                </div>
                <input
                  type="range"
                  className="slider"
                  aria-label="Маржинальность с визита"
                  aria-valuetext={`${Math.round(inputs.marginRate * 100)} процентов`}
                  min={5}
                  max={95}
                  step={1}
                  value={Math.round(inputs.marginRate * 100)}
                  onChange={(e) => onUpdateField('marginRate', Number(e.target.value) / 100)}
                />
                <p className="field-card__hint">
                  То, что остаётся с&nbsp;чека после расходников, себестоимости и&nbsp;сдельной части.
                </p>
              </div>

              {/* 4. Discount */}
              <div className="field-card">
                <div className="field-card__top">
                  <label htmlFor="inp-discount" className="field-card__label">
                    Текущая скидка
                  </label>
                  <div className="num-input-wrap">
                    <input
                      id="inp-discount"
                      type="number"
                      className="num-input num-input--sm"
                      min={0}
                      max={50}
                      step={1}
                      value={Math.round(inputs.discountRate * 100)}
                      onChange={(e) => onUpdateField('discountRate', Number(e.target.value) / 100)}
                    />
                    <span className="num-input__unit">%</span>
                  </div>
                </div>
                <input
                  type="range"
                  className="slider"
                  aria-label="Текущая скидка"
                  aria-valuetext={`${Math.round(inputs.discountRate * 100)} процентов`}
                  min={0}
                  max={50}
                  step={1}
                  value={Math.round(inputs.discountRate * 100)}
                  onChange={(e) => onUpdateField('discountRate', Number(e.target.value) / 100)}
                />
                <p className="field-card__hint">
                  Размер акции на&nbsp;первый визит или по&nbsp;дисконтной карте.
                </p>
              </div>

              {/* 5. Repeat rate */}
              <div className="field-card">
                <div className="field-card__top">
                  <label htmlFor="inp-repeat" className="field-card__label">
                    Возврат после 1-го визита
                  </label>
                  <div className="num-input-wrap">
                    <input
                      id="inp-repeat"
                      type="number"
                      className="num-input num-input--sm"
                      min={0}
                      max={95}
                      step={1}
                      value={Math.round(inputs.repeatRate * 100)}
                      onChange={(e) => onUpdateField('repeatRate', Number(e.target.value) / 100)}
                    />
                    <span className="num-input__unit">%</span>
                  </div>
                </div>
                <input
                  type="range"
                  className="slider"
                  aria-label="Возврат после первого визита"
                  aria-valuetext={`${Math.round(inputs.repeatRate * 100)} процентов`}
                  min={0}
                  max={95}
                  step={1}
                  value={Math.round(inputs.repeatRate * 100)}
                  onChange={(e) => onUpdateField('repeatRate', Number(e.target.value) / 100)}
                />
                <p className="field-card__hint">
                  Какая доля новых клиентов приходит на&nbsp;повторный визит по&nbsp;полной цене.
                </p>
              </div>

              {/* 6. Dormant base */}
              <div className="field-card">
                <div className="field-card__top">
                  <label htmlFor="inp-dormant" className="field-card__label">
                    Спящая база в&nbsp;CRM
                  </label>
                  <div className="num-input-wrap">
                    <input
                      id="inp-dormant"
                      type="number"
                      className="num-input num-input--sm"
                      min={PARAM_BOUNDS.dormantBase.min}
                      max={PARAM_BOUNDS.dormantBase.max}
                      step={50}
                      value={inputs.dormantBase}
                      onChange={(e) => onUpdateField('dormantBase', Number(e.target.value))}
                    />
                    <span className="num-input__unit">чел.</span>
                  </div>
                </div>
                <input
                  type="range"
                  className="slider"
                  aria-label="Спящая база клиентов"
                  aria-valuetext={`${formatInt(inputs.dormantBase)} контактов`}
                  min={0}
                  max={5000}
                  step={50}
                  value={Math.min(5000, inputs.dormantBase)}
                  onChange={(e) => onUpdateField('dormantBase', Number(e.target.value))}
                />
                <p className="field-card__hint">
                  Клиенты с&nbsp;контактом, которые не&nbsp;были 60+&nbsp;дней (считаем разовым касанием).
                </p>
              </div>
            </div>

            {/* Calibration line */}
            <div className="calibration-bar">
              <span>
                Проверка реалистичности: модель видит выручку от&nbsp;этой когорты около{' '}
                <strong>{formatRub(report.estimatedMonthlyRevenue, { approx: true })}/мес</strong>.
                Похоже на&nbsp;ваш масштаб?
              </span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={onResetPreset}>
                Сбросить к ориентиру ниши
              </button>
            </div>

            {/* Assumptions drawer */}
            <details className="assumptions-drawer">
              <summary className="assumptions-drawer__summary">
                <span>Уточнить расчёт: доля мастера, себестоимость подарка и&nbsp;допущения</span>
                <span className="tag-pill">Редактируемо</span>
              </summary>
              <div className="assumptions-drawer__body">
                <div className="assumptions-grid">
                  <div className="assumption-item">
                    <div className="assumption-item__row">
                      <label htmlFor="assump-gift" className="assumption-item__label">
                        Себестоимость подарка (материалы + работа)
                      </label>
                      <div className="num-input-wrap">
                        <input
                          id="assump-gift"
                          type="number"
                          className="num-input num-input--sm"
                          min={0}
                          max={50000}
                          step={20}
                          value={inputs.assumptions.giftCost}
                          onChange={(e) => onUpdateAssumption('giftCost', Number(e.target.value))}
                        />
                        <span className="num-input__unit">₽</span>
                      </div>
                    </div>
                  </div>

                  <div className="assumption-item">
                    <div className="assumption-item__row">
                      <label htmlFor="assump-q" className="assumption-item__label">
                        Доля новых клиентов со&nbsp;скидкой
                      </label>
                      <div className="num-input-wrap">
                        <input
                          id="assump-q"
                          type="number"
                          className="num-input num-input--sm"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round(inputs.assumptions.discountShare * 100)}
                          onChange={(e) =>
                            onUpdateAssumption('discountShare', Number(e.target.value) / 100)
                          }
                        />
                        <span className="num-input__unit">%</span>
                      </div>
                    </div>
                  </div>

                  <div className="assumption-item">
                    <div className="assumption-item__row">
                      <label htmlFor="assump-s" className="assumption-item__label">
                        Доля расходов от&nbsp;суммы чека (%&nbsp;мастера, эквайринг)
                      </label>
                      <div className="num-input-wrap">
                        <input
                          id="assump-s"
                          type="number"
                          className="num-input num-input--sm"
                          min={0}
                          max={maxProportionalPct}
                          step={5}
                          value={Math.round(report.perVisit.effectiveProportionalShare * 100)}
                          onChange={(e) =>
                            onUpdateAssumption(
                              'proportionalCostShare',
                              Number(e.target.value) / 100,
                            )
                          }
                        />
                        <span className="num-input__unit">%</span>
                      </div>
                    </div>
                    <p className="assumption-item__note">
                      Если мастер получает % с&nbsp;учётом скидки, часть скидки он разделяет с&nbsp;вами
                      (макс. {maxProportionalPct}&nbsp;%).
                    </p>
                  </div>

                  <div className="assumption-item">
                    <div className="assumption-item__row">
                      <label htmlFor="assump-fixed" className="assumption-item__label">
                        Постоянные расходы/мес (необязательно)
                      </label>
                      <div className="num-input-wrap">
                        <input
                          id="assump-fixed"
                          type="number"
                          className="num-input"
                          min={0}
                          max={50000000}
                          step={10000}
                          placeholder="—"
                          value={inputs.assumptions.fixedCostsMonthly ?? ''}
                          onChange={(e) =>
                            onUpdateAssumption(
                              'fixedCostsMonthly',
                              e.target.value === '' ? null : Number(e.target.value),
                            )
                          }
                        />
                        <span className="num-input__unit">₽</span>
                      </div>
                    </div>
                    <p className="assumption-item__note">
                      При заполнении покажем операционный результат до&nbsp;налогов.
                    </p>
                  </div>

                  <div className="assumption-item">
                    <div className="assumption-item__row">
                      <label htmlFor="assump-wr" className="assumption-item__label">
                        Прирост возврата от&nbsp;Welcome-касания
                      </label>
                      <div className="num-input-wrap">
                        <input
                          id="assump-wr"
                          type="number"
                          className="num-input num-input--sm"
                          min={0}
                          max={50}
                          step={1}
                          value={Math.round(inputs.assumptions.welcomeDeltaRepeat * 100)}
                          onChange={(e) =>
                            onUpdateAssumption('welcomeDeltaRepeat', Number(e.target.value) / 100)
                          }
                        />
                        <span className="num-input__unit">п.п.</span>
                      </div>
                    </div>
                  </div>

                  <div className="assumption-item">
                    <div className="assumption-item__row">
                      <label htmlFor="assump-ua" className="assumption-item__label">
                        Доля чеков с&nbsp;допродажей / комплексом
                      </label>
                      <div className="num-input-wrap">
                        <input
                          id="assump-ua"
                          type="number"
                          className="num-input num-input--sm"
                          min={0}
                          max={100}
                          step={2}
                          value={Math.round(inputs.assumptions.upsellAttachRate * 100)}
                          onChange={(e) =>
                            onUpdateAssumption('upsellAttachRate', Number(e.target.value) / 100)
                          }
                        />
                        <span className="num-input__unit">%</span>
                      </div>
                    </div>
                  </div>

                  <div className="assumption-item">
                    <div className="assumption-item__row">
                      <label htmlFor="assump-rz" className="assumption-item__label">
                        Отклик спящей базы (разовая кампания)
                      </label>
                      <div className="num-input-wrap">
                        <input
                          id="assump-rz"
                          type="number"
                          className="num-input num-input--sm"
                          min={0}
                          max={50}
                          step={1}
                          value={Math.round(inputs.assumptions.reactivationRate * 100)}
                          onChange={(e) =>
                            onUpdateAssumption('reactivationRate', Number(e.target.value) / 100)
                          }
                        />
                        <span className="num-input__unit">%</span>
                      </div>
                    </div>
                  </div>

                  <div className="assumption-item">
                    <div className="assumption-item__row">
                      <label htmlFor="assump-rf" className="assumption-item__label">
                        Новых клиентов по&nbsp;сарафану на&nbsp;100 клиентов
                      </label>
                      <div className="num-input-wrap">
                        <input
                          id="assump-rf"
                          type="number"
                          className="num-input num-input--sm"
                          min={0}
                          max={50}
                          step={1}
                          value={Math.round(inputs.assumptions.referralRate * 100)}
                          onChange={(e) =>
                            onUpdateAssumption('referralRate', Number(e.target.value) / 100)
                          }
                        />
                        <span className="num-input__unit">чел.</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </details>
          </div>

          {/* Sticky Right Summary Rail (Desktop) */}
          <aside className="sticky-rail" aria-label="Сводка расчёта">
            <p className="sticky-rail__title">Сейчас → с механиками</p>
            <div className="sticky-rail__row">
              <span>Базовый доход когорты</span>
              <strong className="tnum">
                {formatRub(report.baselineMonthlyContribution, { approx: true })}
              </strong>
            </div>
            <div className="sticky-rail__row">
              <span>С включёнными рычагами</span>
              <strong className="tnum">
                {formatRub(report.projectedMonthlyContribution, { approx: true })}
              </strong>
            </div>
            {report.operatingProfit && (
              <div className="sticky-rail__row">
                <span>После постоянных расходов</span>
                <strong
                  className={`tnum ${
                    report.operatingProfit.projectedMonthly >= 0 ? 'val-accent' : 'val-loss'
                  }`}
                >
                  {report.operatingProfit.turnsPositive
                    ? `Выход в плюс (${formatRub(report.operatingProfit.projectedMonthly, { approx: true })})`
                    : formatRub(report.operatingProfit.projectedMonthly, { approx: true })}
                </strong>
              </div>
            )}

            <p className="sticky-rail__big">
              {formatRub(report.totalFirstCohortDelta, { signed: true, approx: true })}
            </p>
            <p className="sticky-rail__sub tnum">
              первая когорта{' '}
              {report.monthlyDeltaPct !== null &&
                `(${formatPct(report.monthlyDeltaPct, { signed: true, decimals: 0 })})`}
              <br />
              За 12 когорт:{' '}
              <strong>
                {formatRub(report.totalTwelveCohortDelta, {
                  signed: true,
                  approx: true,
                  compact: true,
                })}
              </strong>
            </p>

            <button
              type="button"
              className="btn btn--secondary"
              style={{ width: '100%' }}
              onClick={onScrollToWaterfall}
            >
              Посмотреть разбор по рычагам ↓
            </button>
          </aside>
        </div>
      </div>
    </section>
  );
}
