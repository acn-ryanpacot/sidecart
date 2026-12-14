import * as runsRepo from '@/shared/db/repositories/runsRepo';

export interface DashboardData {
  lifetimeMinor: number;
  peakMinor: number;
  completedCount: number;
  recentRuns: runsRepo.RunWithStore[];
  activeRun: runsRepo.RunWithStore | null;
  /** Household members' runs this phone could join (Phase 4b-2). */
  joinableRuns: runsRepo.RunWithStore[];
  /** Everyone's credited savings on this phone; shown when the household is shared. */
  householdSavingsMinor: number;
}

export const RECENT_RUNS = 5;

export async function getDashboard(): Promise<DashboardData> {
  const [stats, recentRuns, activeRun, joinable, household] = await Promise.all([
    runsRepo.getSavingsStats(),
    runsRepo.listRecentCompleted(RECENT_RUNS),
    runsRepo.getActiveRun(),
    runsRepo.listJoinableRuns(),
    runsRepo.householdSavingsMinor(),
  ]);
  return {
    lifetimeMinor: stats.lifetimeMinor,
    peakMinor: stats.peakMinor,
    completedCount: stats.completedCount,
    recentRuns,
    activeRun: activeRun ?? null,
    joinableRuns: activeRun ? [] : joinable,
    householdSavingsMinor: household,
  };
}
