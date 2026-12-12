import { useState } from 'react';
import type { FinancialReport, NichePreset, ScenarioInputs } from '../contracts';
import { formatPct, formatRub } from '../core/format';
import { copyTextWithFallback } from '../export/share';

interface DiscountReceiptProps {
  inputs: ScenarioInputs;
  report: FinancialReport;
  preset: NichePreset;
  onApplyGiftRewrite: (giftCost: number, perceivedValue: number) => void;
}

export function DiscountReceipt({
  inputs,
  report,
  preset,
  onApplyGiftRewrite,
}: DiscountReceiptProps) {
  const [selectedRewriteIdx, setSelectedRewriteIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { perVisit } = report;
  const price = inputs.avgCheck;
  const discountedPrice = price * (1 - inputs.discountRate);
  const fullVarCost = Math.max(0, price - perVisit.fullContribution);
  const discVarCost = Math.max(0, discountedPrice - perVisit.discountedContribution);
  const giftVarCost = fullVarCost + inputs.assumptions.giftCost;

  // Margin bar widths (% of full check)
  const costPct = Math.max(0, Math.min(100, (1 - inputs.marginRate) * 100));
  const marginPct = Math.max(0, Math.min(100 - costPct, inputs.marginRate * 100));
  const bitePct =
    price > 0 ? Math.max(0, Math.min(marginPct, (perVisit.discountLoss / price) * 100)) : 0;
  const remainMarginPct = Math.max(0, marginPct - bitePct);

  const rewrites = preset.rewrites;
  const safeIdx = selectedRewriteIdx < rewrites.length ? selectedRewriteIdx : 0;
  const activeRewrite = rewrites[safeIdx];

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    }
  };

  return (
    <section id="sec-receipt" className="section" aria-labelledby="receipt-title">
      <div className="container">
        <div className="section__header">
          <p className="eyebrow">03 — Скидка против подарка</p>
          <h2 id="receipt-title" className="section__title">
            Один чек под рентгеном: куда уходит маржа
          </h2>
          <p className="section__lead">
            Скидка всегда вычитается из&nbsp;вашей маржи, а&nbsp;не&nbsp;из&nbsp;себестоимости.
            Комплимент стоит в&nbsp;разы дешевле, но&nbsp;клиент ощущает его ценнее.
          </p>
        </div>

        <div className="receipt-card">
          {/* Hand-rolled SVG Margin Bar with Hatched Discount Bite */}
          <div className="margin-bar-block">
            <svg
              viewBox="0 0 800 44"
              width="100%"
              height="44"
              role="img"
              aria-label={`Структура чека ${formatRub(price)}: переменные расходы, оставшаяся маржа и доля маржи, съеденная скидкой`}
            >
              <defs>
                <pattern
                  id="discount-hatch"
                  width="8"
                  height="8"
                  patternTransform="rotate(45 0 0)"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="8" height="8" fill="#e0603f" fillOpacity="0.28" />
                  <line x1="0" y1="0" x2="0" y2="8" stroke="#e0603f" strokeWidth="3" />
                </pattern>
              </defs>
              {/* Variable costs */}
              <rect
                x="0"
                y="6"
                width={(costPct / 100) * 800}
                height="32"
                rx="4"
                fill="rgba(255,246,236,0.10)"
              />
              {/* Surviving margin */}
              <rect
                x={(costPct / 100) * 800}
                y="6"
                width={(remainMarginPct / 100) * 800}
                height="32"
                fill="#ff7900"
              />
              {/* Discount bite overlaid on margin */}
              {bitePct > 0 && (
                <rect
                  x={((costPct + remainMarginPct) / 100) * 800}
                  y="6"
                  width={(bitePct / 100) * 800}
                  height="32"
                  fill="url(#discount-hatch)"
                  stroke="#e0603f"
                  strokeWidth="1.5"
                />
              )}
            </svg>
            <div className="margin-bar-legend tnum">
              <span>
                <span className="legend-dot" style={{ background: 'rgba(255,246,236,0.16)' }} />
                Переменные расходы ({Math.round(costPct)}&nbsp;%)
              </span>
              <span>
                <span className="legend-dot" style={{ background: '#ff7900' }} />
                Остаётся с визита ({formatRub(Math.max(0, perVisit.discountedContribution))})
              </span>
              {perVisit.discountLoss > 0 && (
                <span>
                  <span className="legend-dot" style={{ background: '#e0603f' }} />
                  Съедает скидка ({formatRub(perVisit.discountLoss)})
                </span>
              )}
            </div>
          </div>

          {/* Receipt Table */}
          <div className="receipt-table-wrap">
            <table className="receipt-table">
              <thead>
                <tr>
                  <th scope="col">Показатель на 1 визит</th>
                  <th scope="col">Полная цена</th>
                  <th scope="col">Скидка {Math.round(inputs.discountRate * 100)}&nbsp;%</th>
                  <th scope="col">Комплимент</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Клиент платит</td>
                  <td>{formatRub(price)}</td>
                  <td>{formatRub(discountedPrice)}</td>
                  <td>{formatRub(price)}</td>
                </tr>
                <tr>
                  <td>Переменные расходы и&nbsp;подарок</td>
                  <td>{formatRub(fullVarCost)}</td>
                  <td>{formatRub(discVarCost)}</td>
                  <td>{formatRub(giftVarCost)}</td>
                </tr>
                <tr className="receipt-row--total">
                  <td>Остаётся с&nbsp;визита (маржинальный доход)</td>
                  <td>{formatRub(perVisit.fullContribution)}</td>
                  <td className="val-loss">{formatRub(perVisit.discountedContribution)}</td>
                  <td className="val-accent">{formatRub(perVisit.giftContribution)}</td>
                </tr>
                <tr>
                  <td>Доля потерянной маржи с&nbsp;чека</td>
                  <td>0&nbsp;%</td>
                  <td className="val-loss">{formatPct(perVisit.lossShare, { decimals: 1 })}</td>
                  <td className="val-accent">
                    {formatPct(perVisit.giftLossShare, { decimals: 1 })}
                  </td>
                </tr>
                <tr>
                  <td>Нужно больше визитов, чтобы выйти в&nbsp;ноль</td>
                  <td>0&nbsp;%</td>
                  <td className="val-loss">
                    {perVisit.discountMakesLoss
                      ? 'Не отбить'
                      : formatPct(perVisit.requiredVolumeLift, {
                          signed: true,
                          decimals: 0,
                          capAt1000: true,
                        })}
                  </td>
                  <td className="val-accent">
                    {perVisit.giftRequiredVolumeLift === null
                      ? 'В минус'
                      : formatPct(perVisit.giftRequiredVolumeLift, {
                          signed: true,
                          decimals: 0,
                          capAt1000: true,
                        })}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {perVisit.discountMakesLoss && (
            <div className="duel-callout" role="alert">
              Каждый чек со&nbsp;скидкой уходит в&nbsp;ноль или минус. Увеличение объёма продаж
              не&nbsp;окупит такую скидку — каждый дополнительный клиент только увеличивает убыток.
            </div>
          )}

          {!perVisit.discountMakesLoss && perVisit.giftMoreExpensiveThanDiscount && (
            <div className="duel-callout" role="status">
              Сейчас себестоимость подарка ({formatRub(inputs.assumptions.giftCost)}) выше потери от
              скидки ({formatRub(perVisit.discountLoss)}). Выберите комплимент дешевле или снизьте
              себестоимость в&nbsp;«Уточнить расчёт».
            </div>
          )}

          {/* Feature A: «Переписать скидку» Converter */}
          {activeRewrite && (
            <div className="rewriter-box">
              <p className="eyebrow">Конвертер «Переписать скидку»</p>
              <h3 className="rewriter-box__title">
                Замените «−{Math.round(inputs.discountRate * 100)}&nbsp;%» на&nbsp;готовое
                предложение для ниши «{preset.shortName}»
              </h3>
              <p className="section__lead">
                Выберите привычную акцию — получите конкретный комплимент с&nbsp;высокой
                воспринимаемой ценностью и&nbsp;готовые фразы на&nbsp;завтра.
              </p>

              <div className="rewriter-tabs" role="tablist" aria-label="Сценарий замены скидки">
                {rewrites.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === safeIdx}
                    className={`niche-chip${idx === safeIdx ? ' niche-chip--active' : ''}`}
                    onClick={() => {
                      setSelectedRewriteIdx(idx);
                      onApplyGiftRewrite(item.giftCost, item.perceivedValue);
                    }}
                  >
                    {item.promoLabel} → {item.giftTitle}
                  </button>
                ))}
              </div>

              <div className="calibration-bar" style={{ marginTop: 0, marginBottom: 18 }}>
                <span>
                  Комплимент <strong>«{activeRewrite.giftTitle}»</strong>: ваша себестоимость ≈{' '}
                  <strong>{formatRub(activeRewrite.giftCost)}</strong>, а&nbsp;ценность в&nbsp;глазах
                  клиента ≈ <strong>{formatRub(activeRewrite.perceivedValue)}</strong>.
                </span>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() =>
                    onApplyGiftRewrite(activeRewrite.giftCost, activeRewrite.perceivedValue)
                  }
                >
                  Подставить себестоимость {formatRub(activeRewrite.giftCost)} в расчёт
                </button>
              </div>

              <div className="rewriter-grid">
                <div className="rewrite-pane">
                  <p className="rewrite-pane__label">Формулировка для клиента (сайт / чат)</p>
                  <p className="rewrite-pane__quote">{activeRewrite.clientWording}</p>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => handleCopy(`client-${activeRewrite.id}`, activeRewrite.clientWording)}
                  >
                    {copiedId === `client-${activeRewrite.id}` ? 'Скопировано' : 'Скопировать текст'}
                  </button>
                </div>

                <div className="rewrite-pane">
                  <p className="rewrite-pane__label">Фраза администратора при записи</p>
                  <p className="rewrite-pane__quote">{activeRewrite.adminPhrase}</p>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => handleCopy(`admin-${activeRewrite.id}`, activeRewrite.adminPhrase)}
                  >
                    {copiedId === `admin-${activeRewrite.id}` ? 'Скопировано' : 'Скопировать фразу'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
