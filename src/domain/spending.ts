import type { Minor } from './money';
import { resolveActualTotal } from './savings';

/**
 * Spending by category (level 4) and the monthly budget (F7). Dates are the
 * runs' local 'YYYY-MM-DD' keys, so a run always belongs to the month it was
 * started in, wherever the phone is now (DECISIONS: C7).
 */

export type SpendingPeriod = 'month' | 'quarter' | 'all';

export interface DateRange {
  /** Inclusive 'YYYY-MM-DD'. */
  from: string;
  /** Inclusive 'YYYY-MM-DD'. */
  to: string;
}

function monthStart(year: number, month: number): string {
  // month is 1-based and may be out of range; normalise it.
  const y = year + Math.floor((month - 1) / 12);
  const m = ((((month - 1) % 12) + 12) % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}-01`;
}

function monthEnd(year: number, month: number): string {
  const start = monthStart(year, month);
  const [y, m] = start.split('-').map(Number) as [number, number];
  return `${start.slice(0, 8)}${String(daysInMonth(y, m)).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function ymd(dateKey: string): [number, number, number] {
  const [y = 0, m = 1, d = 1] = dateKey.split('-').map(Number);
  return [y, m, d];
}

/** The chosen period and the one before it ('all' has no previous period). */
export function periodRanges(
  period: SpendingPeriod,
  todayKey: string,
): { current: DateRange | null; previous: DateRange | null } {
  const [y, m] = ymd(todayKey);
  if (period === 'all') return { current: null, previous: null };
  const span = period === 'month' ? 1 : 3;
  return {
    current: { from: monthStart(y, m - span + 1), to: monthEnd(y, m) },
    previous: { from: monthStart(y, m - 2 * span + 1), to: monthEnd(y, m - span) },
  };
}

export function inRange(dateKey: string, range: DateRange | null): boolean {
  return range === null || (dateKey >= range.from && dateKey <= range.to);
}

export interface SpendingLine {
  categoryId: string | null;
  lineTotalMinor: Minor;
  localDate: string;
}

export interface SpendingCoupon {
  couponAppliedMinor: Minor;
  localDate: string;
}

export interface CategoryRow {
  /** null is "Other": items with no category. */
  categoryId: string | null;
  totalMinor: Minor;
  /** Share of the item total, in basis points. Rows add up to 10,000 (± rounding). */
  shareBps: number;
}

export interface CategoryBreakdown {
  /** Largest first; "Other" always last. */
  rows: CategoryRow[];
  itemsMinor: Minor;
  couponsMinor: Minor;
  /** Items minus coupons. */
  totalMinor: Minor;
}

export function categoryBreakdown(
  lines: readonly SpendingLine[],
  coupons: readonly SpendingCoupon[],
  range: DateRange | null,
): CategoryBreakdown {
  const totals = new Map<string | null, Minor>();
  let itemsMinor = 0;
  for (const line of lines) {
    if (!inRange(line.localDate, range) || line.lineTotalMinor <= 0) continue;
    totals.set(line.categoryId, (totals.get(line.categoryId) ?? 0) + line.lineTotalMinor);
    itemsMinor += line.lineTotalMinor;
  }
  const couponsMinor = coupons
    .filter((c) => inRange(c.localDate, range))
    .reduce((acc, c) => acc + Math.max(c.couponAppliedMinor, 0), 0);
  const rows = [...totals.entries()]
    .map(([categoryId, totalMinor]) => ({
      categoryId,
      totalMinor,
      shareBps: itemsMinor === 0 ? 0 : Math.round((totalMinor * 10_000) / itemsMinor),
    }))
    .sort((a, b) => {
      if (a.categoryId === null) return 1;
      if (b.categoryId === null) return -1;
      return b.totalMinor - a.totalMinor;
    });
  return { rows, itemsMinor, couponsMinor, totalMinor: itemsMinor - couponsMinor };
}

/** Change from previous to current in basis points; null when there's nothing to compare with. */
export function changeBps(current: Minor, previous: Minor): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) * 10_000) / previous);
}

/* ---------- Monthly budget (F7) ---------- */

export interface MonthRun {
  actualTotalMinor: Minor | null;
  estimatedTotalMinor: Minor;
}

/** What finished runs this month cost: receipt totals, or estimates where skipped. */
export function monthSpentMinor(runs: readonly MonthRun[]): Minor {
  return runs.reduce(
    (acc, r) => acc + resolveActualTotal(r.actualTotalMinor, r.estimatedTotalMinor),
    0,
  );
}

export interface MonthlyStatus {
  capMinor: Minor;
  spentMinor: Minor;
  /** Negative when the month is over budget. */
  remainingMinor: Minor;
  usageBps: number;
  /** Days left in the month, today included. */
  daysLeft: number;
  /** Remaining spread over the weeks left; 0 when nothing remains. */
  perWeekMinor: Minor;
}

export function monthlyStatus(capMinor: Minor, spentMinor: Minor, todayKey: string): MonthlyStatus {
  const [y, m, d] = ymd(todayKey);
  const daysLeft = daysInMonth(y, m) - d + 1;
  const remainingMinor = capMinor - spentMinor;
  return {
    capMinor,
    spentMinor,
    remainingMinor,
    usageBps: capMinor <= 0 ? 0 : Math.round((spentMinor * 10_000) / capMinor),
    daysLeft,
    perWeekMinor:
      remainingMinor <= 0 ? 0 : Math.round((remainingMinor * 7) / Math.max(daysLeft, 1)),
  };
}

/** Warn at run start when this run's budget is more than what's left for the month. */
export function exceedsMonthlyRemaining(status: MonthlyStatus, runBudgetMinor: Minor): boolean {
  return runBudgetMinor > status.remainingMinor;
}

/** The current month as a date range. */
export function monthRange(todayKey: string): DateRange {
  const [y, m] = ymd(todayKey);
  return { from: monthStart(y, m), to: monthEnd(y, m) };
}
