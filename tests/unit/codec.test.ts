import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createInitialScenario, NICHE_PRESETS } from '../../src/content/presets';
import { LEVER_ORDER } from '../../src/contracts';
import { decodeHash, encodeChallengeHash, encodeScenarioHash } from '../../src/core/codec';
import { sanitizeScenario } from '../../src/core/validation';

describe('Scenario URLs', () => {
  it('stores only changed fields and the five-bit lever mask for each preset', () => {
    for (const { id } of NICHE_PRESETS) {
      const inputs = createInitialScenario(id);
      for (let mask = 0; mask < 32; mask++) {
        LEVER_ORDER.forEach((lever, i) => { inputs.enabledLevers[lever] = Boolean(mask & (1 << i)); });
        const hash = encodeScenarioHash(inputs);
        expect(hash).toBe(`#v1?niche=${id}&l=${mask}`);
        expect(decodeHash(hash)).toEqual({ kind: 'scenario', inputs, warning: null });
      }
    }
  });

  it('keeps every assumption including zero fixed costs, decimal percentages and distinct n, d, D', () => {
    const inputs = createInitialScenario('coffee');
    Object.assign(inputs, {
      newClients: 17, avgCheck: 8765, marginRate: 0.29, repeatRate: 0.07, dormantBase: 812, discountRate: 0.14,
    });
    Object.assign(inputs.assumptions, {
      discountShare: 0.3, proportionalCostShare: 0.45, giftCost: 234, giftPerceivedValue: 890,
      retentionShare: 0.87, welcomeDeltaRepeat: 0.03, welcomeCostPerClient: 17, upsellAttachRate: 0.42,
      upsellNetContribution: 321, reactivationRate: 0.035, reactivationCostPerContact: 2.55,
      referralRate: 0.03, referralCostPerClient: 213, fixedCostsMonthly: 0,
    });
    const hash = encodeScenarioHash(inputs);
    expect(hash).toContain('n=17&p=8765&m=29&r=7&D=812&d=14');
    expect(hash).toContain('z=3.5');
    expect(hash.length).toBeLessThan(1024);
    expect(decodeHash(hash)).toEqual({ kind: 'scenario', inputs, warning: null });
    inputs.assumptions.fixedCostsMonthly = 271000;
    expect(decodeHash(encodeScenarioHash(inputs))).toEqual({ kind: 'scenario', inputs, warning: null });
  });

  it('round-trips arbitrary sanitized rates including the margin-dependent cost cap', () => {
    const fraction = fc.double({ min: 0, max: 1, noNaN: true });
    fc.assert(fc.property(fraction, fraction, fraction, (margin, cost, retention) => {
      const raw = createInitialScenario('salon');
      raw.marginRate = margin;
      raw.assumptions.proportionalCostShare = cost;
      raw.assumptions.retentionShare = retention;
      const clean = sanitizeScenario(raw);
      const decoded = decodeHash(encodeScenarioHash(raw));
      return decoded.kind === 'scenario' && decoded.warning === null
        && decoded.inputs.marginRate === clean.marginRate
        && decoded.inputs.assumptions.proportionalCostShare === clean.assumptions.proportionalCostShare
        && decoded.inputs.assumptions.retentionShare === clean.assumptions.retentionShare;
    }), { numRuns: 500, seed: 803 });
  });

  it('rejects out-of-range scenario hash parameters with a warning per SPEC §4 (P2.1)', () => {
    for (const bad of [
      '#v1?niche=kids&n=-1&p=400000&m=90&s=60&d=75&D=81000',
      '#v1?niche=salon&n=5001&d=45&l=1',
      '#v1?niche=salon&m=90&s=60',
      '#v1?niche=salon&d=51',
      '#v1?niche=salon&rw=nonexistent-id',
    ]) {
      expect(decodeHash(bad)).toEqual({ kind: 'invalid', warning: expect.any(String) });
    }
  });

  it('round-trips selectedRewriteId via rw parameter (P2.7)', () => {
    const inputs = createInitialScenario('salon');
    inputs.assumptions.selectedRewriteId = 'salon-sample';
    inputs.assumptions.giftCost = 200;
    const hash = encodeScenarioHash(inputs);
    expect(hash).toContain('rw=salon-sample');
    const decoded = decodeHash(hash);
    expect(decoded).toEqual({ kind: 'scenario', inputs, warning: null });
  });

  it('infers matching non-default offers for legacy links without rw across all 8 niches (Pass 2 P2)', () => {
    for (const preset of NICHE_PRESETS) {
      for (const offer of preset.rewrites.slice(1)) {
        const legacyHash = `#v1?niche=${preset.id}&g=${offer.giftCost}&v=${offer.perceivedValue}&l=31`;
        const decoded = decodeHash(legacyHash);
        expect(decoded.kind).toBe('scenario');
        if (decoded.kind !== 'scenario') throw new Error('Expected scenario');
        expect(decoded.inputs.assumptions.selectedRewriteId).toBe(offer.id);
      }
    }
  });

  it('preserves default coffee offer when giftCost is edited to match another offer (Pass 3 P2)', () => {
    const coffee = createInitialScenario('coffee');
    const originalId = coffee.assumptions.selectedRewriteId;
    coffee.assumptions.giftCost = 30; // matches second offer (espresso) cost & perceivedValue
    const hash = encodeScenarioHash(coffee);
    expect(hash).toContain(`rw=${originalId}`);
    const decoded = decodeHash(hash);
    expect(decoded.kind).toBe('scenario');
    if (decoded.kind !== 'scenario') throw new Error('Expected scenario');
    expect(decoded.inputs.assumptions.selectedRewriteId).toBe(originalId);
  });
});

describe('Public challenge and malformed URLs', () => {
  const payload = { niche: 'salon', discountRate: 0.15, marginRate: 0.35, avgCheck: 3000, giftCost: 120 } as const;

  it('explicitly allows just niche, discount, margin, price and gift cost', () => {
    const largerObject = { ...payload, newClients: 471, dormantBase: 49992, monthlyRevenue: 7233456, fixedCostsMonthly: 81642 };
    const hash = encodeChallengeHash(largerObject);
    expect(hash).toBe('#challenge?niche=salon&d=15&m=35&p=3000&g=120');
    expect(decodeHash(hash)).toEqual({ kind: 'challenge', challenge: payload, warning: null });
    expect(decodeHash(hash + '&n=471').kind).toBe('invalid');
    expect(decodeHash(hash + '&D=49992').kind).toBe('invalid');
  });

  it('rejects out-of-range quiz parameters with a warning per SPEC §4 (P2.1)', () => {
    const decoded = decodeHash('#challenge?niche=clinic&d=999&m=-20&p=25&g=77777');
    expect(decoded).toEqual({ kind: 'invalid', warning: expect.any(String) });
  });

  it('accepts high-margin challenge links on niches whose default proportionalCostShare is nonzero', () => {
    const decoded = decodeHash('#challenge?niche=clinic&d=10&m=90&p=6500&g=240');
    expect(decoded).toEqual({
      kind: 'challenge',
      warning: null,
      challenge: { niche: 'clinic', discountRate: 0.1, marginRate: 0.9, avgCheck: 6500, giftCost: 240 },
    });
  });

  it('distinguishes an empty URL from malformed, duplicated, unknown and oversized links', () => {
    expect(decodeHash('')).toEqual({ kind: 'empty' });
    expect(decodeHash('#')).toEqual({ kind: 'empty' });
    for (const hash of [
      'garbage', '#v1', '#v1?', '#v2?niche=salon', '#challenge?niche=kids&d=10', '#v1?niche=none',
      '#v1?niche=salon&n=NaN', '#v1?niche=salon&n=', '#v1?niche=salon&p=3e999', '#v1?niche=kids&l=32',
      '#v1?niche=kids&l=0.5', '#v1?niche=kids&n=12&n=13', '#v1?niche=kids&n=0xA', '#v1?niche=kids&%E0%A4%A',
      '#v1?niche=kids&__proto__=1', '#v1?niche=salon&d=Infinity', '#v1?niche=salon&n=' + '0'.repeat(1025),
    ]) {
      expect(decodeHash(hash)).toEqual({ kind: 'invalid', warning: expect.any(String) });
    }
  });

  it('never throws on arbitrary encoded input', () => {
    fc.assert(fc.property(fc.fullUnicodeString(), (tail) => {
      decodeHash(tail);
      decodeHash('#v1?niche=custom&d=' + tail);
      decodeHash('#challenge?niche=salon&d=15&m=35&p=3000&g=' + tail);
    }), { numRuns: 500, seed: 17 });
  });
});
