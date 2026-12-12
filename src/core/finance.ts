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
  return Math.max(1e-12, Math.abs(scale) * 1e-13);
}

function snapZero(value: number, scale: number): number {
  return Math.abs(value) <= zeroTol(scale) ? 0 : value;
}

function snapNearOne(value: number, tol = 1e-12): number {
  return Math.abs(value - 1) <= tol ? 1 : value;
}

export function ceilTolerant(value: number, tol = 1e-11): number {
  if (!Number.isFinite(value)) return value;
  const nearest = Math.round(value);
  if (Math.abs(value - nearest) <= tol * Math.max(1, Math.abs(nearest))) {
    return nearest;
  }
  return Math.ceil(value);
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

  const rawLift =
    discountLoss === 0
      ? 0
      : discountedContribution > 0
        ? safeDiv(discountLoss, discountedContribution)
        : null;
  const requiredVolumeLift = rawLift === null ? null : snapNearOne(rawLift);

  const rawGiftLift =
    giftCost === 0
      ? 0
      : giftContribution > 0
        ? safeDiv(giftCost, giftContribution)
        : null;
  const giftRequiredVolumeLift = rawGiftLift === null ? null : snapNearOne(rawGiftLift);

  return {
    fullContribution,
    discountLoss,
    discountedContribution,
    giftContribution,
    effectiveProportionalShare: proportionalCostShare,
    lossShare: safeDiv(discountLoss, fullContribution),
    requiredVolumeLift,
    giftLossShare: safeDiv(giftCost, fullContribution),
    giftRequiredVolumeLift,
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
  const scale = Math.max(
    visit.fullContribution,
    Math.abs(visit.discountedContribution),
    Math.abs(visit.giftContribution),
    1,
  );
  const before = snapZero(visit.discountedContribution + repeat, scale);
  const after = snapZero(visit.giftContribution + repeat, scale);

  const rawAffected = hasDiscount ? newClients * discountShare : 0;
  const affected = rawAffected === 0 ? 0 : Number(rawAffected.toPrecision(14));
  const count = Math.round(affected);
  const deltaScale = Math.max(1, affected * scale);
  const delta = (share: number) =>
    hasDiscount ? snapZero(affected * (share * after - before), deltaScale) : 0;

  let thresholdRatio: number | null = null;
  let maxRetentionRatio: number | null = null;
  let reducesLossOnly = false;
  let alwaysProfitable = false;
  let impossibleToBreakEven = false;

  if (hasDiscount) {
    if (after > 0) {
      // Inequality: t * after >= before  <=>  t >= before / after
      if (before <= 0) {
        thresholdRatio = 0;
        alwaysProfitable = true;
      } else {
        const diff = snapZero(before - after, scale);
        const raw = diff === 0 ? 1 : safeDiv(before, after);
        if (raw !== null) {
          const snapped = snapNearOne(snapZero(raw, 1));
          thresholdRatio = Math.max(0, snapped);
          if (thresholdRatio > 1) {
            impossibleToBreakEven = true;
          }
        }
      }
    } else if (after === 0) {
      // Inequality: 0 >= before  <=>  before <= 0
      if (before < 0) {
        reducesLossOnly = true;
        alwaysProfitable = true;
      } else if (before > 0) {
        impossibleToBreakEven = true;
      }
    } else {
      // Negative denominator (after < 0): t * after >= before  <=>  t <= before / after
      if (before >= 0) {
        impossibleToBreakEven = true;
      } else {
        const diff = snapZero(before - after, scale);
        if (diff <= 0) {
          // before <= after < 0 => t <= before/after >= 1, holds across [0, 1]
          reducesLossOnly = true;
          alwaysProfitable = diff < 0;
          maxRetentionRatio = 1;
        } else {
          // after < before < 0 => t <= before / after in (0, 1); gift is worse per visit,
          // so delta >= 0 holds only at retention <= maxRetentionRatio via loss reduction.
          const upper = safeDiv(before, after);
          reducesLossOnly = true;
          maxRetentionRatio = upper !== null ? Math.min(1, Math.max(0, snapNearOne(upper))) : null;
        }
      }
    }
  }

  let min: number | null = null;
  if (thresholdRatio !== null && thresholdRatio <= 1 && count > 0) {
    if (delta(1) < 0) {
      // Exact cash-flow check: even 100% retention loses money, so break-even is impossible (Pass 3 P1-1)
      impossibleToBreakEven = true;
      thresholdRatio = safeDiv(before, after) ?? thresholdRatio;
      min = null;
    } else {
      let candidate = Math.min(count, Math.max(0, ceilTolerant(count * thresholdRatio, 1e-11)));
      // Reconcile boundary integer directly against tolerant contribution delta (P1-A)
      while (candidate > 0 && delta((candidate - 1) / count) >= 0) {
        candidate -= 1;
      }
      while (candidate < count && delta(candidate / count) < 0) {
        candidate += 1;
      }
      min = candidate;
    }
  }

  const points =
    min === null || count === 0 ? [] : [...new Set([min - 1, min, count])].filter((n) => n >= 0);

  return {
    discountedClientsCount: count,
    expectedAffectedClients: affected,
    expectedRetainedClients: hasDiscount ? Number((affected * retentionShare).toPrecision(14)) : 0,
    thresholdRatio,
    maxRetentionRatio,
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
  effectiveIfGiftOn: number,
  giftDelta: number,
  revenueScale: number,
): Record<LeverId, LeverImpact> {
  const { newClients, discountRate, dormantBase, repeatRate, enabledLevers, assumptions: a } = inputs;
  const noClients = newClients === 0 ? 'Укажите число новых клиентов.' : null;
  const noDiscount =
    discountRate === 0 || a.discountShare === 0 ? 'Скидка сейчас не применяется.' : null;
  const welcomeLift = snapZero(Math.min(a.welcomeDeltaRepeat, Math.max(0, 1 - repeatRate)), 1);

  const welcomeUnit = snapZero(
    welcomeLift * contribution - a.welcomeCostPerClient,
    Math.max(1, contribution, a.welcomeCostPerClient),
  );
  const upsellUnit = snapZero(
    a.upsellAttachRate * a.upsellNetContribution,
    Math.max(1, a.upsellNetContribution),
  );
  const referralUnit = snapZero(
    a.referralRate * contribution - a.referralCostPerClient,
    Math.max(1, contribution, a.referralCostPerClient),
  );
  const reactivationUnit = snapZero(
    a.reactivationRate * contribution - a.reactivationCostPerContact,
    Math.max(1, contribution, a.reactivationCostPerContact),
  );

  // True aggregate incremental impact of turning `gift` ON includes downstream cohort drop
  // on already-enabled welcome/upsell/referral levers (P1-D).
  const downstreamEnabledPerClient =
    (enabledLevers.welcome ? welcomeUnit : 0) +
    (enabledLevers.upsell ? upsellUnit : 0) +
    (enabledLevers.referral ? referralUnit : 0);
  const giftAggregateIfEnabledMonthly = snapZero(
    giftDelta + (effectiveIfGiftOn - newClients) * downstreamEnabledPerClient,
    Math.max(1, revenueScale),
  );

  function lever(
    id: LeverId,
    mechanicSlug: MechanicSlug,
    title: string,
    subtitle: string,
    assumptionSummary: string,
    effect: (clients: number) => number,
    disabledReason = noClients,
    overrideIncrementalIfEnabled?: number,
  ): LeverImpact {
    const isOneTime = id === 'reactivation';
    const multiplier = isOneTime ? 1 : 12;
    const enabled = enabledLevers[id];
    const isApplicable = disabledReason === null;
    const stepScale = isOneTime
      ? Math.max(1, dormantBase * Math.max(1, contribution, a.reactivationCostPerContact))
      : Math.max(1, revenueScale);
    const activeMonthly = isApplicable ? snapZero(effect(effectiveClients), stepScale) : 0;
    const monthlyCohortDelta = enabled && isApplicable ? activeMonthly : 0;
    const incrementalIfEnabledMonthly = isApplicable
      ? snapZero(overrideIncrementalIfEnabled ?? activeMonthly, stepScale)
      : 0;
    // Standalone opportunity vs original baseline cohort (never summed across levers).
    const standaloneMonthlyDelta = isApplicable ? snapZero(effect(newClients), stepScale) : 0;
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
      giftAggregateIfEnabledMonthly,
    ),
    welcome: lever(
      'welcome',
      'welcome',
      'Второй визит',
      'Предлагаем следующий шаг при первом знакомстве.',
      `Повтор с ${formatPct(repeatRate)} до ${formatPct(repeatRate + welcomeLift)} · ${formatRub(a.welcomeCostPerClient)} на клиента`,
      (n) => n * welcomeUnit,
    ),
    upsell: lever(
      'upsell',
      'line',
      'Дополнение к заказу',
      'Предлагаем одну подходящую услугу на выбор.',
      `Дополнительных покупок ${formatPct(a.upsellAttachRate)} · доход с дополнения ${formatRub(a.upsellNetContribution)}`,
      (n) => n * upsellUnit,
    ),
    referral: lever(
      'referral',
      'sarafan',
      'Рекомендации клиентов',
      'Даём повод переслать приглашение знакомым.',
      `Доп. оплат по рекомендации на 100 клиентов\u00A0— ${formatInt(a.referralRate * 100)} · расходы ${formatRub(a.referralCostPerClient)} на клиента`,
      (n) => n * referralUnit,
    ),
    reactivation: lever(
      'reactivation',
      'comeback',
      'Возврат спящих клиентов',
      'Один раз обращаемся к тем, кто давно не приходил.',
      `База ${formatInt(dormantBase)} · доп. оплат ${formatPct(a.reactivationRate, { decimals: 1 })} · контакт ${formatRub(a.reactivationCostPerContact)}`,
      () => dormantBase * reactivationUnit,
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
  const hasPromo = discountRate > 0 && a.discountShare > 0;
  const effectiveIfGiftOn = hasPromo
    ? newClients * (1 - a.discountShare + a.discountShare * a.retentionShare)
    : newClients;
  const effectiveCohortClients = enabledLevers.gift && hasPromo ? effectiveIfGiftOn : newClients;

  const levers = buildLevers(
    inputs,
    perVisit.fullContribution,
    effectiveCohortClients,
    effectiveIfGiftOn,
    retention.deltaAtCurrentRetention,
    revenueScale,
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
    capacityWarning:
      perVisit.requiredVolumeLift === null || perVisit.requiredVolumeLift >= 1 - 1e-12,
  };
}
