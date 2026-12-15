import { computeCheckout } from '@/domain/savings';
import { getRunView, type RunView } from '@/features/run/services/runService';
import { SAVINGS_CAP_BPS } from '@/features/levels/levels.config';
import { evaluateEngagement, judgeQuest } from '@/features/levels/services/engagementService';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import * as runsRepo from '@/shared/db/repositories/runsRepo';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';

export const PAGE_SIZE = 20;

export type HistoryRow = runsRepo.RunWithStore;

export async function listHistory(
  page: number,
  filter: { storeId: string | null; month: string | null },
): Promise<HistoryRow[]> {
  return runsRepo.listHistory({ ...filter, offset: page * PAGE_SIZE, limit: PAGE_SIZE });
}

export const listHistoryMonths = runsRepo.listHistoryMonths;

export function getRunDetail(runId: string): Promise<RunView> {
  return getRunView(runId);
}

/** Edits a completed run's receipt total and recalculates its savings. */
export async function editActualTotal(runId: string, actualMinor: number): Promise<void> {
  const run = await runsRepo.getRun(runId);
  if (!run) throw new AppError('runNotFound');
  if (run.status !== 'completed') throw new AppError('runNotActive');
  if (!Number.isInteger(actualMinor) || actualMinor < 0) throw new AppError('itemInvalid');
  const checkout = computeCheckout(
    run.budgetMinor,
    run.estimatedTotalMinor,
    actualMinor,
    SAVINGS_CAP_BPS,
  );
  await runsRepo.updateRun(runId, {
    actualTotalMinor: checkout.actualTotalMinor,
    savingsMinor: checkout.savingsMinor,
    creditedSavingsMinor: checkout.creditedSavingsMinor,
  });
  // Savings, streak, quest, badges and level all follow the new total; levels and
  // badges already earned are kept (B3).
  await judgeQuest(runId);
  // The next run at this store compared itself with this total for "Beat last time".
  if (run.completedAt !== null) {
    const next = await engagementRepo.nextCompletedAtStore(run.storeId, run.completedAt);
    if (next?.questId === 'beatLastTime') await judgeQuest(next.id);
  }
  await evaluateEngagement();
  notifyDataChanged();
}
