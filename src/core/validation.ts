import { createInitialScenario, getPreset } from '../content/presets';
import { LEVER_ORDER, PARAM_BOUNDS, type ScenarioInputs } from '../contracts';

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Number.isFinite(numeric) ? numeric : min));
}

export function sanitizeScenario(inputs: ScenarioInputs): ScenarioInputs {
  const clean = createInitialScenario(inputs?.niche);
  const preset = getPreset(clean.niche);
  const assumptions = clean.assumptions;
  for (const key of Object.keys(PARAM_BOUNDS) as (keyof typeof PARAM_BOUNDS)[]) {
    const { min, max } = PARAM_BOUNDS[key];
    if (key === 'fixedCostsMonthly') {
      const fixed = inputs?.assumptions?.fixedCostsMonthly;
      assumptions.fixedCostsMonthly =
        typeof fixed === 'number' && Number.isFinite(fixed)
          ? clampNumber(fixed, min, max, min)
          : null;
    } else if (
      key === 'newClients' ||
      key === 'avgCheck' ||
      key === 'marginRate' ||
      key === 'repeatRate' ||
      key === 'dormantBase' ||
      key === 'discountRate'
    ) {
      clean[key] = clampNumber(inputs?.[key], min, max, clean[key]);
    } else {
      assumptions[key] = clampNumber(inputs?.assumptions?.[key], min, max, assumptions[key]);
    }
  }
  assumptions.proportionalCostShare = Math.min(
    assumptions.proportionalCostShare,
    Math.max(0, 1 - clean.marginRate),
  );

  const requestedRewrite = inputs?.assumptions?.selectedRewriteId;
  if (
    typeof requestedRewrite === 'string' &&
    preset.rewrites.some((item) => item.id === requestedRewrite)
  ) {
    assumptions.selectedRewriteId = requestedRewrite;
  } else {
    const inferred = preset.rewrites.find(
      (item) =>
        item.giftCost === assumptions.giftCost &&
        item.perceivedValue === assumptions.giftPerceivedValue,
    );
    assumptions.selectedRewriteId = inferred?.id ?? preset.rewrites[0]?.id ?? null;
  }

  for (const id of LEVER_ORDER) {
    const enabled = inputs?.enabledLevers?.[id];
    if (typeof enabled === 'boolean') clean.enabledLevers[id] = enabled;
  }
  return clean;
}
