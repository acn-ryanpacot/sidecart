import * as runsRepo from '@/shared/db/repositories/runsRepo';

export interface DashboardData {
  lifetimeMinor: number;
  peakMinor: number;
  completedCount: number;
  recentRuns: runsRepo.RunWithStore[];
  activeRun: runsRepo.RunWithStore | null;
}

export const RECENT_RUNS = 5;

export async function getDashboard(): Promise<DashboardData> {
  const [stats, recentRuns, activeRun] = await Promise.all([
    runsRepo.getSavingsStats(),
    runsRepo.listRecentCompleted(RECENT_RUNS),
    runsRepo.getActiveRun(),
  ]);
  return {
    lifetimeMinor: stats.lifetimeMinor,
    peakMinor: stats.peakMinor,
    completedCount: stats.completedCount,
    recentRuns,
    activeRun: activeRun ?? null,
  };
}
