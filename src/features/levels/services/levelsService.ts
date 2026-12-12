import * as runsRepo from '@/shared/db/repositories/runsRepo';

export type LevelStats = runsRepo.SavingsStats;

export function getLevelStats(): Promise<LevelStats> {
  return runsRepo.getSavingsStats();
}
