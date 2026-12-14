import { currencyDigits } from '../../domain/money';

/**
 * Display formatting. Money is converted from integer minor units to a display
 * string here and nowhere else.
 */
export function formatMoney(
  minor: number,
  currency: string,
  locale: string,
  options: { signDisplay?: 'auto' | 'always' | 'exceptZero' } = {},
): string {
  const digits = currencyDigits(currency);
  const major = minor / 10 ** digits;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      signDisplay: options.signDisplay ?? 'auto',
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(digits)}`;
  }
}

export function formatDate(epochMs: number, timeZone: string, locale: string): string {
  const opts: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' };
  try {
    return new Intl.DateTimeFormat(locale, { ...opts, timeZone }).format(new Date(epochMs));
  } catch {
    return new Intl.DateTimeFormat('en', opts).format(new Date(epochMs));
  }
}

/** 'YYYY-MM-DD' (a run's local date) → "Dec 12". */
export function formatDayKey(dateKey: string, locale: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', timeZone: 'UTC' };
  try {
    return new Intl.DateTimeFormat(locale, opts).format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return dateKey;
  }
}

/** 'YYYY-MM' → "December 2026". */
export function formatMonth(month: string, locale: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, 1)));
  } catch {
    return month;
  }
}

/** 7550 bps → "75.5%". */
export function formatBps(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  if (frac === 0) return `${whole}%`;
  return `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}%`;
}
