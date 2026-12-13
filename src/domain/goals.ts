export interface GoalProgress {
  /** Savings toward the goal, never below zero (B6). */
  savedMinor: number;
  /** 0–10000 bps, capped at 100%. */
  progressBps: number;
  reached: boolean;
}

/**
 * Progress of a savings goal from the credited savings of runs completed after it
 * was created. Being behind shows as zero, not a negative amount.
 */
export function goalProgress(targetMinor: number, creditedSinceMinor: number): GoalProgress {
  const saved = Math.max(0, creditedSinceMinor);
  if (targetMinor <= 0) return { savedMinor: saved, progressBps: 10_000, reached: true };
  return {
    savedMinor: saved,
    progressBps: Math.min(10_000, Math.floor((saved * 10_000) / targetMinor)),
    reached: saved >= targetMinor,
  };
}

export function validateGoalTarget(targetMinor: number): boolean {
  return Number.isInteger(targetMinor) && targetMinor > 0 && targetMinor <= 1_000_000_000;
}
