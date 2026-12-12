import { createInitialScenario, getPreset, NICHE_PRESETS } from '../content/presets';
import {
  LEVER_ORDER,
  PARAM_BOUNDS,
  type ChallengePayload,
  type DecodedHash,
  type ScenarioAssumptions,
  type ScenarioInputs,
} from '../contracts';
import { sanitizeScenario } from './validation';

const mainFields = {
  newClients: 'n',
  avgCheck: 'p',
  marginRate: 'm',
  repeatRate: 'r',
  dormantBase: 'D',
  discountRate: 'd',
} as const;
const assumptionFields = {
  discountShare: 'q',
  proportionalCostShare: 's',
  giftCost: 'g',
  giftPerceivedValue: 'v',
  retentionShare: 't',
  welcomeDeltaRepeat: 'w',
  welcomeCostPerClient: 'wc',
  upsellAttachRate: 'a',
  upsellNetContribution: 'u',
  reactivationRate: 'z',
  reactivationCostPerContact: 'e',
  referralRate: 'f',
  referralCostPerClient: 'j',
  fixedCostsMonthly: 'k',
} as const satisfies Record<Exclude<keyof ScenarioAssumptions, 'selectedRewriteId'>, string>;
const fields = {
  ...mainFields,
  ...assumptionFields,
} satisfies Record<keyof typeof PARAM_BOUNDS, string>;
type Field = keyof typeof fields;
const fieldNames = Object.keys(fields) as Field[];
const scenarioKeys = new Set(['niche', ...Object.values(fields), 'l', 'rw']);
const challengeKeys = new Set(['niche', 'd', 'm', 'p', 'g']);

function isAssumption(key: Field): key is Exclude<keyof ScenarioAssumptions, 'selectedRewriteId'> {
  return Object.hasOwn(assumptionFields, key);
}

function shiftExponent(text: string, shift: number): string {
  const [mantissa, exponent = '0'] = text.toLowerCase().split('e');
  return `${mantissa}e${Number(exponent) + shift}`;
}

function percent(value: number): string {
  const exact = shiftExponent(String(value), 2);
  const compact = String(Number(exact));
  return Number(shiftExponent(compact, -2)) === value ? compact : exact;
}

export function encodeScenarioHash(inputs: ScenarioInputs): string {
  const clean = sanitizeScenario(inputs);
  const defaults = createInitialScenario(clean.niche);
  const params = new URLSearchParams({ niche: clean.niche });
  for (const key of fieldNames) {
    const value = isAssumption(key) ? clean.assumptions[key] : clean[key];
    const initial = isAssumption(key) ? defaults.assumptions[key] : defaults[key];
    if (value === null || value === initial) continue;
    params.set(fields[key], PARAM_BOUNDS[key].max <= 1 ? percent(value) : String(value));
  }
  const preset = getPreset(clean.niche);
  const inferredRewriteId =
    preset.rewrites.find(
      (item) =>
        item.giftCost === clean.assumptions.giftCost &&
        item.perceivedValue === clean.assumptions.giftPerceivedValue,
    )?.id ??
    preset.rewrites[0]?.id ??
    null;
  if (
    clean.assumptions.selectedRewriteId &&
    (clean.assumptions.selectedRewriteId !== defaults.assumptions.selectedRewriteId ||
      clean.assumptions.selectedRewriteId !== inferredRewriteId)
  ) {
    params.set('rw', clean.assumptions.selectedRewriteId);
  }
  const mask = LEVER_ORDER.reduce(
    (bits, id, index) => (clean.enabledLevers[id] ? bits | (1 << index) : bits),
    0,
  );
  params.set('l', String(mask));
  return '#v1?' + params.toString();
}

export function encodeChallengeHash(payload: ChallengePayload): string {
  const params = new URLSearchParams({
    niche: payload.niche,
    d: percent(payload.discountRate),
    m: percent(payload.marginRate),
    p: String(payload.avgCheck),
    g: String(payload.giftCost),
  });
  return '#challenge?' + params.toString();
}

function invalid(reason: string): DecodedHash {
  return { kind: 'invalid', warning: reason + ' Открыт исходный пример расчёта.' };
}

const decimal = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function decodeHash(rawHash: string): DecodedHash {
  if (!rawHash || rawHash === '#') return { kind: 'empty' };
  if (typeof rawHash !== 'string' || rawHash.length > 1024) {
    return invalid('Ссылка слишком длинная.');
  }
  const match = /^#(v1|challenge)\?([^?#]+)$/.exec(rawHash);
  if (!match) return invalid('Ссылка повреждена или устарела.');
  const challenge = match[1] === 'challenge';
  const params = new URLSearchParams(match[2]);
  const allowed = challenge ? challengeKeys : scenarioKeys;
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (!allowed.has(key) || seen.has(key)) {
      return invalid('В ссылке есть лишние или повторяющиеся параметры.');
    }
    seen.add(key);
  }
  const niche = NICHE_PRESETS.find((item) => item.id === params.get('niche'));
  if (!niche) return invalid('Не удалось определить нишу.');
  if (challenge && seen.size !== challengeKeys.size) {
    return invalid('В вопросе не хватает данных.');
  }

  const inputs = createInitialScenario(niche.id);
  for (const key of fieldNames) {
    const raw = params.get(fields[key]);
    if (raw === null) continue;
    if (!decimal.test(raw)) return invalid('Не удалось прочитать число в ссылке.');
    const { min, max } = PARAM_BOUNDS[key];
    const value = Number(max <= 1 ? shiftExponent(raw, -2) : raw);
    if (!Number.isFinite(value)) return invalid('Число в ссылке слишком велико.');
    if (value < min || value > max) {
      return invalid('Часть значений в ссылке вышла за допустимые пределы.');
    }
    if (isAssumption(key)) inputs.assumptions[key] = value;
    else inputs[key] = value;
  }

  const rw = params.get('rw');
  if (rw !== null) {
    if (!niche.rewrites.some((item) => item.id === rw)) {
      return invalid('В ссылке указан неизвестный вариант подарка.');
    }
    inputs.assumptions.selectedRewriteId = rw;
  } else if (!challenge && (params.has('g') || params.has('v'))) {
    // Allow legacy #v1?...&g=180&v=700 links without rw to infer the matching offer cleanly.
    inputs.assumptions.selectedRewriteId = null;
  }

  const mask = params.get('l');
  if (mask !== null) {
    if (!/^\d+$/.test(mask) || Number(mask) >= 1 << LEVER_ORDER.length) {
      return invalid('Неверно выбраны рычаги роста.');
    }
    LEVER_ORDER.forEach((id, index) => {
      inputs.enabledLevers[id] = Boolean(Number(mask) & (1 << index));
    });
  }

  if (challenge) {
    inputs.assumptions.proportionalCostShare = 0;
  }

  const maxProportional = Math.max(0, Number((1 - inputs.marginRate).toPrecision(14)));
  if (
    !challenge &&
    params.has('s') &&
    inputs.assumptions.proportionalCostShare > maxProportional + 1e-12
  ) {
    return invalid('Доля расходов от чека в ссылке противоречит маржинальности.');
  }

  const clean = sanitizeScenario(inputs);
  if (challenge) {
    const {
      niche: cleanNiche,
      discountRate,
      marginRate,
      avgCheck,
      assumptions: { giftCost },
    } = clean;
    return {
      kind: 'challenge',
      challenge: { niche: cleanNiche, discountRate, marginRate, avgCheck, giftCost },
      warning: null,
    };
  }
  return { kind: 'scenario', inputs: clean, warning: null };
}
