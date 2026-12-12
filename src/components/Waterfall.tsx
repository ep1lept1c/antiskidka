import type { FinancialReport } from '../contracts';
import { formatPct, formatRub } from '../core/format';

interface WaterfallProps {
  report: FinancialReport;
  horizon: 'monthly' | 'annual';
}

interface BarDatum {
  key: string;
  label: string;
  shortLabel: string;
  start: number;
  end: number;
  delta: number;
  kind: 'base' | 'step' | 'total';
  isOneTime?: boolean;
}

const SHORT_STEP_LABELS: Record<string, string> = {
  gift: 'Подарок',
  welcome: '2-й визит',
  upsell: 'Допродажа',
  referral: 'Сарафан',
  reactivation: 'Спящие',
};

export function Waterfall({ report, horizon }: WaterfallProps) {
  const baseVal =
    horizon === 'annual'
      ? report.baselineTwelveCohortContribution
      : report.baselineMonthlyContribution;
  const totalDelta =
    horizon === 'annual' ? report.totalTwelveCohortDelta : report.totalFirstCohortDelta;
  const finalVal =
    horizon === 'annual'
      ? report.projectedTwelveCohortContribution
      : report.projectedMonthlyContribution;
  const deltaPct = horizon === 'annual' ? report.twelveCohortDeltaPct : report.monthlyDeltaPct;

  const bars: BarDatum[] = [
    {
      key: 'base',
      label: 'Сейчас',
      shortLabel: 'Сейчас',
      start: 0,
      end: baseVal,
      delta: baseVal,
      kind: 'base',
    },
    ...report.waterfall
      .filter((s) => s.enabled)
      .map((s) => ({
        key: s.id,
        label: s.label,
        shortLabel: SHORT_STEP_LABELS[s.id] ?? s.label,
        start: horizon === 'annual' ? s.startAnnual : s.startMonthly,
        end: horizon === 'annual' ? s.endAnnual : s.endMonthly,
        delta: horizon === 'annual' ? s.deltaAnnual : s.deltaMonthly,
        kind: 'step' as const,
        isOneTime: s.isOneTime,
      })),
    {
      key: 'total',
      label: 'С механиками',
      shortLabel: 'Итог',
      start: 0,
      end: finalVal,
      delta: finalVal,
      kind: 'total',
    },
  ];

  const allValues = bars.flatMap((b) => [0, b.start, b.end]);
  const minVal = Math.min(...allValues, 0);
  const maxVal = Math.max(...allValues, 1);
  const span = Math.max(maxVal - minVal, 1);

  const svgW = 680;
  const svgH = 310;
  const padTop = 36;
  const padBottom = 52;
  const padX = 16;
  const plotH = svgH - padTop - padBottom;
  const yOf = (val: number) => padTop + ((maxVal - val) / span) * plotH;
  const zeroY = yOf(0);

  const slotW = (svgW - padX * 2) / Math.max(bars.length, 1);
  const barW = Math.min(68, slotW * 0.62);

  return (
    <div className="waterfall-card">
      <div className="waterfall-card__header">
        <div>
          <p className="eyebrow" style={{ marginBottom: 4 }}>
            Водопад маржинального дохода
          </p>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            {horizon === 'annual'
              ? report.levers.reactivation.enabled && report.levers.reactivation.isApplicable
                ? 'Проекция 12 месячных когорт (разовый возврат базы учтён один раз)'
                : 'Проекция 12 месячных когорт (возврат спящей базы сейчас выключен)'
              : 'Первая когорта (с учётом повторных визитов)'}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="waterfall-card__total" data-value={Math.round(totalDelta)}>
            {formatRub(totalDelta, { signed: true, approx: true, compact: horizon === 'annual' })}
          </div>
          {deltaPct !== null && (
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }} className="tnum">
              {formatPct(deltaPct, { signed: true, decimals: 0 })} к текущему уровню
            </div>
          )}
        </div>
      </div>

      {/* Desktop SVG Waterfall */}
      <svg
        className="waterfall-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="img"
        aria-label="Диаграмма водопада: базовый доход, вклад каждого включённого рычага и итоговый доход"
      >
        {/* Zero baseline */}
        <line
          x1={padX}
          y1={zeroY}
          x2={svgW - padX}
          y2={zeroY}
          stroke="rgba(255,246,236,0.22)"
          strokeWidth="1"
        />

        {bars.map((bar, idx) => {
          const cx = padX + slotW * idx + slotW / 2;
          const x = cx - barW / 2;
          const y1 = yOf(Math.max(bar.start, bar.end));
          const y2 = yOf(Math.min(bar.start, bar.end));
          const h = Math.max(3, y2 - y1);

          let fill = 'rgba(255, 246, 236, 0.2)';
          if (bar.kind === 'total') {
            fill = finalVal >= 0 ? '#ff7900' : '#e0603f';
          } else if (bar.kind === 'step') {
            fill = bar.delta >= 0 ? '#ff9b43' : '#e0603f';
          }

          const prevBar = idx > 0 ? bars[idx - 1] : null;
          const prevX = prevBar ? padX + slotW * (idx - 1) + slotW / 2 + barW / 2 : 0;
          const connY = prevBar ? yOf(prevBar.end) : zeroY;

          const valueLabel =
            bar.kind === 'step'
              ? formatRub(bar.delta, { signed: true, approx: true, compact: true })
              : formatRub(bar.end, { approx: true, compact: true });

          return (
            <g key={bar.key} data-step={bar.key} data-value={Math.round(bar.delta)}>
              {prevBar && bar.kind !== 'base' && (
                <line
                  x1={prevX}
                  y1={connY}
                  x2={x}
                  y2={connY}
                  stroke="rgba(255,246,236,0.25)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              )}
              <rect x={x} y={y1} width={barW} height={h} rx="3" fill={fill} />
              <text
                x={cx}
                y={Math.max(16, y1 - 8)}
                textAnchor="middle"
                fill={bar.kind === 'step' && bar.delta < 0 ? '#e6927b' : '#fff6ec'}
                fontSize="11.5"
                fontWeight="600"
                fontFamily="Inter, sans-serif"
              >
                {valueLabel}
              </text>
              <text
                x={cx}
                y={svgH - 22}
                textAnchor="middle"
                fill="#c4b4a5"
                fontSize="11.5"
                fontFamily="Inter, sans-serif"
              >
                {bar.shortLabel}
              </text>
              {bar.isOneTime && (
                <text
                  x={cx}
                  y={svgH - 7}
                  textAnchor="middle"
                  fill="rgba(248,245,239,0.45)"
                  fontSize="10"
                  fontFamily="Inter, sans-serif"
                >
                  разово
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* Mobile horizontal waterfall */}
      <div className="waterfall-mobile-rows" aria-hidden="true">
        {bars.map((bar) => {
          const leftPct = ((Math.min(bar.start, bar.end) - minVal) / span) * 100;
          const widthPct = Math.max(2, (Math.abs(bar.end - bar.start) / span) * 100);
          let color = 'rgba(255,246,236,0.28)';
          if (bar.kind === 'total') color = finalVal >= 0 ? '#ff7900' : '#e0603f';
          else if (bar.kind === 'step') color = bar.delta >= 0 ? '#ff9b43' : '#e0603f';

          return (
            <div key={bar.key} className="wf-mrow">
              <div className="wf-mrow__top">
                <span>
                  {bar.label}
                  {bar.isOneTime ? ' (разово)' : ''}
                </span>
                <strong className="tnum">
                  {bar.kind === 'step'
                    ? formatRub(bar.delta, { signed: true, approx: true, compact: true })
                    : formatRub(bar.end, { approx: true, compact: true })}
                </strong>
              </div>
              <div className="wf-mrow__track">
                <div
                  className="wf-mrow__fill"
                  style={{ left: `${leftPct}%`, width: `${widthPct}%`, background: color }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Screen-reader accessible table matching the chart */}
      <table className="sr-only">
        <caption>Водопад маржинального дохода</caption>
        <thead>
          <tr>
            <th>Этап</th>
            <th>Изменение</th>
            <th>Итог после этапа</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((b) => (
            <tr key={b.key}>
              <td>{b.label}</td>
              <td>
                {b.kind === 'base'
                  ? '—'
                  : b.kind === 'total'
                    ? formatRub(totalDelta, { signed: true })
                    : formatRub(b.delta, { signed: true })}
              </td>
              <td>{formatRub(b.end)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="waterfall-note">
        Сумма шагов водопада точно сходится с&nbsp;итогом: каждый рычаг считается с&nbsp;учётом
        взаимодействия с&nbsp;порогом удержания, без двойного счёта.
      </p>

      {report.capacityWarning && (
        <div className="capacity-note" role="status">
          Внимание к&nbsp;мощности: в&nbsp;текущем сценарии для отбития скидки или роста потока
          потребуются свободные слоты мастеров и&nbsp;оборудования.
        </div>
      )}
    </div>
  );
}
