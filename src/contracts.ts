export type NicheId =
  | 'salon'
  | 'clinic'
  | 'coffee'
  | 'fitness'
  | 'detailing'
  | 'kids'
  | 'furniture'
  | 'custom';

export type LeverId =
  | 'gift'
  | 'welcome'
  | 'upsell'
  | 'referral'
  | 'reactivation';

export const LEVER_ORDER: readonly LeverId[] = [
  'gift',
  'welcome',
  'upsell',
  'referral',
  'reactivation',
] as const;

export type MechanicSlug =
  | 'value'
  | 'welcome'
  | 'comeback'
  | 'line'
  | 'sarafan'
  | 'partners'
  | 'care'
  | 'thanks';

export interface StudioMechanic {
  slug: MechanicSlug;
  title: string;
  shortDesc: string;
  url: string;
  category: string;
}

export interface ScenarioAssumptions {
  /** Share of new clients receiving the discount (0..1) */
  discountShare: number;
  /** Share of variable costs tied to discounted check, e.g. master % + acquiring (0..1, clamped <= 1 - marginRate) */
  proportionalCostShare: number;
  /** Actual cost of complimentary gift (materials + labor), RUB */
  giftCost: number;
  /** Perceived client value of the complimentary gift, RUB */
  giftPerceivedValue: number;
  /** Retained share of discounted clients when replacing discount with gift (0..1) */
  retentionShare: number;
  /** Incremental repeat probability from welcome touchpoint (0..0.5) */
  welcomeDeltaRepeat: number;
  /** Welcome pack / touchpoint cost per client, RUB */
  welcomeCostPerClient: number;
  /** Incremental add-on attach rate (0..1) */
  upsellAttachRate: number;
  /** Net contribution per add-on, RUB */
  upsellNetContribution: number;
  /** Incremental one-time conversion rate of dormant base (0..0.5) */
  reactivationRate: number;
  /** Outreach cost per dormant contact, RUB */
  reactivationCostPerContact: number;
  /** Incremental referred clients per active client (0..0.5) */
  referralRate: number;
  /** Referral ritual / thank-you cost per client, RUB */
  referralCostPerClient: number;
  /** Optional monthly fixed costs to show operating profit context */
  fixedCostsMonthly: number | null;
  /** Explicitly selected gift-rewrite option id for the current niche */
  selectedRewriteId?: string | null;
}

export interface ScenarioInputs {
  niche: NicheId;
  /** New paying clients per month */
  newClients: number;
  /** Average full-price check before discount, RUB */
  avgCheck: number;
  /** Contribution margin at full price (0.05..0.95) */
  marginRate: number;
  /** Baseline probability of a subsequent full-price visit (0..0.95) */
  repeatRate: number;
  /** Distinct dormant clients with contact info */
  dormantBase: number;
  /** Current discount rate (0..0.5) */
  discountRate: number;
  assumptions: ScenarioAssumptions;
  enabledLevers: Record<LeverId, boolean>;
}

export interface ParamBound {
  min: number;
  max: number;
  step: number;
}

export const PARAM_BOUNDS = {
  newClients: { min: 0, max: 5000, step: 5 },
  avgCheck: { min: 100, max: 300_000, step: 100 },
  marginRate: { min: 0.05, max: 0.95, step: 0.01 },
  repeatRate: { min: 0, max: 0.95, step: 0.01 },
  dormantBase: { min: 0, max: 50_000, step: 50 },
  discountRate: { min: 0, max: 0.5, step: 0.01 },
  discountShare: { min: 0, max: 1, step: 0.05 },
  proportionalCostShare: { min: 0, max: 0.95, step: 0.05 },
  giftCost: { min: 0, max: 50_000, step: 20 },
  giftPerceivedValue: { min: 0, max: 100_000, step: 100 },
  retentionShare: { min: 0, max: 1, step: 0.01 },
  welcomeDeltaRepeat: { min: 0, max: 0.5, step: 0.01 },
  welcomeCostPerClient: { min: 0, max: 5000, step: 10 },
  upsellAttachRate: { min: 0, max: 1, step: 0.01 },
  upsellNetContribution: { min: 0, max: 50_000, step: 50 },
  reactivationRate: { min: 0, max: 0.5, step: 0.005 },
  reactivationCostPerContact: { min: 0, max: 500, step: 5 },
  referralRate: { min: 0, max: 0.5, step: 0.01 },
  referralCostPerClient: { min: 0, max: 5000, step: 20 },
  fixedCostsMonthly: { min: 0, max: 50_000_000, step: 10_000 },
} as const satisfies Record<string, ParamBound>;

export interface GiftOfferRewrite {
  id: string;
  promoLabel: string;
  promoDiscountRate: number;
  giftTitle: string;
  giftCost: number;
  perceivedValue: number;
  clientWording: string;
  adminPhrase: string;
}

export interface NichePreset {
  id: NicheId;
  name: string;
  shortName: string;
  serviceNoun: string;
  serviceGenitive: string;
  partnerCategory: string;
  giftName: string;
  upsellName: string;
  defaults: Omit<ScenarioInputs, 'niche' | 'enabledLevers'>;
  rewrites: readonly GiftOfferRewrite[];
}

export interface PerVisitMetrics {
  fullContribution: number;
  discountLoss: number;
  discountedContribution: number;
  giftContribution: number;
  effectiveProportionalShare: number;
  /** Fraction of full contribution eaten by discount (L / C) */
  lossShare: number | null;
  /** Additional volume needed to break even on discount (L / B), null if B <= 0 */
  requiredVolumeLift: number | null;
  /** Fraction of full contribution spent on gift (g / C) */
  giftLossShare: number | null;
  /** Additional volume needed to break even on gift (g / H), null if H <= 0 */
  giftRequiredVolumeLift: number | null;
  discountMakesLoss: boolean;
  discountBreaksEvenZero: boolean;
  giftMoreExpensiveThanDiscount: boolean;
}

export interface RetentionPoint {
  retainedClients: number;
  retentionShare: number;
  deltaMonthly: number;
}

export interface RetentionAnalysis {
  discountedClientsCount: number;
  expectedAffectedClients: number;
  expectedRetainedClients: number;
  thresholdRatio: number | null;
  maxRetentionRatio: number | null;
  minRetainedClients: number | null;
  maxAcceptableDropClients: number | null;
  currentRetainedClients: number;
  deltaAtCurrentRetention: number;
  impossibleToBreakEven: boolean;
  alwaysProfitable: boolean;
  reducesLossOnly: boolean;
  boundaryPoints: readonly RetentionPoint[];
}

export interface LeverImpact {
  id: LeverId;
  title: string;
  subtitle: string;
  assumptionSummary: string;
  mechanicSlug: MechanicSlug;
  enabled: boolean;
  isOneTime: boolean;
  isApplicable: boolean;
  disabledReason: string | null;
  /** Incremental contribution inside the currently active scenario */
  monthlyCohortDelta: number;
  twelveCohortDelta: number;
  /** Expected incremental impact of enabling this lever under the current retained cohort */
  incrementalIfEnabledMonthly: number;
  incrementalIfEnabledTwelve: number;
  /** Standalone impact vs baseline (never summed across levers) */
  standaloneMonthlyDelta: number;
  standaloneTwelveCohortDelta: number;
}

export interface WaterfallStep {
  id: LeverId;
  label: string;
  startMonthly: number;
  deltaMonthly: number;
  endMonthly: number;
  startAnnual: number;
  deltaAnnual: number;
  endAnnual: number;
  isOneTime: boolean;
  enabled: boolean;
}

export interface OperatingProfitContext {
  fixedCostsMonthly: number;
  baselineMonthly: number;
  projectedMonthly: number;
  turnsPositive: boolean;
  deltaPct: number | null;
}

export interface FinancialReport {
  sanitizedInputs: ScenarioInputs;
  perVisit: PerVisitMetrics;
  retention: RetentionAnalysis;
  baselineMonthlyContribution: number;
  baselineTwelveCohortContribution: number;
  estimatedMonthlyRevenue: number;
  monthlyDiscountDrain: number;
  annualDiscountDrain: number;
  effectiveCohortClients: number;
  levers: Record<LeverId, LeverImpact>;
  waterfall: readonly WaterfallStep[];
  totalFirstCohortDelta: number;
  totalTwelveCohortDelta: number;
  projectedMonthlyContribution: number;
  projectedTwelveCohortContribution: number;
  monthlyDeltaPct: number | null;
  twelveCohortDeltaPct: number | null;
  operatingProfit: OperatingProfitContext | null;
  rankedOpportunities: readonly LeverImpact[];
  topOpportunityId: LeverId | null;
  capacityWarning: boolean;
}

export interface ActionDay {
  dayLabel: string;
  title: string;
  detail: string;
  deliverable: string;
  relatedLever: LeverId;
}

export type ScriptCategory =
  | 'gift'
  | 'reactivation'
  | 'upsell'
  | 'review'
  | 'partner';

export interface ReadyScript {
  id: ScriptCategory;
  title: string;
  context: string;
  channel: string;
  text: string;
  mechanicSlug: MechanicSlug;
}

export interface ActionKit {
  focusLever: LeverId | null;
  focusHeadline: string;
  days: readonly ActionDay[];
  scripts: readonly ReadyScript[];
}

export interface ChallengePayload {
  niche: NicheId;
  discountRate: number;
  marginRate: number;
  avgCheck: number;
  giftCost: number;
}

export interface ChallengeQuestion {
  payload: ChallengePayload;
  prompt: string;
  options: readonly [number, number, number];
  correctVisits: number;
  lossSharePct: number;
  extraVisitsPct: number;
  revealText: string;
}

export type CardPrivacyMode = 'percent-only' | 'with-rubles';

export type ShareCardModel =
  | {
      mode: 'percent-only';
      nicheLabel: string;
      headlineFact: string;
      subFact: string;
      discountPctLabel: string;
      marginPctLabel: string;
      discountPct: number;
      marginPct: number;
      discountBreaksEvenZero: boolean;
      lossSharePct: number | null;
      requiredLiftPct: number | null;
      minRetainedOf100: number | null;
      topLeverTitle: string;
      footerLabel: string;
    }
  | {
      mode: 'with-rubles';
      nicheLabel: string;
      headlineFact: string;
      subFact: string;
      discountPctLabel: string;
      marginPctLabel: string;
      discountPct: number;
      marginPct: number;
      discountBreaksEvenZero: boolean;
      lossSharePct: number | null;
      requiredLiftPct: number | null;
      minRetainedOf100: number | null;
      monthlyDiscountDrainFormatted: string;
      twelveCohortPotentialFormatted: string;
      topLeverTitle: string;
      footerLabel: string;
    };

export type DecodedHash =
  | { kind: 'empty' }
  | { kind: 'scenario'; inputs: ScenarioInputs; warning: string | null }
  | { kind: 'challenge'; challenge: ChallengePayload; warning: string | null }
  | { kind: 'invalid'; warning: string };
