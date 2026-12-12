import { STUDIO_MECHANICS } from '../content/mechanics';
import { getPreset } from '../content/presets';
import type { ActionKit, FinancialReport, ScenarioInputs } from '../contracts';
import { formatExactPct, generateActionKit } from '../core/actionKit';
import { ceilTolerant } from '../core/finance';
import { formatInt, formatRub } from '../core/format';

const change = (amount: number) => formatRub(amount, { signed: true });
const percent = (value: number | null) =>
  value === null ? '—' : formatExactPct(value);
const flooredUpperPercent = (value: number) => {
  const pctTenths = Math.floor(Number((value * 1000).toPrecision(12))) / 10;
  return `${pctTenths.toFixed(1).replace('.', ',')}\u00A0%`;
};
const volume = (value: number | null) =>
  value === null ? 'Объёмом не окупить' : percent(value);

/** Private-safe export containing ONLY the niche, 7-day plan, and 5 ready scripts (no financial totals or counts). */
export function buildPlanAndScriptsMarkdown(
  inputs: ScenarioInputs,
  report: FinancialReport,
): string {
  const safeKit = generateActionKit(inputs, report, { privateSafe: true });
  const lines = [
    `# План на 7 дней и скрипты · ${getPreset(inputs.niche).name}`,
    '',
    `## ${safeKit.focusHeadline}`,
    '',
  ];
  for (const day of safeKit.days) {
    lines.push(
      `### ${day.dayLabel} · ${day.title}`,
      '',
      day.detail,
      '',
      `**Результат**\u00A0— ${day.deliverable}.`,
      '',
    );
  }
  lines.push('## 5 готовых скриптов', '');
  for (const script of safeKit.scripts) {
    const studio = STUDIO_MECHANICS[script.mechanicSlug];
    lines.push(
      `### ${script.title}`,
      '',
      `${script.channel} · ${script.context}`,
      '',
      `> ${script.text}`,
      '',
      `[${studio.title}](${studio.url})`,
      '',
    );
  }
  return lines.join('\n');
}

export function buildMarkdownReport(
  inputs: ScenarioInputs,
  report: FinancialReport,
  kit: ActionKit,
): string {
  const { sanitizedInputs: x, perVisit: visit, retention, operatingProfit } = report;
  const a = x.assumptions;
  const lines = [
    `# Антискидка · ${getPreset(inputs.niche).name}`,
    '',
    '## Исходные данные',
    '',
    `- Новых клиентов за месяц\u00A0— ${formatInt(x.newClients)}. Полный чек\u00A0— ${formatRub(x.avgCheck)}.`,
    `- Маржинальность\u00A0— ${percent(x.marginRate)}. Вероятность одного повторного визита по полной цене\u00A0— ${percent(x.repeatRate)}.`,
    `- Скидку ${percent(x.discountRate)} получают ${percent(a.discountShare)} новых клиентов. Доля расходов, зависящих от цены,\u00A0— ${percent(a.proportionalCostShare)}.`,
    `- Себестоимость подарка\u00A0— ${formatRub(a.giftCost)}. Оценка ценности для клиента\u00A0— ${formatRub(a.giftPerceivedValue)}.`,
    `- Спящая база\u00A0— ${formatInt(x.dormantBase)}. Ожидаемая выручка когорты до изменений\u00A0— ${formatRub(report.estimatedMonthlyRevenue)}.`,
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
  const isIntegerCohort =
    retention.discountedClientsCount > 0 &&
    Math.abs(retention.expectedAffectedClients - retention.discountedClientsCount) <= 1e-6;
  if (retention.expectedAffectedClients <= 0) {
    lines.push('В этой когорте нет клиентов по акции.');
  } else if (retention.reducesLossOnly) {
    if (retention.maxRetentionRatio !== null && retention.maxRetentionRatio < 1) {
      lines.push(
        `Оба варианта убыточны на визите, причём подарок обходится дороже скидки: сокращение убытка достигается только при удержании не выше ${flooredUpperPercent(retention.maxRetentionRatio)} за счёт снижения числа убыточных визитов.`,
      );
    } else if (!retention.alwaysProfitable && retention.maxRetentionRatio === 1) {
      lines.push(
        'Оба варианта приносят одинаковый убыток на визите; уменьшение убытка при удержании ниже 100\u00A0% происходит только за счёт снижения числа убыточных визитов.',
      );
    } else {
      lines.push(
        'Оба варианта убыточны на визите, но комплимент сокращает убыток по сравнению со скидкой.',
      );
    }
    lines.push(
      '',
      `При удержании ${percent(a.retentionShare)} изменение составит ${change(retention.deltaAtCurrentRetention)} за когорту.`,
    );
  } else if (retention.alwaysProfitable) {
    lines.push(
      visit.discountBreaksEvenZero
        ? 'Подарок выгоднее при любом удержании, поскольку скидка уже обнуляет маржинальный доход с визита.'
        : 'Подарок выгоднее при любом удержании, поскольку скидка уже уводит визит в минус.',
    );
    lines.push(
      '',
      `При удержании ${percent(a.retentionShare)} изменение составит ${change(retention.deltaAtCurrentRetention)} за когорту.`,
    );
  } else if (retention.impossibleToBreakEven) {
    lines.push('При такой себестоимости подарка нет достижимого порога удержания.');
    lines.push(
      '',
      `При удержании ${percent(a.retentionShare)} изменение составит ${change(retention.deltaAtCurrentRetention)} за когорту.`,
    );
  } else if (retention.thresholdRatio === null) {
    lines.push('Оба варианта дают одинаковый нулевой результат на визите.');
    lines.push(
      '',
      `При удержании ${percent(a.retentionShare)} изменение составит ${change(retention.deltaAtCurrentRetention)} за когорту.`,
    );
  } else if (isIntegerCohort && min !== null) {
    lines.push(
      `Чтобы сохранить маржинальный доход с учётом повторного визита, достаточно удержать ${formatInt(min)} из ${formatInt(retention.discountedClientsCount)} клиентов по акции.`,
    );
    lines.push(
      '',
      `При удержании ${percent(a.retentionShare)} изменение составит ${change(retention.deltaAtCurrentRetention)} за когорту.`,
    );
  } else {
    lines.push(
      `Чтобы сохранить маржинальный доход с учётом повторного визита, достаточно удержать не менее ${formatInt(ceilTolerant(100 * retention.thresholdRatio))}\u00A0% клиентов по акции (в среднем ${retention.expectedAffectedClients.toFixed(1).replace('.', ',')} клиентов за когорту).`,
    );
    lines.push(
      '',
      `При удержании ${percent(a.retentionShare)} изменение составит ${change(retention.deltaAtCurrentRetention)} за когорту.`,
    );
  }
  const reactivationIncluded =
    report.levers.reactivation.enabled && report.levers.reactivation.isApplicable;
  lines.push(
    '',
    '## Эффект выбранных изменений',
    '',
    '| Маржинальный доход | Первая когорта | 12 когорт |',
    '| --- | ---: | ---: |',
    `| До изменений | ${formatRub(report.baselineMonthlyContribution)} | ${formatRub(report.baselineTwelveCohortContribution)} |`,
    ...report.waterfall.map(
      (step) =>
        `| ${step.label}${step.enabled ? '' : ' (выкл.)'} | ${change(step.deltaMonthly)} | ${change(step.deltaAnnual)} |`,
    ),
    `| **Изменение** | **${change(report.totalFirstCohortDelta)}** | **${change(report.totalTwelveCohortDelta)}** |`,
    `| **После изменений** | **${formatRub(report.projectedMonthlyContribution)}** | **${formatRub(report.projectedTwelveCohortContribution)}** |`,
    '',
    reactivationIncluded
      ? 'Кампания по спящей базе учтена один раз. Для остальных шагов после замены скидки учитывается доля оставшихся клиентов.'
      : 'Кампания по спящей базе сейчас выключена (при включении она учитывается один раз). Для остальных шагов после замены скидки учитывается доля оставшихся клиентов.',
  );
  if (operatingProfit) {
    lines.push(
      '',
      `При постоянных расходах ${formatRub(operatingProfit.fixedCostsMonthly)} в месяц операционная прибыль изменится с ${formatRub(operatingProfit.baselineMonthly)} до ${formatRub(operatingProfit.projectedMonthly)}.`,
    );
  }
  lines.push(
    '',
    '## Приоритеты для проверки',
    '',
    'Каждый вариант рассчитан отдельно относительно исходного сценария за 12 когорт. Эти суммы нельзя складывать.',
    '',
  );
  for (const item of report.rankedOpportunities) {
    const detail = item.disabledReason ?? item.assumptionSummary;
    lines.push(`- **${item.title}**\u00A0— ${change(item.standaloneTwelveCohortDelta)}. ${detail}.`);
  }
  lines.push('', '## План на 7 дней', '', kit.focusHeadline, '');
  for (const day of kit.days) {
    lines.push(
      `### ${day.dayLabel} · ${day.title}`,
      '',
      day.detail,
      '',
      `**Результат**\u00A0— ${day.deliverable}.`,
      '',
    );
  }
  lines.push('## 5 готовых скриптов', '');
  for (const script of kit.scripts) {
    const studio = STUDIO_MECHANICS[script.mechanicSlug];
    lines.push(
      `### ${script.title}`,
      '',
      `${script.channel} · ${script.context}`,
      '',
      `> ${script.text}`,
      '',
      `[${studio.title}](${studio.url})`,
      '',
    );
  }
  lines.push(
    '---',
    '',
    'Оценка основана на введённых допущениях. Сверьте её с фактическими оплатами и расходами.',
    '',
  );
  return lines.join('\n');
}
