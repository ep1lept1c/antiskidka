const NBSP = '\u00a0';
const MINUS = '−';
const integers = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const compactNumbers = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const fractions = new Map<number, Intl.NumberFormat>();

export function safeDiv(a: number, b: number): number | null {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
  const result = a / b;
  return Number.isFinite(result) ? result : null;
}

function sign(value: number, rounded: string, signed = false): string {
  if (!/[1-9]/.test(rounded)) return '';
  return value < 0 ? MINUS : signed ? '+' : '';
}

export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const digits = integers.format(Math.abs(value));
  return sign(value, digits) + digits;
}

export function formatRub(
  value: number,
  opts: { signed?: boolean; approx?: boolean; compact?: boolean } = {},
): string {
  if (!Number.isFinite(value)) return '—';
  const magnitude = Math.abs(value);
  let digits = integers.format(magnitude);
  let suffix = '';
  if (opts.compact && magnitude >= 1000) {
    const [divisor, unit] = magnitude >= 1e9 ? [1e9, 'млрд']
      : magnitude >= 1e6 ? [1e6, 'млн'] : [1e3, 'тыс.'];
    digits = compactNumbers.format(magnitude / divisor);
    suffix = NBSP + unit;
  }
  return (opts.approx ? '≈' + NBSP : '') + sign(value, digits, opts.signed)
    + digits + suffix + NBSP + '₽';
}

export function formatPct(
  fraction: number | null,
  opts: { decimals?: number; signed?: boolean; capAt1000?: boolean } = {},
): string {
  if (fraction === null || !Number.isFinite(fraction)) return '—';
  if (opts.capAt1000 && Math.abs(fraction) > 10) {
    return (fraction < 0 ? '<−' : '>') + integers.format(1000) + '%';
  }
  const precision = Math.max(0, Math.min(20, Math.trunc(opts.decimals ?? 0) || 0));
  const pct = Math.abs(fraction) * 100;
  if (!Number.isFinite(pct)) return '—';
  let formatter = fractions.get(precision);
  if (!formatter) {
    formatter = new Intl.NumberFormat('ru-RU', {
      style: 'percent', minimumFractionDigits: precision, maximumFractionDigits: precision,
    });
    fractions.set(precision, formatter);
  }
  const digits = formatter.format(Math.abs(fraction)).replace(/\s*%$/, '');
  return sign(fraction, digits, opts.signed) + digits + '%';
}

export function ruPlural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  if (!Number.isInteger(abs)) return few;
  if (abs % 100 >= 11 && abs % 100 <= 14) return many;
  const last = abs % 10;
  return last === 1 ? one : last >= 2 && last <= 4 ? few : many;
}
