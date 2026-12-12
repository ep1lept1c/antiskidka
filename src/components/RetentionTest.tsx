import type { FinancialReport, ScenarioInputs } from '../contracts';
import { formatExactPct } from '../core/actionKit';
import { ceilTolerant } from '../core/finance';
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

function formatFlooredUpperPct(fraction: number): string {
  // Floor an upper retention bound to 0.1% so the stated limit never overstates into a losing value
  const pctTenths = Math.floor(Number((fraction * 1000).toPrecision(12))) / 10;
  return `${pctTenths.toFixed(1).replace('.', ',')}\u00A0%`;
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
  const retentionPctVal = Number((inputs.assumptions.retentionShare * 100).toPrecision(12));
  const retentionPctLabel = formatExactPct(inputs.assumptions.retentionShare);
  const isWholeRetentionPct = Math.abs(retentionPctVal - Math.round(retentionPctVal)) <= 1e-6;
  const isTenthRetentionPct =
    Math.abs(retentionPctVal * 10 - Math.round(retentionPctVal * 10)) <= 1e-5;
  const pctSliderStep = isWholeRetentionPct ? 1 : isTenthRetentionPct ? 0.1 : 0.01;

  const exactExpectedRetained = retention.expectedRetainedClients;
  const isCurrentRetainedExactInt =
    Math.abs(exactExpectedRetained - Math.round(exactExpectedRetained)) <= 1e-6;
  // Use discrete integer client slider ONLY when cohort AND current retained count are exact integers (P1-B)
  const useDiscreteSlider = isIntegerCohort && totalDisc <= 500 && isCurrentRetainedExactInt;

  const renderHeadline = () => {
    if (!hasPromoFlow) {
      return 'Сейчас скидка не применяется к входящему потоку.';
    }
    if (retention.reducesLossOnly) {
      if (retention.maxRetentionRatio !== null && retention.maxRetentionRatio < 1) {
        return `Оба варианта убыточны, а подарок дороже скидки: убыток ниже только при удержании до ${formatFlooredUpperPct(retention.maxRetentionRatio)}.`;
      }
      if (!retention.alwaysProfitable && retention.maxRetentionRatio === 1) {
        return 'Оба варианта приносят одинаковый убыток с визита\u00A0— экономия возникает только за счёт оттока убыточных визитов.';
      }
      return 'Оба варианта сейчас убыточны, но комплимент сокращает убыток с каждого визита.';
    }
    if (retention.alwaysProfitable) {
      return report.perVisit.discountBreaksEvenZero
        ? 'Подарок выгоднее при любом удержании\u00A0— скидка уже обнуляет маржинальный доход с визита.'
        : 'Подарок выгоднее при любом удержании\u00A0— скидка уже уводит визит в\u00A0минус.';
    }
    if (retention.impossibleToBreakEven) {
      return 'При текущей себестоимости подарка даже 100\u00A0% удержания не окупит замену скидки.';
    }
    if (retention.thresholdRatio === null) {
      return 'При текущих параметрах оба варианта дают нулевой маржинальный доход.';
    }
    if (!isIntegerCohort || retention.minRetainedClients === null) {
      return `Достаточно сохранить не менее ${formatInt(ceilTolerant(retention.thresholdRatio * 100))}\u00A0% клиентов по акции.`;
    }
    return `Достаточно сохранить ${formatInt(retention.minRetainedClients)} из ${formatInt(totalDisc)} ${ruPlural(totalDisc, 'клиента', 'клиентов', 'клиентов')}.`;
  };

  const renderSubtitle = () => {
    if (!hasPromoFlow) {
      return 'Укажите ненулевую скидку, долю клиентов по акции и поток новых клиентов, чтобы проверить порог удержания.';
    }
    if (retention.reducesLossOnly) {
      if (retention.maxRetentionRatio !== null && retention.maxRetentionRatio < 1) {
        return 'При текущей цене и себестоимости подарка сокращение убытка возникает только за счёт оттока убыточных визитов. Сначала исправьте цену, маржу или стоимость подарка.';
      }
      if (!retention.alwaysProfitable && retention.maxRetentionRatio === 1) {
        return 'Потеря на скидке и себестоимость подарка сейчас равны, и оба варианта уводят визит в минус. Для выхода в плюс сначала проверьте цену, маржу и стоимость подарка.';
      }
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
                      клиентов ({retentionPctLabel})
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
                    aria-valuetext={`${formatExpectedClients(exactExpectedRetained)} из ${formatInt(totalDisc)} клиентов (${retentionPctLabel})`}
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
                    aria-valuetext={retentionPctLabel}
                    min={0}
                    max={100}
                    step={pctSliderStep}
                    value={retentionPctVal}
                    onChange={(e) => onChangeRetentionShare(Number(e.target.value) / 100)}
                  />
                )}

                <div className="retention-track-markers">
                  <span>0&nbsp;% (все ушли)</span>
                  {retention.thresholdRatio !== null &&
                    !retention.impossibleToBreakEven &&
                    retention.thresholdRatio >= 0 &&
                    retention.thresholdRatio <= 1 && (
                      <span className="val-accent">
                        Точка перелома:{' '}
                        {formatInt(ceilTolerant(retention.thresholdRatio * 100))}&nbsp;%
                      </span>
                    )}
                  {retention.maxRetentionRatio !== null &&
                    retention.maxRetentionRatio > 0 &&
                    retention.maxRetentionRatio < 1 && (
                      <span className="val-loss">
                        Верхняя граница: {formatFlooredUpperPct(retention.maxRetentionRatio)}
                      </span>
                    )}
                  <span>100&nbsp;% (все остались)</span>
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
