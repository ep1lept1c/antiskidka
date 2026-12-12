import { STUDIO_MECHANICS } from '../content/mechanics';
import { getPreset } from '../content/presets';
import type { ActionKit, FinancialReport, ScenarioInputs } from '../contracts';
import { formatInt, formatPct, formatRub } from '../core/format';

const change = (amount: number) => formatRub(amount, { signed: true });
const percent = (value: number | null) => formatPct(value, { decimals: 1 });
const volume = (value: number | null) => value === null ? 'Объёмом не окупить' : percent(value);

export function buildMarkdownReport(inputs: ScenarioInputs, report: FinancialReport, kit: ActionKit): string {
  const { sanitizedInputs: x, perVisit: visit, retention, operatingProfit } = report;
  const a = x.assumptions;
  const lines = [
    `# Антискидка · ${getPreset(inputs.niche).name}`,
    '',
    '## Исходные данные',
    '',
    `- Новых клиентов за месяц — ${formatInt(x.newClients)}. Полный чек — ${formatRub(x.avgCheck)}.`,
    `- Маржинальность — ${percent(x.marginRate)}. Вероятность одного повторного визита по полной цене — ${percent(x.repeatRate)}.`,
    `- Скидку ${percent(x.discountRate)} получают ${percent(a.discountShare)} новых клиентов. Доля расходов, зависящих от цены, — ${percent(a.proportionalCostShare)}.`,
    `- Себестоимость подарка — ${formatRub(a.giftCost)}. Оценка ценности для клиента — ${formatRub(a.giftPerceivedValue)}.`,
    `- Спящая база — ${formatInt(x.dormantBase)}. Ожидаемая выручка когорты до изменений — ${formatRub(report.estimatedMonthlyRevenue)}.`,
    '',
    '## Экономика одного визита',
    '',
    '| Вариант | Маржинальный доход | Доля потери | Нужный рост числа визитов |',
    '| --- | ---: | ---: | ---: |',
    `| Полная цена | ${formatRub(visit.fullContribution)} | 0% | 0% |`,
    `| Скидка | ${formatRub(visit.discountedContribution)} | ${percent(visit.lossShare)} | ${volume(visit.requiredVolumeLift)} |`,
    `| Подарок | ${formatRub(visit.giftContribution)} | ${percent(visit.giftLossShare)} | ${volume(visit.giftRequiredVolumeLift)} |`,
    '',
    `Скидка забирает ${formatRub(visit.discountLoss)} с визита по акции, ${formatRub(report.monthlyDiscountDrain)} за месяц и ${formatRub(report.annualDiscountDrain)} за 12 месяцев.`,
    '',
    '## Порог удержания при замене скидки',
    '',
  ];
  const min = retention.minRetainedClients;
  if (!x.discountRate || !retention.discountedClientsCount) {
    lines.push('В этой когорте нет клиентов по акции.');
  } else {
    lines.push(min === null
      ? 'При такой себестоимости подарка нет достижимого порога удержания.'
      : `Чтобы сохранить маржинальный доход с учётом повторного визита, достаточно удержать ${formatInt(min)} из ${formatInt(retention.discountedClientsCount)} клиентов по акции.`);
    lines.push('', `При удержании ${percent(a.retentionShare)} изменение составит ${change(retention.deltaAtCurrentRetention)} за когорту.`);
  }
  lines.push(
    '',
    '## Эффект выбранных изменений',
    '',
    '| Маржинальный доход | Первая когорта | 12 когорт |',
    '| --- | ---: | ---: |',
    `| До изменений | ${formatRub(report.baselineMonthlyContribution)} | ${formatRub(report.baselineTwelveCohortContribution)} |`,
    ...report.waterfall.map((step) =>
      `| ${step.label}${step.enabled ? '' : ' (выкл.)'} | ${change(step.deltaMonthly)} | ${change(step.deltaAnnual)} |`),
    `| **Изменение** | **${change(report.totalFirstCohortDelta)}** | **${change(report.totalTwelveCohortDelta)}** |`,
    `| **После изменений** | **${formatRub(report.projectedMonthlyContribution)}** | **${formatRub(report.projectedTwelveCohortContribution)}** |`,
    '',
    'Кампания по спящей базе учтена один раз. Для остальных шагов после замены скидки учитывается доля оставшихся клиентов.',
  );
  if (operatingProfit) {
    lines.push('', `При постоянных расходах ${formatRub(operatingProfit.fixedCostsMonthly)} в месяц операционная прибыль изменится с ${formatRub(operatingProfit.baselineMonthly)} до ${formatRub(operatingProfit.projectedMonthly)}.`);
  }
  lines.push('', '## Приоритеты для проверки', '',
    'Каждый вариант рассчитан отдельно относительно исходного сценария за 12 когорт. Эти суммы нельзя складывать.', '');
  for (const item of report.rankedOpportunities) {
    const detail = item.disabledReason ?? item.assumptionSummary;
    lines.push(`- **${item.title}** — ${change(item.standaloneTwelveCohortDelta)}. ${detail}.`);
  }
  lines.push('', '## План на 7 дней', '', kit.focusHeadline, '');
  for (const day of kit.days) {
    lines.push(`### ${day.dayLabel} · ${day.title}`, '', day.detail, '', `**Результат** — ${day.deliverable}.`, '');
  }
  lines.push('## 5 готовых скриптов', '');
  for (const script of kit.scripts) {
    const studio = STUDIO_MECHANICS[script.mechanicSlug];
    lines.push(`### ${script.title}`, '', `${script.channel} · ${script.context}`, '',
      `> ${script.text}`, '', `[${studio.title}](${studio.url})`, '');
  }
  lines.push('---', '', 'Оценка основана на введённых допущениях. Сверьте её с фактическими оплатами и расходами.', '');
  return lines.join('\n');
}
