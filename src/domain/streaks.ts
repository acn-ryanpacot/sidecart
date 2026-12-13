/**
 * Streak: consecutive completed runs finished at or under budget. Cancelled runs
 * are skipped (they neither extend nor break it); an over-budget run resets it.
 */
export interface StreakRun {
  status: 'active' | 'completed' | 'abandoned';
  /** Raw run savings (budget − actual); negative when over budget. */
  savingsMinor: number | null;
}

export interface Streaks {
  current: number;
  best: number;
}

/** `runs` must be in the order they were completed, oldest first. */
export function computeStreaks(runs: readonly StreakRun[]): Streaks {
  let current = 0;
  let best = 0;
  for (const run of runs) {
    if (run.status !== 'completed') continue;
    current = (run.savingsMinor ?? 0) >= 0 ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { current, best };
}
