import { describe, expect, it } from 'vitest';
import { STUDIO_MECHANICS } from '../../src/content/mechanics';
import { createInitialScenario, getPreset, NICHE_PRESETS } from '../../src/content/presets';
import { buildNicheScripts } from '../../src/content/scripts';
import { LEVER_ORDER, type NicheId } from '../../src/contracts';
import { buildChallengeQuestion, buildShareCardModel, generateActionKit } from '../../src/core/actionKit';
import { calculateReport } from '../../src/core/finance';
import { buildMarkdownReport, buildPlanAndScriptsMarkdown } from '../../src/export/markdown';
import { buildAbsoluteUrlWithHash } from '../../src/export/share';
import { renderShareCardCanvas } from '../../src/export/shareCard';

const niches: NicheId[] = ['salon', 'clinic', 'coffee', 'fitness', 'detailing', 'kids', 'furniture', 'custom'];

describe('Niche content', () => {
  it('defines all eight niches and the eight studio links', () => {
    expect(NICHE_PRESETS.map((p) => p.id)).toEqual(niches);
    expect(Object.keys(STUDIO_MECHANICS)).toEqual(['value', 'welcome', 'comeback', 'line', 'sarafan', 'partners', 'care', 'thanks']);
    for (const [slug, mechanic] of Object.entries(STUDIO_MECHANICS)) {
      expect(mechanic.slug).toBe(slug);
      expect(mechanic.url).toBe('https://instrumenty-world.svpanov.ru/#/tool/' + slug);
    }
  });

  it.each(niches)('provides five ready-to-send scripts and seven planned days for %s', (id) => {
    const inputs = createInitialScenario(id);
    const report = calculateReport(inputs);
    const kit = generateActionKit(inputs, report);
    expect(kit.scripts.map((script) => script.id)).toEqual(['gift', 'reactivation', 'upsell', 'review', 'partner']);
    expect(kit.scripts).toEqual(buildNicheScripts(inputs, report));
    for (const script of kit.scripts) {
      expect(script.text.length).toBeGreaterThan(45);
      expect(script.text.replace(/без скидок/gi, '')).not.toMatch(/скидк|[{}"]|(?:^|\s)я\s|\sоставил[аи]?\s/i);
      expect(script.text).toMatch(/(?:^|\s)мы\s/i);
      expect(STUDIO_MECHANICS[script.mechanicSlug]).toBeDefined();
      if (script.id === 'review') expect(script.text.length).toBeLessThanOrEqual(300);
    }
    expect(kit.focusLever).toBe(report.topOpportunityId);
    expect(kit.days).toHaveLength(7);
    kit.days.forEach((day, index) => {
      expect(day.relatedLever).toBe(kit.focusLever);
      expect(day.dayLabel).toBe(`День ${index + 1}`);
      expect(day.detail.length).toBeGreaterThan(30);
      expect(day.deliverable).toBeTruthy();
    });
  });

  it.each(niches)('uses each selected %s offer in the customer message and preserves explicit selection across cost edits (P1.7, P2.7)', (id) => {
    const preset = getPreset(id);
    expect(preset.rewrites).toHaveLength(3);
    for (const offer of preset.rewrites) {
      const pctMatch = /−(\d+(?:[.,]\d+)?)%/.exec(offer.promoLabel);
      if (pctMatch) {
        const expectedRate = Number(pctMatch[1]!.replace(',', '.')) / 100;
        expect(offer.promoDiscountRate).toBeCloseTo(expectedRate, 6);
      }
      const inputs = createInitialScenario(id);
      inputs.discountRate = offer.promoDiscountRate;
      inputs.assumptions.selectedRewriteId = offer.id;
      inputs.assumptions.giftCost = offer.giftCost + 35; // edit cost after selecting
      inputs.assumptions.giftPerceivedValue = offer.perceivedValue;
      const script = buildNicheScripts(inputs, calculateReport(inputs))[0]!;
      expect(script.text).toContain(offer.clientWording);
      expect(script.text).not.toMatch(/скидк|[{}"]/i);
    }
  });

  it('can focus on every lever and falls back to an audit without profitable opportunities', () => {
    for (const lever of LEVER_ORDER) {
      const inputs = createInitialScenario('salon');
      Object.assign(inputs.assumptions, {
        giftCost: lever === 'gift' ? 120 : 500,
        welcomeDeltaRepeat: lever === 'welcome' ? 0.1 : 0,
        upsellAttachRate: lever === 'upsell' ? 0.2 : 0,
        referralRate: lever === 'referral' ? 0.15 : 0,
        reactivationRate: lever === 'reactivation' ? 0.05 : 0,
      });
      inputs.enabledLevers[lever] = false;
      const report = calculateReport(inputs);
      const kit = generateActionKit(inputs, report);
      expect(kit.focusLever).toBe(lever);
      expect(kit.days[0]?.relatedLever).toBe(lever);
      expect(kit.focusHeadline).toContain(report.levers[lever].title);
      expect(kit.days).toHaveLength(7);
    }
    const zero = { ...createInitialScenario('custom'), newClients: 0, dormantBase: 0 };
    const audit = generateActionKit(zero, calculateReport(zero));
    expect(audit.focusLever).toBeNull();
    expect(audit.days).toHaveLength(7);
    expect(audit.scripts).toHaveLength(5);
  });
});

describe('Challenge', () => {
  const payload = { niche: 'salon', discountRate: 0.15, marginRate: 0.35, avgCheck: 3000, giftCost: 120 } as const;

  it('asks for the minimum whole number of visits with unchanged costs', () => {
    const quiz = buildChallengeQuestion(payload);
    expect(quiz.options).toEqual([115, 143, 175]);
    expect(quiz.correctVisits).toBe(175);
    expect(quiz.extraVisitsPct).toBe(75);
    expect(quiz.revealText).toContain('175');
    expect(buildChallengeQuestion({ ...payload, discountRate: 0.1, marginRate: 0.4 }).correctVisits).toBe(134);
    expect(buildChallengeQuestion({ ...payload, discountRate: 0.28, marginRate: 0.29 }).correctVisits).toBe(2900);
    expect(buildChallengeQuestion({ ...payload, discountRate: 0 }).correctVisits).toBe(100);
  });

  it('switches to recovering lost contribution at full price when discounted visits cannot break even', () => {
    const quiz = buildChallengeQuestion({ ...payload, discountRate: 0.3, marginRate: 0.2 });
    expect(quiz.prompt).toContain('дополнительных визитов по полной цене');
    expect(quiz.correctVisits).toBe(150);
    expect(quiz.revealText).toContain('не поможет');
  });

  it('keeps three sorted, unique positive options for every whole-percent rate pair', () => {
    for (let m = 5; m <= 95; m++) {
      for (let d = 0; d <= 50; d++) {
        const { options, correctVisits } = buildChallengeQuestion({ ...payload, marginRate: m / 100, discountRate: d / 100 });
        const [a, b, c] = options;
        const expected = d < m ? Math.ceil(100 * m / (m - d)) : Math.ceil(100 * d / m);
        if (correctVisits !== expected || !(a > 0 && a < b && b < c) || !options.every(Number.isSafeInteger)
          || !options.includes(correctVisits)) throw new Error(`m=${m}, d=${d}, expected=${expected}, got=${options.join(',')}`);
      }
    }
  });
});

describe('Export and privacy', () => {
  it.each(niches)('keeps private fields and money out of the %s percent-only JSON', (id) => {
    const inputs = createInitialScenario(id);
    inputs.newClients = 4511;
    inputs.dormantBase = 41111;
    inputs.avgCheck = 176543;
    inputs.assumptions.fixedCostsMonthly = 777773;
    const report = calculateReport(inputs);
    const model = buildShareCardModel(inputs, report, 'percent-only');
    const serialized = JSON.stringify(model);
    expect(serialized).not.toMatch(/₽|руб\.|4511|41111|176543|777773|revenue|drain|formatted|avgCheck|giftCost|fixedCosts|newClients|dormantBase/i);
    expect(model.mode).toBe('percent-only');
    const full = buildShareCardModel(inputs, report, 'with-rubles');
    if (full.mode !== 'with-rubles') throw new Error('Wrong card mode');
    expect(full.monthlyDiscountDrainFormatted).toContain('₽');
    expect(full.twelveCohortPotentialFormatted).toContain('₽');
  });

  it('uses normalized retention per 100 and keeps the share card percentage units consistent', () => {
    const inputs = createInitialScenario('salon');
    inputs.newClients = 25;
    expect(buildShareCardModel(inputs, calculateReport(inputs), 'percent-only')).toMatchObject({
      discountPct: 15, marginPct: 35, lossSharePct: 43, requiredLiftPct: 75, minRetainedOf100: 76,
    });
    inputs.marginRate = 0.2;
    inputs.discountRate = 0.09;
    inputs.repeatRate = 0;
    inputs.assumptions.giftCost = 0;
    expect(buildShareCardModel(inputs, calculateReport(inputs), 'percent-only').minRetainedOf100).toBe(55);
  });

  it.each(niches)('exports %s assumptions, both horizons, the weekly plan, links and all messages', (id) => {
    const inputs = createInitialScenario(id);
    inputs.assumptions.fixedCostsMonthly = 78200;
    const report = calculateReport(inputs);
    const kit = generateActionKit(inputs, report);
    const md = buildMarkdownReport(inputs, report, kit);
    expect(md).toContain(getPreset(id).name);
    expect(md).toContain('Первая когорта | 12 когорт');
    expect(md).toContain('78\u00a0200\u00a0₽');
    expect(md).toContain('один раз');
    expect(md).not.toMatch(/undefined|Infinity|NaN|\[object Object\]|[{}]|руб\./);
    for (const day of kit.days) expect(md).toContain(day.detail);
    for (const script of kit.scripts) {
      expect(md).toContain(script.text);
      expect(md).toContain(STUDIO_MECHANICS[script.mechanicSlug].url);
    }
  });

  it('keeps confidential financial figures out of plan-and-scripts export (P1.8)', () => {
    const inputs = createInitialScenario('salon');
    inputs.newClients = 4511;
    inputs.dormantBase = 41111;
    inputs.avgCheck = 176543;
    inputs.assumptions.fixedCostsMonthly = 777773;
    inputs.assumptions.giftCost = 321;
    const report = calculateReport(inputs);
    const privateMd = buildPlanAndScriptsMarkdown(inputs, report);
    expect(privateMd).toContain('День 1');
    expect(privateMd).toContain('День 7');
    expect(privateMd).toContain('5 готовых скриптов');
    expect(privateMd).not.toMatch(/₽|321|4\s*511|41\s*111|176\s*543|777\s*773|выручк|постоянные расходы|операционный результат/i);
  });

  it('preserves fractional rates in challenge prompts and share cards and distinguishes zero vs negative (P1.2, P2.4, P2.5)', () => {
    const fracQuiz = buildChallengeQuestion({
      niche: 'salon',
      discountRate: 0.146,
      marginRate: 0.154,
      avgCheck: 3000,
      giftCost: 120,
    });
    expect(fracQuiz.prompt).toContain('14,6');
    expect(fracQuiz.prompt).toContain('15,4');
    expect(fracQuiz.correctVisits).toBe(1925);

    const zeroInput = createInitialScenario('salon');
    zeroInput.avgCheck = 2000;
    zeroInput.marginRate = 0.2;
    zeroInput.discountRate = 0.2;
    const zeroCard = buildShareCardModel(zeroInput, calculateReport(zeroInput), 'percent-only');
    expect(zeroCard.discountBreaksEvenZero).toBe(true);
    expect(zeroCard.requiredLiftPct).toBeNull();
    expect(zeroCard.subFact).toContain('ноль');

    const fpZero = createInitialScenario('salon');
    fpZero.marginRate = 0.17;
    fpZero.discountRate = 0.2;
    fpZero.assumptions.proportionalCostShare = 0.15;
    fpZero.repeatRate = 0;
    const fpCard = buildShareCardModel(fpZero, calculateReport(fpZero), 'percent-only');
    expect(fpCard.requiredLiftPct).toBeNull();
    expect(fpCard.discountBreaksEvenZero).toBe(true);

    // Pass 2 P1-A: exact BigInt challenge math across 0.1-pp boundaries (e.g. d=7, m=7.1 -> 7100)
    expect(
      buildChallengeQuestion({
        niche: 'salon',
        discountRate: 0.07,
        marginRate: 0.071,
        avgCheck: 3000,
        giftCost: 120,
      }).correctVisits,
    ).toBe(7100);
    // Verify 0 errors across tricky decimal steps
    for (let m10 = 50; m10 <= 950; m10 += 7) {
      for (let d10 = 0; d10 <= 500; d10 += 3) {
        const m = m10 / 1000;
        const d = d10 / 1000;
        const q = buildChallengeQuestion({ niche: 'salon', marginRate: m, discountRate: d, avgCheck: 3000, giftCost: 120 });
        const expected =
          d10 < m10
            ? Number((BigInt(100 * m10) + BigInt(m10 - d10) - 1n) / BigInt(m10 - d10))
            : Number((BigInt(100 * d10) + BigInt(m10) - 1n) / BigInt(m10));
        expect(q.correctVisits).toBe(expected);
      }
    }

    // Pass 2 P1-A: exact 75% share card threshold on #v1?niche=salon&m=14.2&d=14.1&r=0&g=422
    const edge75 = createInitialScenario('salon');
    edge75.marginRate = 0.142;
    edge75.discountRate = 0.141;
    edge75.repeatRate = 0;
    edge75.assumptions.giftCost = 422;
    expect(buildShareCardModel(edge75, calculateReport(edge75), 'percent-only').minRetainedOf100).toBe(75);

    // Pass 2 P2: zero contribution Markdown wording + disabled reactivation + tiny/fractional cohorts
    const mdZero = buildMarkdownReport(fpZero, calculateReport(fpZero), generateActionKit(fpZero, calculateReport(fpZero)));
    expect(mdZero).toContain('обнуляет маржинальный доход');
    expect(mdZero).not.toContain('уводит визит в минус');

    const disabledReact = createInitialScenario('salon');
    disabledReact.enabledLevers.reactivation = false;
    const mdNoReact = buildMarkdownReport(
      disabledReact,
      calculateReport(disabledReact),
      generateActionKit(disabledReact, calculateReport(disabledReact)),
    );
    expect(mdNoReact).toContain('сейчас выключена');

    const tiny = createInitialScenario('salon');
    tiny.newClients = 5;
    tiny.assumptions.discountShare = 0.05;
    const tinyRep = calculateReport(tiny);
    const tinyMd = buildMarkdownReport(tiny, tinyRep, generateActionKit(tiny, tinyRep));
    expect(tinyMd).toContain('76\u00A0%');
    expect(tinyMd).not.toContain('нет достижимого порога');

    const fracCohort = createInitialScenario('salon');
    fracCohort.newClients = 90;
    fracCohort.assumptions.discountShare = 0.35;
    const fracRep = calculateReport(fracCohort);
    const fracKit = generateActionKit(fracCohort, fracRep);
    const fracMd = buildMarkdownReport(fracCohort, fracRep, fracKit);
    expect(fracMd).toContain('31,5');
    expect(fracMd).not.toContain('25 из 32');
    expect(fracKit.days[5]?.detail).not.toContain('25 из 32');

    // Pass 2 P2: 2-decimal fractional rates preserved in quiz wording (no fake identical 15.0% vs 15.0%)
    const fineQuiz = buildChallengeQuestion({
      niche: 'salon',
      discountRate: 0.1496,
      marginRate: 0.1504,
      avgCheck: 3000,
      giftCost: 120,
    });
    expect(fineQuiz.prompt).toContain('14,96');
    expect(fineQuiz.prompt).toContain('15,04');
    expect(fineQuiz.correctVisits).toBe(18800);

    // Pass 3 P1-1: PNG share card must return null minRetainedOf100 when break-even is impossible (-1 RUB)
    const tightLoss = createInitialScenario('salon');
    tightLoss.newClients = 5000;
    tightLoss.avgCheck = 210600;
    tightLoss.marginRate = 0.8;
    tightLoss.discountRate = 0.101;
    tightLoss.assumptions.proportionalCostShare = 0.017;
    tightLoss.assumptions.giftCost = 20909;
    expect(buildShareCardModel(tightLoss, calculateReport(tightLoss), 'percent-only').minRetainedOf100).toBeNull();

    // Pass 3 P1-2 & P2-3: Markdown preserves 75,55 %, floors upper loss bound to 66,6 %, and handles exact loss tie (g=800)
    const fracT = createInitialScenario('salon');
    fracT.newClients = 5000;
    fracT.assumptions.retentionShare = 0.7555;
    const mdFracT = buildMarkdownReport(fracT, calculateReport(fracT), generateActionKit(fracT, calculateReport(fracT)));
    expect(mdFracT).toContain('75,55%');

    const upperLoss = { ...createInitialScenario('salon'), avgCheck: 2000, marginRate: 0.2, discountRate: 0.4, repeatRate: 0 };
    upperLoss.assumptions.giftCost = 1000;
    upperLoss.assumptions.retentionShare = 0.5;
    const mdUpper = buildMarkdownReport(upperLoss, calculateReport(upperLoss), generateActionKit(upperLoss, calculateReport(upperLoss)));
    expect(mdUpper).toContain('66,6\u00A0%');
    expect(mdUpper).not.toContain('66,7\u00A0%');

    const equalLoss = { ...createInitialScenario('salon'), avgCheck: 2000, marginRate: 0.2, discountRate: 0.4, repeatRate: 0 };
    equalLoss.assumptions.giftCost = 800;
    equalLoss.assumptions.retentionShare = 1;
    const mdEqual = buildMarkdownReport(equalLoss, calculateReport(equalLoss), generateActionKit(equalLoss, calculateReport(equalLoss)));
    expect(mdEqual).toContain('одинаковый убыток');
    expect(mdEqual).not.toContain('комплимент сокращает убыток');
  });

  it('strips arbitrary query parameters when building public share URLs (P2.10)', () => {
    const orig = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: {
          origin: 'https://antiskidka.example',
          pathname: '/app/',
          search: '?n=4511&D=41111&revenue=123456',
        },
      },
    });
    try {
      const stripped = buildAbsoluteUrlWithHash('#challenge?niche=salon&d=15&m=35&p=3000&g=120', {
        stripQuery: true,
      });
      expect(stripped).toBe('https://antiskidka.example/app/#challenge?niche=salon&d=15&m=35&p=3000&g=120');
      expect(stripped).not.toContain('revenue');
      expect(stripped).not.toContain('4511');
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: orig });
    }
  });

  it('preserves NBSP before em dashes when wrapping PNG share card lines (Pass 2 P2)', async () => {
    const drawn: string[] = [];
    const origDoc = globalThis.document;
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => ({
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            font: '',
            textAlign: 'left',
            fillRect: () => {},
            strokeRect: () => {},
            beginPath: () => {},
            moveTo: () => {},
            lineTo: () => {},
            stroke: () => {},
            measureText: (t: string) => ({ width: t.length * 14 }),
            fillText: (t: string) => {
              drawn.push(t);
            },
          }),
        }),
      },
    });
    try {
      const zeroInput = createInitialScenario('salon');
      zeroInput.avgCheck = 2000;
      zeroInput.marginRate = 0.2;
      zeroInput.discountRate = 0.2;
      const model = buildShareCardModel(zeroInput, calculateReport(zeroInput), 'percent-only');
      await renderShareCardCanvas(model);
      const emLines = drawn.filter((line) => line.includes('—'));
      expect(emLines.length).toBeGreaterThan(0);
      for (const line of emLines) {
        expect(line).toContain('\u00A0—');
        expect(line).not.toContain(' —');
      }
    } finally {
      Object.defineProperty(globalThis, 'document', { configurable: true, value: origDoc });
    }
  });
});
