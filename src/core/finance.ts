import {
  LEVER_ORDER,
  type FinancialReport,
  type LeverId,
  type LeverImpact,
  type MechanicSlug,
  type PerVisitMetrics,
  type RetentionAnalysis,
  type ScenarioInputs,
  type WaterfallStep,
} from '../contracts';
import { formatInt, formatPct, formatRub, safeDiv } from './format';
import { sanitizeScenario } from './validation';

function zeroTol(scale: number): number {
  return Math.max(1e-9, Math.abs(scale) * 1e-12);
}

function snapZero(value: number, scale: number): number {
  return Math.abs(value) <= zeroTol(scale) ? 0 : value;
}

function snapNearOne(value: number): number {
  return Math.abs(value - 1) <= 1e-12 ? 1 : value;
}

function perVisitMetrics(inputs: ScenarioInputs): PerVisitMetrics {
  const {
    avgCheck,
    marginRate,
    discountRate,
    assumptions: { proportionalCostShare, giftCost },
  } = inputs;
  const fullContribution = avgCheck * marginRate;
  const discountLoss = snapZero(avgCheck * discountRate * (1 - proportionalCostShare), avgCheck);
  const discountedContribution = snapZero(fullContribution - discountLoss, fullContribution);
  const giftContribution = snapZero(fullContribution - giftCost, Math.max(fullContribution, giftCost));
  const giftDiff = snapZero(giftCost - discountLoss, Math.max(fullContribution, giftCost, discountLoss));

  return {
    fullContribution,
    discountLoss,
    discountedContribution,
    giftContribution,
    effectiveProportionalShare: proportionalCostShare,
    lossShare: safeDiv(discountLoss, fullContribution),
    requiredVolumeLift:
      discountLoss === 0 ? 0 : discountedContribution > 0 ? safeDiv(discountLoss, discountedContribution) : null,
    giftLossShare: safeDiv(giftCost, fullContribution),
    giftRequiredVolumeLift:
      giftCost === 0 ? 0 : giftContribution > 0 ? safeDiv(giftCost, giftContribution) : null,
    discountMakesLoss: discountedContribution <= 0,
    discountBreaksEvenZero: discountedContribution === 0,
    giftMoreExpensiveThanDiscount: giftDiff > 0,
  };
}

function analyzeRetention(inputs: ScenarioInputs, visit: PerVisitMetrics): RetentionAnalysis {
  const {
    newClients,
    repeatRate,
    discountRate,
    assumptions: { discountShare, retentionShare },
  } = inputs;
  const hasDiscount = discountRate > 0 && discountShare > 0 && newClients > 0;
  const repeat = repeatRate * visit.fullContribution;
  const scale = Math.max(visit.fullContribution, Math.abs(visit.discountedContribution), Math.abs(visit.giftContribution), 1);
  const before = snapZero(visit.discountedContribution + repeat, scale);
  const after = snapZero(visit.giftContribution + repeat, scale);

  const rawAffected = hasDiscount ? newClients * discountShare : 0;
  const affected = rawAffected === 0 ? 0 : Number(rawAffected.toPrecision(14));
  const count = Math.round(affected);
  const delta = (share: number) =>
    hasDiscount ? snapZero(affected * (share * after - before), Math.max(1, affected * scale)) : 0;

  const deltaAt0 = delta(0);
  const deltaAt1 = delta(1);

  let thresholdRatio: number | null = null;
  if (hasDiscount && after > 0) {
    const raw = safeDiv(before, after);
    if (raw !== null) {
      const snapped = snapNearOne(snapZero(raw, 1));
      thresholdRatio = Math.max(0, snapped);
    }
  }

  const reducesLossOnly =
    hasDiscount && after <= 0 && before < 0 && after > before && deltaAt1 > 0 && deltaAt0 >= 0;

  const alwaysProfitable =
    hasDiscount &&
    (thresholdRatio === 0 || reducesLossOnly || (after <= 0 && deltaAt0 >= 0 && deltaAt1 >= 0 && (deltaAt0 > 0 || deltaAt1 > 0)));

  const impossibleToBreakEven =
    hasDiscount && !alwaysProfitable && (thresholdRatio === null || thresholdRatio > 1);

  const min =
    thresholdRatio !== null && thresholdRatio <= 1 && count > 0
      ? Math.min(count, Math.ceil(Number((count * thresholdRatio).toPrecision(14))))
      : null;

  const points =
    min === null || count === 0 ? [] : [...new Set([min - 1, min, count])].filter((n) => n >= 0);

  return {
    discountedClientsCount: count,
    expectedAffectedClients: affected,
    expectedRetainedClients: hasDiscount ? Number((affected * retentionShare).toPrecision(14)) : 0,
    thresholdRatio,
    minRetainedClients: min,
    maxAcceptableDropClients: min === null ? null : count - min,
    currentRetainedClients: count > 0 ? Math.round(count * retentionShare) : 0,
    deltaAtCurrentRetention: delta(retentionShare),
    impossibleToBreakEven,
    alwaysProfitable,
    reducesLossOnly,
    boundaryPoints: points.map((retainedClients) => ({
      retainedClients,
      retentionShare: retainedClients / count,
      deltaMonthly: delta(retainedClients / count),
    })),
  };
}

function buildLevers(
  inputs: ScenarioInputs,
  contribution: number,
  effectiveClients: number,
  giftDelta: number,
): Record<LeverId, LeverImpact> {
  const { newClients, discountRate, dormantBase, repeatRate, assumptions: a } = inputs;
  const noClients = newClients === 0 ? 'Укажите число новых клиентов.' : null;
  const noDiscount =
    discountRate === 0 || a.discountShare === 0 ? 'Скидка сейчас не применяется.' : null;
  const welcomeLift = Math.min(a.welcomeDeltaRepeat, 1 - repeatRate);

  function lever(
    id: LeverId,
    mechanicSlug: MechanicSlug,
    title: string,
    subtitle: string,
    assumptionSummary: string,
    effect: (clients: number) => number,
    disabledReason = noClients,
  ): LeverImpact {
    const isOneTime = id === 'reactivation';
    const multiplier = isOneTime ? 1 : 12;
    const enabled = inputs.enabledLevers[id];
    const isApplicable = disabledReason === null;
    const incrementalIfEnabledMonthly = isApplicable ? effect(effectiveClients) : 0;
    const monthlyCohortDelta = enabled && isApplicable ? incrementalIfEnabledMonthly : 0;
    // Standalone opportunity vs original baseline cohort (never summed across levers).
    const standaloneMonthlyDelta = isApplicable ? effect(newClients) : 0;
    return {
      id,
      title,
      subtitle,
      assumptionSummary,
      mechanicSlug,
      enabled,
      isOneTime,
      isApplicable,
      disabledReason,
      monthlyCohortDelta,
      twelveCohortDelta: multiplier * monthlyCohortDelta,
      incrementalIfEnabledMonthly,
      incrementalIfEnabledTwelve: multiplier * incrementalIfEnabledMonthly,
      standaloneMonthlyDelta,
      standaloneTwelveCohortDelta: multiplier * standaloneMonthlyDelta,
    };
  }

  return {
    gift: lever(
      'gift',
      'value',
      'Комплимент вместо скидки',
      'Сохраняем полную цену первого визита.',
      `Подарок ${formatRub(a.giftCost)} · останутся ${formatPct(a.retentionShare)} клиентов по акции`,
      () => giftDelta,
      noClients ?? noDiscount,
    ),
    welcome: lever(
      'welcome',
      'welcome',
      'Второй визит',
      'Предлагаем следующий шаг при первом знакомстве.',
      `Повтор с ${formatPct(repeatRate)} до ${formatPct(repeatRate + welcomeLift)} · ${formatRub(a.welcomeCostPerClient)} на клиента`,
      (n) => n * (welcomeLift * contribution - a.welcomeCostPerClient),
    ),
    upsell: lever(
      'upsell',
      'line',
      'Дополнение к заказу',
      'Предлагаем одну подходящую услугу на выбор.',
      `Дополнительных покупок ${formatPct(a.upsellAttachRate)} · доход с дополнения ${formatRub(a.upsellNetContribution)}`,
      (n) => n * a.upsellAttachRate * a.upsellNetContribution,
    ),
    referral: lever(
      'referral',
      'sarafan',
      'Рекомендации клиентов',
      'Даём повод переслать приглашение знакомым.',
      `Доп. оплат по рекомендации на 100 клиентов\u00A0— ${formatInt(a.referralRate * 100)} · расходы ${formatRub(a.referralCostPerClient)} на клиента`,
      (n) => n * (a.referralRate * contribution - a.referralCostPerClient),
    ),
    reactivation: lever(
      'reactivation',
      'comeback',
      'Возврат спящих клиентов',
      'Один раз обращаемся к тем, кто давно не приходил.',
      `База ${formatInt(dormantBase)} · доп. оплат ${formatPct(a.reactivationRate, { decimals: 1 })} · контакт ${formatRub(a.reactivationCostPerContact)}`,
      () => dormantBase * (a.reactivationRate * contribution - a.reactivationCostPerContact),
      dormantBase === 0 ? 'Укажите размер спящей базы.' : null,
    ),
  };
}

export function calculateReport(rawInputs: ScenarioInputs): FinancialReport {
  const inputs = sanitizeScenario(rawInputs);
  const { newClients, avgCheck, repeatRate, discountRate, enabledLevers, assumptions: a } = inputs;
  const perVisit = perVisitMetrics(inputs);
  const retention = analyzeRetention(inputs, perVisit);

  const revenueScale = Math.max(1, newClients * avgCheck * (1 + repeatRate));
  const baselineMonthlyContribution = snapZero(
    newClients *
      ((1 + repeatRate) * perVisit.fullContribution - a.discountShare * perVisit.discountLoss),
    revenueScale,
  );
  const baselineTwelveCohortContribution = 12 * baselineMonthlyContribution;
  const estimatedMonthlyRevenue =
    newClients * ((1 + repeatRate) * avgCheck - a.discountShare * avgCheck * discountRate);
  const monthlyDiscountDrain = newClients * a.discountShare * perVisit.discountLoss;
  const effectiveCohortClients =
    enabledLevers.gift && discountRate > 0 && a.discountShare > 0
      ? newClients * (1 - a.discountShare + a.discountShare * a.retentionShare)
      : newClients;

  const levers = buildLevers(
    inputs,
    perVisit.fullContribution,
    effectiveCohortClients,
    retention.deltaAtCurrentRetention,
  );

  let totalFirstCohortDelta = 0;
  let totalTwelveCohortDelta = 0;
  const waterfall: WaterfallStep[] = LEVER_ORDER.map((id) => {
    const step = levers[id];
    const startMonthly = baselineMonthlyContribution + totalFirstCohortDelta;
    const startAnnual = baselineTwelveCohortContribution + totalTwelveCohortDelta;
    totalFirstCohortDelta += step.monthlyCohortDelta;
    totalTwelveCohortDelta += step.twelveCohortDelta;
    return {
      id,
      label: step.title,
      enabled: step.enabled && step.isApplicable,
      isOneTime: step.isOneTime,
      startMonthly,
      deltaMonthly: step.monthlyCohortDelta,
      endMonthly: baselineMonthlyContribution + totalFirstCohortDelta,
      startAnnual,
      deltaAnnual: step.twelveCohortDelta,
      endAnnual: baselineTwelveCohortContribution + totalTwelveCohortDelta,
    };
  });

  const projectedMonthlyContribution = baselineMonthlyContribution + totalFirstCohortDelta;
  const projectedTwelveCohortContribution = baselineTwelveCohortContribution + totalTwelveCohortDelta;
  const rankedOpportunities = LEVER_ORDER.map((id) => levers[id]).sort(
    (left, right) => right.standaloneTwelveCohortDelta - left.standaloneTwelveCohortDelta,
  );
  const topOpportunityId =
    rankedOpportunities.find((item) => item.standaloneTwelveCohortDelta > 0)?.id ?? null;

  const growth = (delta: number, baseline: number) =>
    baseline > 0 ? safeDiv(delta, baseline) : null;
  const fixed = a.fixedCostsMonthly;
  const baselineMonthly =
    fixed === null ? 0 : snapZero(baselineMonthlyContribution - fixed, Math.max(revenueScale, fixed));
  const projectedMonthly =
    fixed === null
      ? 0
      : snapZero(projectedMonthlyContribution - fixed, Math.max(revenueScale, fixed));

  return {
    sanitizedInputs: inputs,
    perVisit,
    retention,
    baselineMonthlyContribution,
    baselineTwelveCohortContribution,
    estimatedMonthlyRevenue,
    monthlyDiscountDrain,
    annualDiscountDrain: 12 * monthlyDiscountDrain,
    effectiveCohortClients,
    levers,
    waterfall,
    totalFirstCohortDelta,
    totalTwelveCohortDelta,
    projectedMonthlyContribution,
    projectedTwelveCohortContribution,
    monthlyDeltaPct: growth(totalFirstCohortDelta, baselineMonthlyContribution),
    twelveCohortDeltaPct: growth(totalTwelveCohortDelta, baselineTwelveCohortContribution),
    operatingProfit:
      fixed === null
        ? null
        : {
            fixedCostsMonthly: fixed,
            baselineMonthly,
            projectedMonthly,
            turnsPositive: baselineMonthly <= 0 && projectedMonthly > 0,
            deltaPct: growth(totalFirstCohortDelta, baselineMonthly),
          },
    rankedOpportunities,
    topOpportunityId,
    capacityWarning: perVisit.requiredVolumeLift === null || perVisit.requiredVolumeLift >= 1,
  };
}
