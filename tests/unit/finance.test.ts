import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createInitialScenario, NICHE_PRESETS } from '../../src/content/presets';
import { LEVER_ORDER, PARAM_BOUNDS, type ScenarioInputs } from '../../src/contracts';
import { calculateReport } from '../../src/core/finance';
import { clampNumber, sanitizeScenario } from '../../src/core/validation';

const salon = () => createInitialScenario('salon');

function enableMask(inputs: ScenarioInputs, mask: number) {
  LEVER_ORDER.forEach((id, index) => { inputs.enabledLevers[id] = Boolean(mask & (1 << index)); });
}

describe('SPEC §3', () => {
  it('G1 reproduces the salon economics and both sides of the retention threshold', () => {
    const inputs = salon();
    expect(inputs).toMatchObject({
      newClients: 100, avgCheck: 3000, marginRate: 0.35, repeatRate: 0.4, dormantBase: 500, discountRate: 0.15,
      assumptions: { discountShare: 1, proportionalCostShare: 0, giftCost: 120, retentionShare: 1 },
    });
    const report = calculateReport(inputs);
    expect(report.perVisit).toMatchObject({
      fullContribution: 1050, discountLoss: 450, discountedContribution: 600, giftContribution: 930,
      lossShare: 450 / 1050, requiredVolumeLift: 0.75, giftLossShare: 120 / 1050, giftRequiredVolumeLift: 120 / 930,
    });
    expect(report.baselineMonthlyContribution).toBe(102000);
    expect(report.estimatedMonthlyRevenue).toBe(375000);
    expect(report.monthlyDiscountDrain).toBe(45000);
    expect(report.annualDiscountDrain).toBe(540000);
    expect(report.levers.gift.monthlyCohortDelta).toBe(33000);
    expect(report.retention).toMatchObject({
      discountedClientsCount: 100, thresholdRatio: 1020 / 1350, minRetainedClients: 76,
      maxAcceptableDropClients: 24, currentRetainedClients: 100, deltaAtCurrentRetention: 33000,
      impossibleToBreakEven: false, alwaysProfitable: false,
      boundaryPoints: [
        { retainedClients: 75, retentionShare: 0.75, deltaMonthly: -750 },
        { retainedClients: 76, retentionShare: 0.76, deltaMonthly: 600 },
        { retainedClients: 100, retentionShare: 1, deltaMonthly: 33000 },
      ],
    });
    for (const [retained, expected] of [[75, -750], [76, 600]] as const) {
      inputs.assumptions.retentionShare = retained / 100;
      const adjusted = calculateReport(inputs);
      expect(adjusted.levers.gift.monthlyCohortDelta).toBe(expected);
      expect(adjusted.retention.currentRetainedClients).toBe(retained);
      expect(adjusted.retention.deltaAtCurrentRetention).toBe(expected);
    }
  });

  it('G2 deducts the avoided proportional costs once', () => {
    const inputs = salon();
    inputs.marginRate = 0.45;
    inputs.assumptions.proportionalCostShare = 0.4;
    expect(calculateReport(inputs).perVisit).toMatchObject({
      fullContribution: 1350, discountLoss: 270, discountedContribution: 1080, lossShare: 0.2, requiredVolumeLift: 0.25,
    });
  });

  it('G3 refuses a volume target for zero or negative contribution', () => {
    const inputs = { ...salon(), avgCheck: 2000, marginRate: 0.2, discountRate: 0.2 };
    expect(calculateReport(inputs).perVisit).toMatchObject({
      fullContribution: 400, discountLoss: 400, discountedContribution: 0, discountMakesLoss: true, requiredVolumeLift: null,
    });
    inputs.discountRate = 0.4;
    expect(calculateReport(inputs).perVisit.requiredVolumeLift).toBeNull();
    expect(calculateReport(inputs).capacityWarning).toBe(true);
  });

  it('G4 applies even a large dormant base only once over twelve cohorts', () => {
    const inputs = salon();
    enableMask(inputs, 16);
    inputs.assumptions.reactivationRate = 0.06;
    inputs.assumptions.reactivationCostPerContact = 0;
    const report = calculateReport(inputs);
    expect(report.totalFirstCohortDelta).toBe(31500);
    expect(report.totalTwelveCohortDelta).toBe(31500);
    expect(report.levers.reactivation.standaloneTwelveCohortDelta).toBe(31500);
  });
});

describe('Cohorts and opportunities', () => {
  it.each(Array.from({ length: 32 }, (_, mask) => mask))('matches direct cash flows for mask %i', (mask) => {
    const inputs = salon();
    inputs.assumptions.discountShare = 0.5;
    inputs.assumptions.retentionShare = 0.75;
    inputs.assumptions.reactivationCostPerContact = 5;
    enableMask(inputs, mask);
    const report = calculateReport(inputs);
    const n = mask & 1 ? 87.5 : 100;
    const expected = [
      mask & 1 ? -375 : 0,
      mask & 2 ? n * (0.08 * 1050 - 30) : 0,
      mask & 4 ? n * 0.2 * 400 : 0,
      mask & 8 ? n * (0.06 * 1050 - 20) : 0,
      mask & 16 ? 500 * (0.06 * 1050 - 5) : 0,
    ];
    const annual = expected.map((amount, i) => amount * (i === 4 ? 1 : 12));
    const total = (array: number[]) => array.reduce((sum, x) => sum + x, 0);
    expect(report.effectiveCohortClients).toBe(n);
    expect(report.baselineMonthlyContribution).toBe(124500);
    expect(report.waterfall.map((step) => step.id)).toEqual(LEVER_ORDER);
    expect(report.waterfall.map((step) => step.deltaMonthly)).toEqual(expected);
    expect(report.waterfall.map((step) => step.deltaAnnual)).toEqual(annual);
    expect(report.totalFirstCohortDelta).toBe(total(expected));
    expect(report.totalTwelveCohortDelta).toBe(total(annual));
    expect(report.projectedMonthlyContribution).toBe(124500 + total(expected));
    expect(report.projectedTwelveCohortContribution).toBe(124500 * 12 + total(annual));
    expect(report.rankedOpportunities.map((item) => item.standaloneTwelveCohortDelta))
      .toEqual([96000, 64800, 51600, 29000, -4500]);
    expect(report.topOpportunityId).toBe('upsell');
  });

  it('prioritizes referrals for infrequent, high-value furniture orders', () => {
    const inputs = createInitialScenario('furniture');
    expect(inputs.repeatRate).toBe(0.1);
    expect(inputs.avgCheck).toBe(120000);
    expect(calculateReport(inputs).topOpportunityId).toBe('referral');
  });

  it('retains fractional expected flow and saturates the probability of a repeat at one', () => {
    const inputs = { ...salon(), newClients: 13, repeatRate: 0.95 };
    Object.assign(inputs.assumptions, { discountShare: 0.5, retentionShare: 0.5, welcomeDeltaRepeat: 0.45 });
    const report = calculateReport(inputs);
    expect(report.retention.discountedClientsCount).toBe(7);
    expect(report.effectiveCohortClients).toBe(9.75);
    expect(report.levers.welcome.monthlyCohortDelta).toBeCloseTo(9.75 * (0.05 * 1050 - 30), 9);
    expect(report.levers.gift.monthlyCohortDelta).toBeCloseTo(6.5 * (0.5 * (930 + 997.5) - (600 + 997.5)));
  });

  it('does not shrink traffic without a current promotion and reports zero affected clients (P2.6)', () => {
    for (const key of ['discountRate', 'discountShare'] as const) {
      const inputs = salon();
      if (key === 'discountRate') inputs.discountRate = 0;
      else inputs.assumptions.discountShare = 0;
      inputs.assumptions.retentionShare = 0;
      const report = calculateReport(inputs);
      expect(report.retention.thresholdRatio).toBeNull();
      expect(report.retention.discountedClientsCount).toBe(0);
      expect(report.retention.expectedAffectedClients).toBe(0);
      expect(report.levers.gift).toMatchObject({ isApplicable: false, standaloneMonthlyDelta: 0, monthlyCohortDelta: 0 });
      expect(report.effectiveCohortClients).toBe(100);
    }
  });

  it('handles floating-point zero contribution and boundary ratios cleanly (P1.2)', () => {
    const zeroCase = salon();
    zeroCase.marginRate = 0.17;
    zeroCase.discountRate = 0.2;
    zeroCase.assumptions.proportionalCostShare = 0.15;
    zeroCase.repeatRate = 0;
    const zeroReport = calculateReport(zeroCase);
    expect(zeroReport.perVisit.discountedContribution).toBe(0);
    expect(zeroReport.perVisit.discountMakesLoss).toBe(true);
    expect(zeroReport.perVisit.discountBreaksEvenZero).toBe(true);
    expect(zeroReport.perVisit.requiredVolumeLift).toBeNull();
    expect(zeroReport.retention.minRetainedClients).toBe(0);
    expect(zeroReport.retention.alwaysProfitable).toBe(true);

    const equalCost = salon();
    equalCost.marginRate = 0.05;
    equalCost.discountRate = 0.2;
    equalCost.assumptions.proportionalCostShare = 0.8;
    equalCost.assumptions.giftCost = 120;
    const eqReport = calculateReport(equalCost);
    expect(eqReport.retention.thresholdRatio).toBe(1);
    expect(eqReport.retention.impossibleToBreakEven).toBe(false);
    expect(eqReport.retention.minRetainedClients).toBe(100);
  });

  it('classifies negative retention denominators as loss-reducing instead of impossible (P1.4)', () => {
    const inputs = { ...salon(), avgCheck: 2000, marginRate: 0.2, discountRate: 0.4, repeatRate: 0 };
    inputs.assumptions.giftCost = 600;
    const report = calculateReport(inputs);
    expect(report.perVisit.discountedContribution).toBe(-400);
    expect(report.perVisit.giftContribution).toBe(-200);
    expect(report.retention.thresholdRatio).toBeNull();
    expect(report.retention.reducesLossOnly).toBe(true);
    expect(report.retention.impossibleToBreakEven).toBe(false);
    expect(report.retention.alwaysProfitable).toBe(true);
    expect(report.retention.deltaAtCurrentRetention).toBe(20000);
  });

  it('normalizes fractional cohort counts and reports current-cohort incremental effect for disabled levers (P2.6, P2.8)', () => {
    const frac = salon();
    frac.newClients = 90;
    frac.assumptions.discountShare = 0.35;
    const fracReport = calculateReport(frac);
    expect(fracReport.retention.expectedAffectedClients).toBe(31.5);
    expect(fracReport.retention.discountedClientsCount).toBe(32);

    const tiny = salon();
    tiny.newClients = 5;
    tiny.assumptions.discountShare = 0.05;
    const tinyReport = calculateReport(tiny);
    expect(tinyReport.retention.expectedAffectedClients).toBe(0.25);
    expect(tinyReport.levers.gift.isApplicable).toBe(true);

    const zeroRet = salon();
    zeroRet.assumptions.retentionShare = 0;
    zeroRet.enabledLevers.upsell = false;
    const zeroRetReport = calculateReport(zeroRet);
    expect(zeroRetReport.effectiveCohortClients).toBe(0);
    expect(zeroRetReport.levers.upsell.standaloneTwelveCohortDelta).toBe(96000);
    expect(zeroRetReport.levers.upsell.incrementalIfEnabledMonthly).toBe(0);
    expect(zeroRetReport.levers.upsell.incrementalIfEnabledTwelve).toBe(0);
  });

  it('resolves Pass 2 boundary precision, negative-denominator upper bound, and disabled gift aggregate impact (P1-A, P1-C, P1-D)', () => {
    // P1-A1: #v1?niche=salon&m=14.2&d=14.1&r=0&g=422&t=75 -> exact 75% threshold
    const edgeThreshold = salon();
    edgeThreshold.marginRate = 0.142;
    edgeThreshold.discountRate = 0.141;
    edgeThreshold.repeatRate = 0;
    edgeThreshold.assumptions.giftCost = 422;
    edgeThreshold.assumptions.retentionShare = 0.75;
    const edgeReport = calculateReport(edgeThreshold);
    expect(edgeReport.retention.minRetainedClients).toBe(75);
    expect(edgeReport.retention.deltaAtCurrentRetention).toBe(0);

    // P1-A2: #v1?niche=salon&m=34&d=20&s=15 -> exact 100% lift triggers capacityWarning
    const exact100 = salon();
    exact100.marginRate = 0.34;
    exact100.discountRate = 0.2;
    exact100.assumptions.proportionalCostShare = 0.15;
    const exact100Report = calculateReport(exact100);
    expect(exact100Report.perVisit.requiredVolumeLift).toBe(1);
    expect(exact100Report.capacityWarning).toBe(true);

    // P1-A3: #v1?niche=salon&m=20&p=2500&r=94&w=8&wc=30&d=0&a=0&f=0&D=0 -> zero welcome gain, no positive top lever
    const zeroWelcome = salon();
    zeroWelcome.marginRate = 0.2;
    zeroWelcome.avgCheck = 2500;
    zeroWelcome.repeatRate = 0.94;
    zeroWelcome.discountRate = 0;
    zeroWelcome.dormantBase = 0;
    zeroWelcome.assumptions.welcomeDeltaRepeat = 0.08;
    zeroWelcome.assumptions.welcomeCostPerClient = 30;
    zeroWelcome.assumptions.upsellAttachRate = 0;
    zeroWelcome.assumptions.referralRate = 0;
    const zeroWelcomeReport = calculateReport(zeroWelcome);
    expect(zeroWelcomeReport.levers.welcome.standaloneTwelveCohortDelta).toBe(0);
    expect(zeroWelcomeReport.topOpportunityId).toBeNull();

    // P1-C: #v1?niche=salon&p=2000&m=20&d=40&r=0&g=1000&t=50 -> negative denominator with upper bound 2/3
    const negUpper = { ...salon(), avgCheck: 2000, marginRate: 0.2, discountRate: 0.4, repeatRate: 0 };
    negUpper.assumptions.giftCost = 1000;
    negUpper.assumptions.retentionShare = 0.5;
    const negUpperReport = calculateReport(negUpper);
    expect(negUpperReport.retention.impossibleToBreakEven).toBe(false);
    expect(negUpperReport.retention.alwaysProfitable).toBe(false);
    expect(negUpperReport.retention.reducesLossOnly).toBe(true);
    expect(negUpperReport.retention.maxRetentionRatio).toBeCloseTo(2 / 3, 9);
    expect(negUpperReport.retention.deltaAtCurrentRetention).toBe(10000);

    // P1-D: #v1?niche=salon&t=76&l=30 -> disabled gift incremental impact matches actual total delta (-43,776)
    const giftOff = salon();
    giftOff.assumptions.retentionShare = 0.76;
    enableMask(giftOff, 30);
    const reportOff = calculateReport(giftOff);
    const giftOn = salon();
    giftOn.assumptions.retentionShare = 0.76;
    enableMask(giftOn, 31);
    const reportOn = calculateReport(giftOn);
    expect(reportOff.levers.gift.standaloneTwelveCohortDelta).toBe(7200);
    expect(reportOff.levers.gift.incrementalIfEnabledTwelve).toBe(
      reportOn.totalTwelveCohortDelta - reportOff.totalTwelveCohortDelta,
    );
    expect(reportOff.levers.gift.incrementalIfEnabledTwelve).toBe(-43776);

    // Pass 3 P1-1: #v1?niche=salon&n=5000&p=210600&m=80&d=10.1&s=1.7&g=20909 (-1 RUB at 100% -> impossible)
    const tightLoss = salon();
    tightLoss.newClients = 5000;
    tightLoss.avgCheck = 210600;
    tightLoss.marginRate = 0.8;
    tightLoss.discountRate = 0.101;
    tightLoss.assumptions.proportionalCostShare = 0.017;
    tightLoss.assumptions.giftCost = 20909;
    const tightReport = calculateReport(tightLoss);
    expect(tightReport.retention.deltaAtCurrentRetention).toBeCloseTo(-1, 4);
    expect(tightReport.retention.impossibleToBreakEven).toBe(true);
    expect(tightReport.retention.minRetainedClients).toBeNull();

    // Pass 3 P2-5: unrelated large dormantBase must NOT suppress genuine +1.20 RUB/yr gift opportunity
    const bigDormant = salon();
    bigDormant.newClients = 1;
    bigDormant.avgCheck = 290001;
    bigDormant.marginRate = 0.95;
    bigDormant.discountRate = 0.1;
    bigDormant.dormantBase = 50000;
    bigDormant.assumptions.giftCost = 29000;
    bigDormant.assumptions.welcomeDeltaRepeat = 0;
    bigDormant.assumptions.referralRate = 0;
    bigDormant.assumptions.upsellAttachRate = 0;
    bigDormant.assumptions.reactivationRate = 0;
    enableMask(bigDormant, 1);
    const bigDormantReport = calculateReport(bigDormant);
    expect(bigDormantReport.levers.gift.twelveCohortDelta).toBeCloseTo(1.2, 6);
    expect(bigDormantReport.topOpportunityId).toBe('gift');
  });

  it('handles the retention endpoints, a prohibitive gift and a nonpositive denominator', () => {
    const inputs = salon();
    inputs.assumptions.giftCost = 450;
    const exact = calculateReport(inputs);
    expect(exact.retention.boundaryPoints.map((p) => p.retainedClients)).toEqual([99, 100]);
    expect(exact.retention.minRetainedClients).toBe(100);
    inputs.assumptions.giftCost = 451;
    expect(calculateReport(inputs).retention).toMatchObject({ impossibleToBreakEven: true, minRetainedClients: null });
    inputs.assumptions.giftCost = 1470;
    const expensive = calculateReport(inputs);
    expect(expensive.perVisit.giftRequiredVolumeLift).toBeNull();
    expect(expensive.retention).toMatchObject({ impossibleToBreakEven: true, thresholdRatio: null, boundaryPoints: [] });
    inputs.assumptions.giftCost = 0;
    inputs.discountRate = 0.5;
    const loss = calculateReport(inputs);
    expect(loss.perVisit.giftRequiredVolumeLift).toBe(0);
    expect(loss.retention).toMatchObject({ alwaysProfitable: true, thresholdRatio: 0, minRetainedClients: 0 });
    expect(loss.retention.boundaryPoints.map((p) => p.retainedClients)).toEqual([0, 100]);
  });

  it('never asks for an extra client at a whole-number threshold', () => {
    const inputs = { ...salon(), repeatRate: 0, marginRate: 0.2, discountRate: 0.09 };
    inputs.assumptions.giftCost = 0;
    const { retention } = calculateReport(inputs);
    expect(retention.thresholdRatio).toBe(0.55);
    expect(retention.minRetainedClients).toBe(55);
    expect(retention.boundaryPoints.map((pt) => pt.retainedClients)).toEqual([54, 55, 100]);
    expect(retention.boundaryPoints[1]?.deltaMonthly).toBe(0);
    inputs.assumptions.giftCost = 0.01;
    expect(calculateReport(inputs).retention.minRetainedClients).toBe(56);
  });

  it('works without traffic and keeps fixed costs separate from contributions', () => {
    const inputs = salon();
    expect(calculateReport(inputs).operatingProfit).toBeNull();
    inputs.assumptions.fixedCostsMonthly = 110000;
    const report = calculateReport(inputs);
    expect(report.operatingProfit).toMatchObject({ baselineMonthly: -8000, turnsPositive: true, deltaPct: null });
    expect(report.operatingProfit?.projectedMonthly).toBe(report.totalFirstCohortDelta - 8000);
    inputs.newClients = 0;
    expect(calculateReport(inputs).topOpportunityId).toBe('reactivation');
    inputs.dormantBase = 0;
    const empty = calculateReport(inputs);
    expect(empty.topOpportunityId).toBeNull();
    expect(empty.monthlyDeltaPct).toBeNull();
    expect(empty.retention.minRetainedClients).toBeNull();
    expect(empty.totalFirstCohortDelta).toBe(0);
  });
});

function allFinite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (value !== null && typeof value === 'object') return Object.values(value).every(allFinite);
  return true;
}

describe('Input boundaries and invariants', () => {
  it('protects defaults against mutation, clamps costs and replaces non-finite values', () => {
    expect(clampNumber(undefined, 0, 10, 3)).toBe(3);
    expect(clampNumber(NaN, 0, 10, 12)).toBe(10);
    const raw = salon();
    raw.marginRate = 0.9;
    raw.avgCheck = Infinity;
    raw.newClients = -10;
    raw.assumptions.fixedCostsMonthly = -Infinity;
    raw.assumptions.upsellAttachRate = NaN;
    raw.assumptions.proportionalCostShare = 0.8;
    raw.enabledLevers.gift = false;
    const clean = sanitizeScenario(raw);
    expect(clean.assumptions.proportionalCostShare).toBe(1 - 0.9);
    expect(clean.assumptions.fixedCostsMonthly).toBeNull();
    expect(clean.assumptions.upsellAttachRate).toBe(0.2);
    expect(clean.avgCheck).toBe(3000);
    expect(clean.newClients).toBe(0);
    expect(raw.assumptions.proportionalCostShare).toBe(0.8);
    expect(salon().enabledLevers.gift).toBe(true);
    expect(salon().assumptions.proportionalCostShare).toBe(0);
    expect(allFinite(calculateReport(raw))).toBe(true);
  });

  it('reconciles both waterfall horizons and keeps every report finite across 2500 scenarios', () => {
    const amount = (key: keyof typeof PARAM_BOUNDS) => {
      const { max, min, step } = PARAM_BOUNDS[key];
      return fc.integer({ min: -1, max: Math.ceil((max - min) / step) + 1 }).map((n) => min + n * step);
    };
    const rawInputs: fc.Arbitrary<ScenarioInputs> = fc.record({
      niche: fc.constantFrom(...NICHE_PRESETS.map((p) => p.id)),
      newClients: amount('newClients'), avgCheck: amount('avgCheck'), marginRate: amount('marginRate'),
      repeatRate: amount('repeatRate'), dormantBase: amount('dormantBase'), discountRate: amount('discountRate'),
      assumptions: fc.record({
        discountShare: amount('discountShare'), proportionalCostShare: amount('proportionalCostShare'),
        retentionShare: amount('retentionShare'), giftCost: amount('giftCost'), giftPerceivedValue: amount('giftPerceivedValue'),
        welcomeDeltaRepeat: amount('welcomeDeltaRepeat'), welcomeCostPerClient: amount('welcomeCostPerClient'),
        upsellAttachRate: amount('upsellAttachRate'), upsellNetContribution: amount('upsellNetContribution'),
        reactivationRate: amount('reactivationRate'), reactivationCostPerContact: amount('reactivationCostPerContact'),
        referralRate: amount('referralRate'), referralCostPerClient: amount('referralCostPerClient'),
        fixedCostsMonthly: fc.option(amount('fixedCostsMonthly')),
        selectedRewriteId: fc.constant(null),
      }),
      enabledLevers: fc.record({
        gift: fc.boolean(), welcome: fc.boolean(), upsell: fc.boolean(), referral: fc.boolean(), reactivation: fc.boolean(),
      }),
    });
    fc.assert(fc.property(rawInputs, (raw) => {
      const report = calculateReport(raw);
      const { sanitizedInputs: x, waterfall, retention, levers } = report;
      if (!allFinite(report) || x.assumptions.proportionalCostShare > 1 - x.marginRate) return false;
      if (report.effectiveCohortClients < 0 || report.effectiveCohortClients > x.newClients) return false;
      if (retention.minRetainedClients !== null && (retention.minRetainedClients < 0
        || retention.minRetainedClients > retention.discountedClientsCount)) return false;
      let monthly = 0;
      let annual = 0;
      for (const step of waterfall) {
        if (step.startMonthly !== report.baselineMonthlyContribution + monthly
          || step.startAnnual !== report.baselineTwelveCohortContribution + annual) return false;
        if (!x.enabledLevers[step.id] && step.deltaMonthly !== 0) return false;
        if (step.deltaAnnual !== step.deltaMonthly * (step.id === 'reactivation' ? 1 : 12)) return false;
        monthly += step.deltaMonthly;
        annual += step.deltaAnnual;
        if (step.endMonthly !== report.baselineMonthlyContribution + monthly
          || step.endAnnual !== report.baselineTwelveCohortContribution + annual) return false;
      }
      return monthly === report.totalFirstCohortDelta && annual === report.totalTwelveCohortDelta
        && waterfall.at(-1)?.endMonthly === report.projectedMonthlyContribution
        && waterfall.at(-1)?.endAnnual === report.projectedTwelveCohortContribution
        && levers.reactivation.monthlyCohortDelta === levers.reactivation.twelveCohortDelta;
    }), { numRuns: 2500, seed: 6257 });
  });
});
