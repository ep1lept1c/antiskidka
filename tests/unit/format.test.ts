import { describe, expect, it } from 'vitest';
import { formatInt, formatPct, formatRub, ruPlural, safeDiv } from '../../src/core/format';

describe('Russian financial typography', () => {
  it('uses nonbreaking spaces for grouped digits and the currency, with U+2212 for losses', () => {
    expect(formatRub(3000)).toBe('3\u00a0000\u00a0₽');
    expect(formatRub(-1234567.5, { signed: true })).toBe('\u22121\u00a0234\u00a0568\u00a0₽');
    expect(formatRub(33000, { signed: true })).toBe('+33\u00a0000\u00a0₽');
    expect(formatRub(0, { signed: true })).toBe('0\u00a0₽');
    expect(formatRub(-0.01)).toBe('0\u00a0₽');
    expect(formatInt(-9999.8)).toBe('−10\u00a0000');
    expect(formatRub(1250000, { signed: true, approx: true, compact: true })).toBe('≈\u00a0+1,3\u00a0млн\u00a0₽');
    expect(formatRub(12500, { compact: true })).toBe('12,5\u00a0тыс.\u00a0₽');
    expect(formatRub(1000000000, { compact: true })).toBe('1\u00a0млрд\u00a0₽');
  });

  it('formats fractions, signs and display caps without leaking non-finite numbers', () => {
    expect(formatPct(0.75)).toBe('75%');
    expect(formatPct(450 / 1050, { decimals: 1, signed: true })).toBe('+42,9%');
    expect(formatPct(-0.075, { decimals: 2 })).toBe('−7,50%');
    expect(formatPct(0, { signed: true })).toBe('0%');
    expect(formatPct(10, { capAt1000: true })).toBe('1\u00a0000%');
    expect(formatPct(11, { capAt1000: true })).toBe('>1\u00a0000%');
    expect(formatPct(null)).toBe('—');
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(formatPct(value)).toBe('—');
      expect(formatRub(value)).toBe('—');
      expect(formatInt(value)).toBe('—');
    }
  });

  it('picks singular, paucal and plural after teens and hundreds', () => {
    const clients = (n: number) => ruPlural(n, 'клиент', 'клиента', 'клиентов');
    for (const n of [1, 21, 101, -51]) expect(clients(n)).toBe('клиент');
    for (const n of [2, 3, 4, 22, -34, 102, 1.2]) expect(clients(n)).toBe('клиента');
    for (const n of [0, 5, 11, -12, 13, 14, 20, 111, 114, 1000]) expect(clients(n)).toBe('клиентов');
  });

  it('guards division even when finite operands overflow', () => {
    expect(safeDiv(0, 1)).toBe(0);
    expect(safeDiv(6, -3)).toBe(-2);
    expect(safeDiv(1, 0)).toBeNull();
    expect(safeDiv(1, Infinity)).toBeNull();
    expect(safeDiv(NaN, 1)).toBeNull();
    expect(safeDiv(Number.MAX_VALUE, Number.MIN_VALUE)).toBeNull();
  });
});
