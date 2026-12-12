import { applyBps, type Minor } from './money';

/** The receipt total if the user entered one, otherwise the estimate. */
export function resolveActualTotal(
  actualTotalMinor: Minor | null,
  estimatedTotalMinor: Minor,
): Minor {
  return actualTotalMinor ?? estimatedTotalMinor;
}

/** Raw run savings: budget − actual. Negative when over budget. */
export function runSavings(budgetMinor: Minor, actualTotalMinor: Minor): Minor {
  return budgetMinor - actualTotalMinor;
}

/**
 * Savings credited toward lifetime savings and levels (DECISIONS: B1).
 * Positive savings are capped at `capBps` of the budget so an inflated budget
 * can't buy levels. Over-budget (negative) savings are never capped.
 */
export function creditedSavings(rawSavingsMinor: Minor, budgetMinor: Minor, capBps: number): Minor {
  if (rawSavingsMinor <= 0) return rawSavingsMinor;
  return Math.min(rawSavingsMinor, applyBps(budgetMinor, capBps));
}

/** B2: a run with no items cannot be checked out; the user adds an item or cancels. */
export function canFinishRun(itemCount: number): boolean {
  return itemCount > 0;
}

export interface CompletedRunSavings {
  completedAt: number;
  creditedSavingsMinor: Minor;
}

/** Sum of credited savings across completed runs. */
export function lifetimeSavings(runs: readonly CompletedRunSavings[]): Minor {
  return runs.reduce((acc, r) => acc + r.creditedSavingsMinor, 0);
}

/**
 * Highest value the running lifetime total ever reached (starting from 0).
 * Order does not need to be pre-sorted; runs are sorted by completedAt.
 */
export function peakLifetimeSavings(runs: readonly CompletedRunSavings[]): Minor {
  const sorted = [...runs].sort((a, b) => a.completedAt - b.completedAt);
  let running = 0;
  let peak = 0;
  for (const r of sorted) {
    running += r.creditedSavingsMinor;
    if (running > peak) peak = running;
  }
  return peak;
}

export interface CheckoutResult {
  actualTotalMinor: Minor;
  savingsMinor: Minor;
  creditedSavingsMinor: Minor;
  /** True when the cap reduced the credited amount. */
  capped: boolean;
}

export function computeCheckout(
  budgetMinor: Minor,
  estimatedTotalMinor: Minor,
  enteredActualMinor: Minor | null,
  capBps: number,
): CheckoutResult {
  const actualTotalMinor = resolveActualTotal(enteredActualMinor, estimatedTotalMinor);
  const savingsMinor = runSavings(budgetMinor, actualTotalMinor);
  const credited = creditedSavings(savingsMinor, budgetMinor, capBps);
  return {
    actualTotalMinor,
    savingsMinor,
    creditedSavingsMinor: credited,
    capped: credited < savingsMinor,
  };
}
