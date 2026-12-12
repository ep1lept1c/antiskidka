import type { FinancialReport, ScenarioInputs } from '../contracts';
import { formatInt, formatRub, ruPlural } from '../core/format';

interface RetentionTestProps {
  inputs: ScenarioInputs;
  report: FinancialReport;
  onChangeRetentionShare: (share: number) => void;
}

function formatExpectedClients(val: number): string {
  const rounded = Math.round(val);
  if (Math.abs(val - rounded) <= 1e-6) return formatInt(rounded);
  return `≈\u00A0${val.toFixed(1).replace('.', ',')}`;
}

export function RetentionTest({
  inputs,
  report,
  onChangeRetentionShare,
}: RetentionTestProps) {
  const { retention } = report;
  const hasPromoFlow = retention.expectedAffectedClients > 0;
  const totalDisc = retention.discountedClientsCount;
  const isIntegerCohort =
    totalDisc > 0 && Math.abs(retention.expectedAffectedClients - totalDisc) <= 1e-6;
  const retentionPct = Math.round(inputs.assumptions.retentionShare * 100);

  const renderHeadline = () => {
    if (!hasPromoFlow) {
      return 'Сейчас скидка не применяется к входящему потоку.';
    }
    if (retention.reducesLossOnly) {
      return 'Оба варианта сейчас убыточны, но комплимент сокращает убыток с каждого визита.';
    }
    if (retention.alwaysProfitable) {
      return 'Подарок выгоднее при любом удержании\u00A0— скидка уже уводит визит в\u00A0ноль или минус.';
    }
    if (retention.impossibleToBreakEven || retention.minRetainedClients === null) {
      return 'При текущей себестоимости подарка даже 100 % удержания не окупит замену скидки.';
    }
    if (!isIntegerCohort) {
      return `Достаточно сохранить не менее ${Math.ceil(Number(((retention.thresholdRatio ?? 0) * 100).toPrecision(14)))} % клиентов по акции.`;
    }
    return `Достаточно сохранить ${formatInt(retention.minRetainedClients)} из ${formatInt(totalDisc)} ${ruPlural(totalDisc, 'клиента', 'клиентов', 'клиентов')}.`;
  };

  const renderSubtitle = () => {
    if (!hasPromoFlow) {
      return 'Укажите ненулевую скидку, долю клиентов по акции и поток новых клиентов, чтобы проверить порог удержания.';
    }
    if (retention.reducesLossOnly) {
      return 'Скидка даёт больший убыток на каждом визите, чем подарок. Для выхода в плюс сначала проверьте цену и маржинальность услуги.';
    }
    if (
      retention.impossibleToBreakEven ||
      retention.minRetainedClients === null ||
      retention.maxAcceptableDropClients === null ||
      !isIntegerCohort
    ) {
      return 'Порог учитывает не только первый визит, но и ожидаемый повторный визит по полной цене при вашей текущей возвращаемости.';
    }
    const drop = retention.maxAcceptableDropClients;
    return `Даже если ${formatInt(drop)} ${ruPlural(drop, 'человек откажется', 'человека откажутся', 'человек откажутся')} от записи после отмены скидки, подарок вместо скидки сохранит как минимум прежний маржинальный доход (с учётом повторного визита по полной цене).`;
  };

  // Discrete client count when cohort is a clean integer (<= 500) so slider, label, and boundary cards match identically!
  const useDiscreteSlider = isIntegerCohort && totalDisc <= 500;
  const exactExpectedRetained = retention.expectedRetainedClients;
  const isCurrentRetainedExactInt =
    Math.abs(exactExpectedRetained - Math.round(exactExpectedRetained)) <= 1e-6;

  return (
    <section id="sec-retention" className="section" aria-labelledby="retention-title">
      <div className="container">
        <div className="section__header">
          <p className="eyebrow">04&nbsp;— Главный страх владельца</p>
          <h2 id="retention-title" className="section__title">
            «А если мы уберём скидку и&nbsp;часть клиентов уйдёт?»
          </h2>
          <p className="section__lead">
            Проверьте точный порог безубыточности: сдвиньте ползунок и&nbsp;посмотрите, какую долю
            отказавшихся бизнес спокойно переварит без потери дохода.
          </p>
        </div>

        <div className="retention-panel">
          <h3 className="retention-headline lnum">{renderHeadline()}</h3>
          <p className="retention-sub">{renderSubtitle()}</p>

          {hasPromoFlow && (
            <>
              <div className="retention-slider-box">
                <div className="retention-slider-header">
                  <div>
                    <label htmlFor="inp-retention" className="field-card__label">
                      Если останется{' '}
                      <strong className="tnum">
                        {formatExpectedClients(exactExpectedRetained)} из{' '}
                        {formatExpectedClients(retention.expectedAffectedClients)}
                      </strong>{' '}
                      клиентов ({retentionPct}&nbsp;%)
                      {!isCurrentRetainedExactInt ? ' · ожидаемо' : ''}
                    </label>
                  </div>
                  <div
                    className={`retention-live-delta ${
                      retention.deltaAtCurrentRetention >= 0 ? 'val-accent' : 'val-loss'
                    }`}
                  >
                    {formatRub(retention.deltaAtCurrentRetention, { signed: true })}
                    <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--text-muted)' }}>
                      {' '}
                      / когорта
                    </span>
                  </div>
                </div>

                {useDiscreteSlider ? (
                  <input
                    id="inp-retention"
                    type="range"
                    className="slider"
                    aria-label="Число сохранённых клиентов при замене скидки на подарок"
                    aria-valuetext={`${formatExpectedClients(exactExpectedRetained)} из ${formatInt(totalDisc)} клиентов (${retentionPct} процентов)`}
                    min={0}
                    max={totalDisc}
                    step={1}
                    value={Math.round(exactExpectedRetained)}
                    onChange={(e) => onChangeRetentionShare(Number(e.target.value) / totalDisc)}
                  />
                ) : (
                  <input
                    id="inp-retention"
                    type="range"
                    className="slider"
                    aria-label="Доля сохранённых клиентов при замене скидки на подарок"
                    aria-valuetext={`${retentionPct} процентов`}
                    min={0}
                    max={100}
                    step={1}
                    value={retentionPct}
                    onChange={(e) => onChangeRetentionShare(Number(e.target.value) / 100)}
                  />
                )}

                <div className="retention-track-markers">
                  <span>0 % (все ушли)</span>
                  {retention.thresholdRatio !== null &&
                    retention.thresholdRatio >= 0 &&
                    retention.thresholdRatio <= 1 && (
                      <span className="val-accent">
                        Точка перелома:{' '}
                        {Math.ceil(Number((retention.thresholdRatio * 100).toPrecision(14)))} %
                      </span>
                    )}
                  <span>100 % (все остались)</span>
                </div>
              </div>

              {isIntegerCohort && retention.boundaryPoints.length > 0 && (
                <div className="boundary-grid">
                  {retention.boundaryPoints.map((pt) => {
                    const isTipping =
                      retention.minRetainedClients !== null &&
                      pt.retainedClients === retention.minRetainedClients;
                    return (
                      <div
                        key={pt.retainedClients}
                        className={`boundary-card${isTipping ? ' boundary-card--tipping' : ''}`}
                      >
                        <p className="boundary-card__clients">
                          {formatInt(pt.retainedClients)}{' '}
                          {ruPlural(pt.retainedClients, 'клиент', 'клиента', 'клиентов')} из{' '}
                          {formatInt(totalDisc)}
                          {isTipping ? ' · порог' : ''}
                        </p>
                        <p
                          className={`boundary-card__value ${
                            pt.deltaMonthly >= 0 ? 'val-accent' : 'val-loss'
                          }`}
                        >
                          {formatRub(pt.deltaMonthly, { signed: true })}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
