import { and, desc, eq, inArray, isNull, like, ne, or, sql, type SQL } from 'drizzle-orm';

import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import { runs, stores, type Run, type RunStatus } from '../schema';

import { myRunsOnly } from './personFilter';
import { getDeviceId, getSyncValue } from './syncStateRepo';

export interface NewRunInput {
  storeId: string;
  budgetMinor: number;
  currency: string;
  timeZone: string;
  localDate: string;
  taxRateBps: number;
  taxIncluded: boolean;
  startedAt: number;
  questId?: string | null;
  listId?: string | null;
}

export interface RunWithStore extends Run {
  storeName: string;
}

const runWithStore = {
  run: runs,
  storeName: stores.name,
};

function flatten(rows: { run: Run; storeName: string }[]): RunWithStore[] {
  return rows.map((r) => ({ ...r.run, storeName: r.storeName }));
}

export async function createRun(input: NewRunInput): Promise<Run> {
  const row = {
    ...stamps(),
    ...input,
    questId: input.questId ?? null,
    questCompleted: null,
    listId: input.listId ?? null,
    status: 'active' as const,
    completedAt: null,
    couponMinor: 0,
    subtotalMinor: 0,
    taxMinor: 0,
    estimatedTotalMinor: 0,
    actualTotalMinor: null,
    savingsMinor: null,
    creditedSavingsMinor: null,
    firedAlertsMask: 0,
    note: null,
    deviceId: await getDeviceId(),
    completedBy: null,
    startedBy: await getSyncValue('userId'),
  };
  await getDatabase().insert(runs).values(row);
  return { ...row, deletedAt: null };
}

export async function getRun(id: string): Promise<RunWithStore | undefined> {
  const rows = await getDatabase()
    .select(runWithStore)
    .from(runs)
    .innerJoin(stores, eq(stores.id, runs.storeId))
    .where(eq(runs.id, id))
    .limit(1);
  return flatten(rows)[0];
}

/**
 * The run this phone is shopping: the one it started, or a household member's run it
 * joined (Phase 4b-2). Either way it's the phone's one active run (E4).
 */
export async function getActiveRun(): Promise<RunWithStore | undefined> {
  const joined = await getSyncValue('joinedRunId');
  const mine = eq(runs.deviceId, await getDeviceId());
  const rows = await getDatabase()
    .select(runWithStore)
    .from(runs)
    .innerJoin(stores, eq(stores.id, runs.storeId))
    .where(
      and(
        eq(runs.status, 'active'),
        isNull(runs.deletedAt),
        joined ? or(mine, eq(runs.id, joined)) : mine,
      ),
    )
    .orderBy(desc(runs.startedAt))
    .limit(1);
  return flatten(rows)[0];
}

/** Active runs other phones in the household started: ones this phone could join. */
export async function listJoinableRuns(): Promise<RunWithStore[]> {
  const rows = await getDatabase()
    .select(runWithStore)
    .from(runs)
    .innerJoin(stores, eq(stores.id, runs.storeId))
    .where(
      and(
        eq(runs.status, 'active'),
        isNull(runs.deletedAt),
        ne(runs.deviceId, await getDeviceId()),
      ),
    )
    .orderBy(desc(runs.startedAt));
  return flatten(rows);
}

export type RunPatch = Partial<
  Pick<
    Run,
    | 'couponMinor'
    | 'subtotalMinor'
    | 'taxMinor'
    | 'estimatedTotalMinor'
    | 'firedAlertsMask'
    | 'status'
    | 'completedAt'
    | 'actualTotalMinor'
    | 'savingsMinor'
    | 'creditedSavingsMinor'
    | 'note'
    | 'questId'
    | 'questCompleted'
    | 'listId'
    | 'completedBy'
  >
>;

export async function updateRun(id: string, patch: RunPatch): Promise<void> {
  await getDatabase()
    .update(runs)
    .set({ ...patch, updatedAt: now() })
    .where(eq(runs.id, id));
}

/** Most recent completed runs with store names, newest first. */
export async function listRecentCompleted(limit: number): Promise<RunWithStore[]> {
  const rows = await getDatabase()
    .select(runWithStore)
    .from(runs)
    .innerJoin(stores, eq(stores.id, runs.storeId))
    .where(and(eq(runs.status, 'completed'), isNull(runs.deletedAt)))
    .orderBy(desc(runs.completedAt))
    .limit(limit);
  return flatten(rows);
}

export interface HistoryFilter {
  storeId?: string | null;
  /** 'YYYY-MM' */
  month?: string | null;
  offset: number;
  limit: number;
}

/** Completed and abandoned runs, newest first, with optional store and month filters. */
export async function listHistory(filter: HistoryFilter): Promise<RunWithStore[]> {
  const conditions: SQL[] = [
    inArray(runs.status, ['completed', 'abandoned'] satisfies RunStatus[]),
    isNull(runs.deletedAt),
  ];
  if (filter.storeId) conditions.push(eq(runs.storeId, filter.storeId));
  if (filter.month) conditions.push(like(runs.localDate, `${filter.month}-%`));
  const rows = await getDatabase()
    .select(runWithStore)
    .from(runs)
    .innerJoin(stores, eq(stores.id, runs.storeId))
    .where(and(...conditions))
    .orderBy(desc(runs.startedAt))
    .limit(filter.limit)
    .offset(filter.offset);
  return flatten(rows);
}

/** Months ('YYYY-MM') that have history, newest first. */
export async function listHistoryMonths(): Promise<string[]> {
  const rows = await getDatabase()
    .selectDistinct({ month: sql<string>`substr(${runs.localDate}, 1, 7)` })
    .from(runs)
    .where(and(inArray(runs.status, ['completed', 'abandoned']), isNull(runs.deletedAt)))
    .orderBy(desc(sql`substr(${runs.localDate}, 1, 7)`));
  return rows.map((r) => r.month);
}

/** Completed runs at a store, newest first, for budget suggestions. */
export async function listCompletedAtStore(
  storeId: string,
  limit: number,
): Promise<{ budgetMinor: number; actualTotalMinor: number }[]> {
  const rows = await getDatabase()
    .select({ budgetMinor: runs.budgetMinor, actualTotalMinor: runs.actualTotalMinor })
    .from(runs)
    .where(
      and(
        eq(runs.storeId, storeId),
        eq(runs.status, 'completed'),
        isNull(runs.deletedAt),
        await myRunsOnly(),
      ),
    )
    .orderBy(desc(runs.completedAt))
    .limit(limit);
  return rows.map((r) => ({
    budgetMinor: r.budgetMinor,
    actualTotalMinor: r.actualTotalMinor ?? 0,
  }));
}

export interface SavingsStats {
  lifetimeMinor: number;
  peakMinor: number;
  completedCount: number;
}

/**
 * Lifetime and peak savings in one query (running sum window). Never cached in a table,
 * so it can't drift from the run rows.
 */
export async function getSavingsStats(): Promise<SavingsStats> {
  // This person's runs only (decision B); see personFilter.ts.
  const me = await getSyncValue('personId');
  const rows = await getDatabase().all<{ lifetime: number; peak: number; n: number }>(sql`
    WITH r AS (
      SELECT credited_savings_minor AS c,
             SUM(credited_savings_minor) OVER (
               ORDER BY completed_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
             ) AS running
      FROM runs
      WHERE status = 'completed' AND deleted_at IS NULL
        AND (${me} IS NULL OR completed_by IS NULL OR completed_by = ${me})
    )
    SELECT COALESCE(SUM(c), 0) AS lifetime,
           MAX(0, COALESCE(MAX(running), 0)) AS peak,
           COUNT(*) AS n
    FROM r
  `);
  const row = rows[0];
  // The proxy driver returns positional arrays for raw `all`; the expo driver returns objects.
  if (Array.isArray(row)) {
    const [lifetime, peak, n] = row as unknown as number[];
    return { lifetimeMinor: lifetime ?? 0, peakMinor: peak ?? 0, completedCount: n ?? 0 };
  }
  return {
    lifetimeMinor: row?.lifetime ?? 0,
    peakMinor: row?.peak ?? 0,
    completedCount: row?.n ?? 0,
  };
}

/** Credited savings of every completed run on the phone: the household's combined total. */
export async function householdSavingsMinor(): Promise<number> {
  const rows = await getDatabase()
    .select({ total: sql<number>`COALESCE(SUM(${runs.creditedSavingsMinor}), 0)` })
    .from(runs)
    .where(and(eq(runs.status, 'completed'), isNull(runs.deletedAt)));
  return Number(rows[0]?.total ?? 0);
}
