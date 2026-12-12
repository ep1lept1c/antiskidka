import {
  LEVER_ORDER, type FinancialReport, type LeverId, type LeverImpact, type MechanicSlug,
  type PerVisitMetrics, type RetentionAnalysis, type ScenarioInputs, type WaterfallStep,
} from '../contracts';
import { formatInt, formatPct, formatRub, safeDiv } from './format';
import { sanitizeScenario } from './validation';

function perVisitMetrics(inputs: ScenarioInputs): PerVisitMetrics {
  const { avgCheck, marginRate, discountRate, assumptions: { proportionalCostShare, giftCost } } = inputs;
  const fullContribution = avgCheck * marginRate;
  const discountLoss = avgCheck * discountRate * (1 - proportionalCostShare);
  const discountedContribution = fullContribution - discountLoss;
  const giftContribution = fullContribution - giftCost;
  return {
    fullContribution, discountLoss, discountedContribution, giftContribution,
    effectiveProportionalShare: proportionalCostShare,
    lossShare: safeDiv(discountLoss, fullContribution),
    requiredVolumeLift: discountedContribution > 0 ? safeDiv(discountLoss, discountedContribution) : null,
    giftLossShare: safeDiv(giftCost, fullContribution),
    giftRequiredVolumeLift: giftContribution > 0 ? safeDiv(giftCost, giftContribution) : null,
    discountMakesLoss: discountedContribution <= 0,
    giftMoreExpensiveThanDiscount: giftCost > discountLoss,
  };
}

function analyzeRetention(inputs: ScenarioInputs, visit: PerVisitMetrics): RetentionAnalysis {
  const { newClients, repeatRate, discountRate, assumptions: { discountShare, retentionShare } } = inputs;
  const hasDiscount = discountRate > 0 && discountShare > 0;
  const repeat = repeatRate * visit.fullContribution;
  const before = visit.discountedContribution + repeat;
  const after = visit.giftContribution + repeat;
  // Only the headcount display uses rounded clients. Expected contributions use N × q.
  const affected = newClients * discountShare;
  const count = Math.round(affected);
  const delta = (share: number) => hasDiscount ? affected * (share * after - before) : 0;
  const ratio = hasDiscount && after > 0 ? safeDiv(before, after) : null;
  const thresholdRatio = ratio === null ? null : Math.max(0, ratio);
  // 0.55 × 100 is stored as 55.00000000000001. Remove that noise only
  // when converting to a headcount, never from the rates or cash flows.
  const min = thresholdRatio !== null && thresholdRatio <= 1 && count > 0
    ? Math.min(count, Math.ceil(Number((count * thresholdRatio).toPrecision(14)))) : null;
  const points = min === null ? [] : [...new Set([min - 1, min, count])].filter((n) => n >= 0);

  return {
    discountedClientsCount: count,
    thresholdRatio,
    minRetainedClients: min,
    maxAcceptableDropClients: min === null ? null : count - min,
    currentRetainedClients: Math.round(count * retentionShare),
    deltaAtCurrentRetention: delta(retentionShare),
    impossibleToBreakEven: hasDiscount && (thresholdRatio === null || thresholdRatio > 1),
    alwaysProfitable: thresholdRatio === 0,
    boundaryPoints: points.map((retainedClients) => ({
      retainedClients,
      retentionShare: retainedClients / count,
      deltaMonthly: delta(retainedClients / count),
    })),
  };
}

function buildLevers(
  inputs: ScenarioInputs, contribution: number, effectiveClients: number, giftDelta: number,
): Record<LeverId, LeverImpact> {
  const { newClients, discountRate, dormantBase, repeatRate, assumptions: a } = inputs;
  const noClients = newClients === 0 ? 'Укажите число новых клиентов.' : null;
  const noDiscount = discountRate === 0 || a.discountShare === 0 ? 'Скидка сейчас не применяется.' : null;
  const welcomeLift = Math.min(a.welcomeDeltaRepeat, 1 - repeatRate);

  function lever(
    id: LeverId, mechanicSlug: MechanicSlug, title: string, subtitle: string,
    assumptionSummary: string, effect: (clients: number) => number, disabledReason = noClients,
  ): LeverImpact {
    const isOneTime = id === 'reactivation';
    const multiplier = isOneTime ? 1 : 12;
    const enabled = inputs.enabledLevers[id];
    const isApplicable = disabledReason === null;
    const monthlyCohortDelta = enabled && isApplicable ? effect(effectiveClients) : 0;
    // Evaluate each opportunity against the original flow, even if its switch is off.
    const standaloneMonthlyDelta = isApplicable ? effect(newClients) : 0;
    return {
      id, title, subtitle, assumptionSummary, mechanicSlug, enabled, isOneTime, isApplicable,
      disabledReason, monthlyCohortDelta, twelveCohortDelta: multiplier * monthlyCohortDelta,
      standaloneMonthlyDelta, standaloneTwelveCohortDelta: multiplier * standaloneMonthlyDelta,
    };
  }

  return {
    gift: lever('gift', 'value', 'Комплимент вместо скидки', 'Сохраняем полную цену первого визита.',
      `Подарок ${formatRub(a.giftCost)} · останутся ${formatPct(a.retentionShare)} клиентов по акции`,
      () => giftDelta, noClients ?? noDiscount),
    welcome: lever('welcome', 'welcome', 'Второй визит', 'Предлагаем следующий шаг при первом знакомстве.',
      `Повтор с ${formatPct(repeatRate)} до ${formatPct(repeatRate + welcomeLift)} · ${formatRub(a.welcomeCostPerClient)} на клиента`,
      (n) => n * (welcomeLift * contribution - a.welcomeCostPerClient)),
    upsell: lever('upsell', 'line', 'Дополнение к заказу', 'Предлагаем одну подходящую услугу на выбор.',
      `Доля покупок ${formatPct(a.upsellAttachRate)} · доход с дополнения ${formatRub(a.upsellNetContribution)}`,
      (n) => n * a.upsellAttachRate * a.upsellNetContribution),
    referral: lever('referral', 'sarafan', 'Рекомендации клиентов', 'Даём повод переслать приглашение знакомым.',
      `Новых по рекомендации на 100 клиентов — ${formatInt(a.referralRate * 100)} · расходы ${formatRub(a.referralCostPerClient)} на клиента`,
      (n) => n * (a.referralRate * contribution - a.referralCostPerClient)),
    reactivation: lever('reactivation', 'comeback', 'Возврат спящих клиентов', 'Один раз обращаемся к тем, кто давно не приходил.',
      `База ${formatInt(dormantBase)} · вернутся ${formatPct(a.reactivationRate, { decimals: 1 })} · контакт ${formatRub(a.reactivationCostPerContact)}`,
      () => dormantBase * (a.reactivationRate * contribution - a.reactivationCostPerContact),
      dormantBase === 0 ? 'Укажите размер спящей базы.' : null),
  };
}

export function calculateReport(rawInputs: ScenarioInputs): FinancialReport {
  const inputs = sanitizeScenario(rawInputs);
  const { newClients, avgCheck, repeatRate, discountRate, enabledLevers, assumptions: a } = inputs;
  const perVisit = perVisitMetrics(inputs);
  const retention = analyzeRetention(inputs, perVisit);
  const baselineMonthlyContribution = newClients * (
    (1 + repeatRate) * perVisit.fullContribution - a.discountShare * perVisit.discountLoss
  );
  const baselineTwelveCohortContribution = 12 * baselineMonthlyContribution;
  const estimatedMonthlyRevenue = newClients * ((1 + repeatRate) * avgCheck - a.discountShare * avgCheck * discountRate);
  const monthlyDiscountDrain = newClients * a.discountShare * perVisit.discountLoss;
  const effectiveCohortClients = enabledLevers.gift && discountRate > 0 && a.discountShare > 0
    ? newClients * (1 - a.discountShare + a.discountShare * a.retentionShare) : newClients;
  const levers = buildLevers(inputs, perVisit.fullContribution, effectiveCohortClients, retention.deltaAtCurrentRetention);

  let totalFirstCohortDelta = 0;
  let totalTwelveCohortDelta = 0;
  const waterfall: WaterfallStep[] = LEVER_ORDER.map((id) => {
    const step = levers[id];
    const startMonthly = baselineMonthlyContribution + totalFirstCohortDelta;
    const startAnnual = baselineTwelveCohortContribution + totalTwelveCohortDelta;
    totalFirstCohortDelta += step.monthlyCohortDelta;
    totalTwelveCohortDelta += step.twelveCohortDelta;
    return {
      id, label: step.title, enabled: step.enabled && step.isApplicable, isOneTime: step.isOneTime,
      startMonthly, deltaMonthly: step.monthlyCohortDelta, endMonthly: baselineMonthlyContribution + totalFirstCohortDelta,
      startAnnual, deltaAnnual: step.twelveCohortDelta, endAnnual: baselineTwelveCohortContribution + totalTwelveCohortDelta,
    };
  });
  const projectedMonthlyContribution = baselineMonthlyContribution + totalFirstCohortDelta;
  const projectedTwelveCohortContribution = baselineTwelveCohortContribution + totalTwelveCohortDelta;
  const rankedOpportunities = LEVER_ORDER.map((id) => levers[id])
    .sort((left, right) => right.standaloneTwelveCohortDelta - left.standaloneTwelveCohortDelta);
  const topOpportunityId = rankedOpportunities.find((item) => item.standaloneTwelveCohortDelta > 0)?.id ?? null;

  // A growth percentage is meaningful only for a positive starting contribution.
  const growth = (delta: number, baseline: number) => baseline > 0 ? safeDiv(delta, baseline) : null;
  const fixed = a.fixedCostsMonthly;
  const baselineMonthly = baselineMonthlyContribution - (fixed ?? 0);
  const projectedMonthly = projectedMonthlyContribution - (fixed ?? 0);
  return {
    sanitizedInputs: inputs, perVisit, retention,
    baselineMonthlyContribution, baselineTwelveCohortContribution,
    estimatedMonthlyRevenue, monthlyDiscountDrain, annualDiscountDrain: 12 * monthlyDiscountDrain,
    effectiveCohortClients, levers, waterfall, totalFirstCohortDelta, totalTwelveCohortDelta,
    projectedMonthlyContribution, projectedTwelveCohortContribution,
    monthlyDeltaPct: growth(totalFirstCohortDelta, baselineMonthlyContribution),
    twelveCohortDeltaPct: growth(totalTwelveCohortDelta, baselineTwelveCohortContribution),
    operatingProfit: fixed === null ? null : {
      fixedCostsMonthly: fixed, baselineMonthly, projectedMonthly,
      turnsPositive: baselineMonthly <= 0 && projectedMonthly > 0,
      deltaPct: growth(totalFirstCohortDelta, baselineMonthly),
    },
    rankedOpportunities, topOpportunityId,
    capacityWarning: perVisit.requiredVolumeLift === null || perVisit.requiredVolumeLift >= 1,
  };
}
