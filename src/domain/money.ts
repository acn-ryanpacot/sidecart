/**
 * Money primitives. All amounts are integers in the currency's minor unit
 * (centavos for PHP). Never use floating point for money.
 */

export type Minor = number;

/** Largest amount we accept anywhere (₱10,000,000.00 in a 2-decimal currency). Keeps
 * every intermediate product (amount × bps ≤ 1e9 × 1e4) far below Number.MAX_SAFE_INTEGER. */
export const MAX_AMOUNT_MINOR = 1_000_000_000;

const digitsCache = new Map<string, number>();

/** Number of decimal places the currency uses (PHP 2, JPY 0, KWD 3). */
export function currencyDigits(currency: string): number {
  const cached = digitsCache.get(currency);
  if (cached !== undefined) return cached;
  let digits = 2;
  try {
    digits =
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2;
  } catch {
    digits = 2;
  }
  digitsCache.set(currency, digits);
  return digits;
}

/**
 * Integer division rounded half up (away from zero for negatives, so results are
 * symmetric). Both arguments must be integers; denominator must be positive.
 */
export function roundHalfUpDiv(numerator: number, denominator: number): number {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator)) {
    throw new Error('roundHalfUpDiv expects integers');
  }
  if (denominator <= 0) throw new Error('roundHalfUpDiv expects a positive denominator');
  const sign = numerator < 0 ? -1 : 1;
  const abs = Math.abs(numerator);
  const q = Math.floor(abs / denominator);
  const r = abs - q * denominator;
  const rounded = r * 2 >= denominator ? q + 1 : q;
  return sign * rounded === 0 ? 0 : sign * rounded;
}

/** amount × bps / 10000, rounded half up. 825 bps = 8.25%. */
export function applyBps(amount: Minor, bps: number): Minor {
  return roundHalfUpDiv(amount * bps, 10_000);
}

export type ParseMoneyResult =
  | { ok: true; value: Minor }
  | { ok: false; error: 'empty' | 'invalid' | 'tooManyDecimals' | 'tooLarge' | 'negative' };

/**
 * Parses user-typed money ("1,234.5", "₱ 99", "0.05") into minor units without
 * floating point. Accepts "." as decimal separator and "," / spaces as grouping.
 */
export function parseMoneyInput(text: string, currency: string): ParseMoneyResult {
  const digits = currencyDigits(currency);
  const cleaned = text.replace(/[^\d.,-]/g, '').replace(/,/g, '');
  if (cleaned.length === 0) return { ok: false, error: 'empty' };
  if (cleaned.startsWith('-')) return { ok: false, error: 'negative' };
  if (!/^\d*(\.\d*)?$/.test(cleaned) || cleaned === '.') return { ok: false, error: 'invalid' };
  const [whole = '', frac = ''] = cleaned.split('.');
  if (frac.length > digits) return { ok: false, error: 'tooManyDecimals' };
  const wholeNum = whole === '' ? 0 : Number(whole);
  const fracNum = frac === '' ? 0 : Number(frac.padEnd(digits, '0'));
  const value = wholeNum * 10 ** digits + fracNum;
  if (!Number.isSafeInteger(value) || value > MAX_AMOUNT_MINOR) {
    return { ok: false, error: 'tooLarge' };
  }
  return { ok: true, value };
}

/** Minor units → plain editable string ("1234.50"), used to pre-fill inputs. */
export function minorToInputString(amount: Minor, currency: string): string {
  const digits = currencyDigits(currency);
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (digits === 0) return `${sign}${abs}`;
  const factor = 10 ** digits;
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(digits, '0');
  return `${sign}${whole}.${frac}`;
}

/** Converts major units (e.g. a level threshold of ₱1,250) to minor units. */
export function majorToMinor(major: number, currency: string): Minor {
  return Math.round(major * 10 ** currencyDigits(currency));
}

/** Parses a percentage like "12" or "8.25" into basis points (max 2 decimals, 0–maxBps). */
export function parsePercentBps(text: string, maxBps = 10_000): number | null {
  const cleaned = text.trim().replace('%', '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole = '0', frac = ''] = cleaned.split('.');
  const bps = Number(whole) * 100 + Number(frac.padEnd(2, '0') || '0');
  return bps <= maxBps ? bps : null;
}

/** 825 → "8.25", 1200 → "12". */
export function bpsToPercentString(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = String(bps % 100)
    .padStart(2, '0')
    .replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}
