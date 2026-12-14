import { lineTotalMinor } from '@/domain/lineItems';
import { validateBudget } from '@/domain/budget';
import { localDateKey } from '@/domain/time';
import {
  categoryBreakdown,
  changeBps,
  exceedsMonthlyRemaining,
  monthlyStatus,
  monthRange,
  monthSpentMinor,
  periodRanges,
  type CategoryBreakdown,
  type MonthlyStatus,
  type SpendingPeriod,
} from '@/domain/spending';
import { updateSettings } from '@/features/settings/services/settingsService';
import { isFeatureUnlocked, requireFeature } from '@/features/levels/services/engagementService';
import * as reportsRepo from '@/shared/db/repositories/reportsRepo';
import * as storesRepo from '@/shared/db/repositories/storesRepo';
import { deviceTimeZone, now } from '@/shared/lib/clock';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';
import { currentSettings } from '@/shared/state/settingsStore';

function todayKey(): string {
  return localDateKey(now(), deviceTimeZone());
}

export interface CategorySpending {
  period: SpendingPeriod;
  /** First day of the period ('YYYY-MM-DD'), null for all time. */
  from: string | null;
  current: CategoryBreakdown;
  /** Previous period's total; null for all time. */
  previousTotalMinor: number | null;
  /** Change versus the previous period in basis points; null when there's nothing to compare. */
  changeBps: number | null;
}

/** Level 4: where the money went, by category, from finished runs' item totals. */
export async function getCategorySpending(period: SpendingPeriod): Promise<CategorySpending> {
  await requireFeature('categorySpending');
  const currency = currentSettings().currency;
  const { current, previous } = periodRanges(period, todayKey());
  const bounds = previous ? { from: previous.from } : {};
  const [items, runs] = await Promise.all([
    reportsRepo.completedItems(bounds),
    reportsRepo.completedRuns(bounds),
  ]);
  const lines = items
    .filter((i) => i.currency === currency)
    .map((i) => ({
      categoryId: i.categoryId,
      localDate: i.localDate,
      lineTotalMinor: lineTotalMinor({ ...i, weightMilli: i.weightMilli }),
    }));
  const coupons = runs
    .filter((r) => r.currency === currency)
    .map((r) => ({
      localDate: r.localDate,
      couponAppliedMinor: Math.min(r.couponMinor, r.subtotalMinor),
    }));
  const breakdown = categoryBreakdown(lines, coupons, current);
  const previousTotal = previous ? categoryBreakdown(lines, coupons, previous).totalMinor : null;
  return {
    period,
    from: current?.from ?? null,
    current: breakdown,
    previousTotalMinor: previousTotal,
    changeBps: previousTotal === null ? null : changeBps(breakdown.totalMinor, previousTotal),
  };
}

export interface MonthRunRow {
  id: string;
  storeName: string;
  localDate: string;
  totalMinor: number;
}

export interface MonthlyBudgetView {
  /** 'YYYY-MM-DD' today. */
  today: string;
  status: MonthlyStatus | null;
  /** This month's finished runs, newest first. */
  runs: MonthRunRow[];
}

async function monthRuns(currency: string, today: string) {
  const runs = (await reportsRepo.completedRuns(monthRange(today))).filter(
    (r) => r.currency === currency,
  );
  return runs.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
}

/** F7: the month so far against the monthly budget. `status` is null when it's off. */
export async function getMonthlyBudget(): Promise<MonthlyBudgetView> {
  const { currency, monthlyBudgetMinor } = currentSettings();
  const today = todayKey();
  const [runs, stores] = await Promise.all([monthRuns(currency, today), storesRepo.listStores()]);
  const names = new Map(stores.map((s) => [s.id, s.name]));
  const spent = monthSpentMinor(runs);
  return {
    today,
    status: monthlyBudgetMinor > 0 ? monthlyStatus(monthlyBudgetMinor, spent, today) : null,
    runs: runs.map((r) => ({
      id: r.id,
      storeName: names.get(r.storeId) ?? '',
      localDate: r.localDate,
      totalMinor: r.actualTotalMinor ?? r.estimatedTotalMinor,
    })),
  };
}

/** Sets the monthly budget; 0 turns it off. */
export async function setMonthlyBudget(amountMinor: number): Promise<void> {
  await requireFeature('monthlyBudget');
  if (amountMinor !== 0 && validateBudget(amountMinor)) throw new AppError('monthlyInvalid');
  await updateSettings({ monthlyBudgetMinor: amountMinor });
  notifyDataChanged();
}

/**
 * At run start: how much of the month is left, when a monthly budget is set
 * and this run's budget would go past it. Null otherwise.
 */
export async function monthlyWarning(
  runBudgetMinor: number,
): Promise<{ remainingMinor: number } | null> {
  const { currency, monthlyBudgetMinor } = currentSettings();
  if (monthlyBudgetMinor <= 0 || !(await isFeatureUnlocked('monthlyBudget'))) return null;
  const today = todayKey();
  const status = monthlyStatus(
    monthlyBudgetMinor,
    monthSpentMinor(await monthRuns(currency, today)),
    today,
  );
  return exceedsMonthlyRemaining(status, runBudgetMinor)
    ? { remainingMinor: status.remainingMinor }
    : null;
}
