/**
 * Achievement badges as pure rules over a stats snapshot. Evaluated after every
 * completed run and every edit; once earned a badge is kept (DECISIONS B3).
 */
export const BADGE_IDS = [
  'firstRun',
  'underBudget',
  'bigSaver',
  'questMaster',
  'fiveInARow',
  'tenInARow',
  'scannerPro',
  'centuryClub',
  'goalGetter',
] as const;
export type BadgeId = (typeof BADGE_IDS)[number];

export interface BadgeStats {
  completedRuns: number;
  /** Completed runs finished at or under budget. */
  underBudgetRuns: number;
  bestStreak: number;
  /** Items added by scanning, in completed runs only (B7). */
  scannedItems: number;
  /** Best single-run raw savings as a share of its budget, in bps. */
  bestSavingsBps: number;
  peakMinor: number;
  /** Century Club amount in the user's currency (A3). */
  centuryClubMinor: number;
  goalsCompleted: number;
  questsCompleted: number;
}

/** Badge thresholds; Big Saver is 20% (2000 bps) of a budget in one run. */
export const BIG_SAVER_BPS = 2000;
export const QUEST_MASTER_COUNT = 5;

export interface BadgeProgress {
  current: number;
  target: number;
  earned: boolean;
}

export function badgeProgress(id: BadgeId, s: BadgeStats): BadgeProgress {
  const [current, target] = ((): [number, number] => {
    switch (id) {
      case 'firstRun':
        return [s.completedRuns, 1];
      case 'underBudget':
        return [s.underBudgetRuns, 1];
      case 'bigSaver':
        return [s.bestSavingsBps, BIG_SAVER_BPS];
      case 'questMaster':
        return [s.questsCompleted, QUEST_MASTER_COUNT];
      case 'fiveInARow':
        return [s.bestStreak, 5];
      case 'tenInARow':
        return [s.bestStreak, 10];
      case 'scannerPro':
        return [s.scannedItems, 100];
      case 'centuryClub':
        return [Math.max(0, s.peakMinor), s.centuryClubMinor];
      case 'goalGetter':
        return [s.goalsCompleted, 1];
    }
  })();
  return { current: Math.min(Math.max(0, current), target), target, earned: current >= target };
}

export function earnedBadges(s: BadgeStats): BadgeId[] {
  return BADGE_IDS.filter((id) => badgeProgress(id, s).earned);
}

/** Savings as a share of the budget in bps, floored; 0 for a zero budget. */
export function savingsShareBps(savingsMinor: number, budgetMinor: number): number {
  if (budgetMinor <= 0) return 0;
  return Math.floor((savingsMinor * 10_000) / budgetMinor);
}
