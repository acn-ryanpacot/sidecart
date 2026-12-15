import { and, asc, count, desc, eq, gt, isNotNull, isNull, lt, sql } from 'drizzle-orm';

import { now, stamps } from '../../lib/clock';
import { getDatabase } from '../database';
import { achievements, cartItems, categories, levelEvents, runs, savingsGoals } from '../schema';

import { myRunsOnly } from './personFilter';

/** Badges and level records are permanent: rows are only ever inserted. */
export async function listAchievements(): Promise<{ badgeId: string; unlockedAt: number }[]> {
  return getDatabase()
    .select({ badgeId: achievements.badgeId, unlockedAt: achievements.unlockedAt })
    .from(achievements)
    .where(isNull(achievements.deletedAt))
    .orderBy(asc(achievements.unlockedAt));
}

export async function insertAchievement(badgeId: string, at: number): Promise<void> {
  await getDatabase()
    .insert(achievements)
    .values({ ...stamps(), id: `badge-${badgeId}`, badgeId, unlockedAt: at })
    .onConflictDoNothing({ target: achievements.badgeId });
}

export async function listLevelEvents(): Promise<{ level: number; reachedAt: number }[]> {
  return getDatabase()
    .select({ level: levelEvents.level, reachedAt: levelEvents.reachedAt })
    .from(levelEvents)
    .where(isNull(levelEvents.deletedAt))
    .orderBy(asc(levelEvents.level));
}

export async function insertLevelEvent(level: number, at: number): Promise<void> {
  await getDatabase()
    .insert(levelEvents)
    .values({ ...stamps(), id: `level-${level}`, level, reachedAt: at })
    .onConflictDoNothing({ target: levelEvents.level });
}

export interface CompletedRunFact {
  id: string;
  storeId: string;
  completedAt: number;
  localDate: string;
  budgetMinor: number;
  actualTotalMinor: number;
  savingsMinor: number;
  creditedSavingsMinor: number;
  questId: string | null;
  questCompleted: boolean | null;
}

/** Every completed run, oldest first: the input for streaks, badges, goals and the chart. */
export async function listCompletedFacts(): Promise<CompletedRunFact[]> {
  const rows = await getDatabase()
    .select({
      id: runs.id,
      storeId: runs.storeId,
      completedAt: runs.completedAt,
      localDate: runs.localDate,
      budgetMinor: runs.budgetMinor,
      actualTotalMinor: runs.actualTotalMinor,
      savingsMinor: runs.savingsMinor,
      creditedSavingsMinor: runs.creditedSavingsMinor,
      questId: runs.questId,
      questCompleted: runs.questCompleted,
    })
    .from(runs)
    .where(and(eq(runs.status, 'completed'), isNull(runs.deletedAt), await myRunsOnly()))
    .orderBy(asc(runs.completedAt), asc(runs.id));
  return rows.map((r) => ({
    ...r,
    completedAt: r.completedAt ?? 0,
    actualTotalMinor: r.actualTotalMinor ?? 0,
    savingsMinor: r.savingsMinor ?? 0,
    creditedSavingsMinor: r.creditedSavingsMinor ?? 0,
  }));
}

/** Scanner Pro (B7): scanned items still in the cart of completed runs. */
export async function countScannedItems(): Promise<number> {
  const rows = await getDatabase()
    .select({ n: count() })
    .from(cartItems)
    .innerJoin(runs, eq(runs.id, cartItems.runId))
    .where(
      and(
        eq(cartItems.addedVia, 'scan'),
        isNull(cartItems.deletedAt),
        eq(runs.status, 'completed'),
        isNull(runs.deletedAt),
        await myRunsOnly(),
      ),
    );
  return rows[0]?.n ?? 0;
}

/** Actual total of the completed run at a store just before `beforeCompletedAt`. */
/** The person's next finished run at a store after `afterCompletedAt`, if any. */
export async function nextCompletedAtStore(
  storeId: string,
  afterCompletedAt: number,
): Promise<{ id: string; questId: string | null } | undefined> {
  const rows = await getDatabase()
    .select({ id: runs.id, questId: runs.questId })
    .from(runs)
    .where(
      and(
        eq(runs.storeId, storeId),
        eq(runs.status, 'completed'),
        isNull(runs.deletedAt),
        isNotNull(runs.completedAt),
        gt(runs.completedAt, afterCompletedAt),
        await myRunsOnly(),
      ),
    )
    .orderBy(asc(runs.completedAt))
    .limit(1);
  return rows[0];
}

export async function previousActualAtStore(
  storeId: string,
  beforeCompletedAt: number,
): Promise<number | null> {
  const rows = await getDatabase()
    .select({ actual: runs.actualTotalMinor })
    .from(runs)
    .where(
      and(
        eq(runs.storeId, storeId),
        eq(runs.status, 'completed'),
        isNull(runs.deletedAt),
        isNotNull(runs.completedAt),
        lt(runs.completedAt, beforeCompletedAt),
        await myRunsOnly(),
      ),
    )
    .orderBy(desc(runs.completedAt))
    .limit(1);
  return rows[0]?.actual ?? null;
}

/** Cart facts a side quest is judged on. */
export async function questLineFacts(runId: string): Promise<
  {
    categorySlug: string | null;
    discounted: boolean;
    fromList: boolean;
  }[]
> {
  const rows = await getDatabase()
    .select({
      slug: categories.slug,
      discountMinor: cartItems.discountMinor,
      discountPercentBps: cartItems.discountPercentBps,
      listItemId: cartItems.listItemId,
    })
    .from(cartItems)
    .leftJoin(categories, eq(categories.id, cartItems.categoryId))
    .where(and(eq(cartItems.runId, runId), isNull(cartItems.deletedAt)));
  return rows.map((r) => ({
    categorySlug: r.slug ?? null,
    discounted: r.discountMinor > 0 || (r.discountPercentBps ?? 0) > 0,
    fromList: r.listItemId !== null,
  }));
}

export async function setQuestCompleted(runId: string, completed: boolean): Promise<void> {
  await getDatabase()
    .update(runs)
    .set({ questCompleted: completed, updatedAt: now() })
    .where(eq(runs.id, runId));
}

// --- Savings goals -------------------------------------------------------

export type Goal = typeof savingsGoals.$inferSelect;

export async function getActiveGoal(): Promise<Goal | undefined> {
  const rows = await getDatabase()
    .select()
    .from(savingsGoals)
    .where(and(eq(savingsGoals.isActive, true), isNull(savingsGoals.deletedAt)))
    .orderBy(desc(savingsGoals.createdAt))
    .limit(1);
  return rows[0];
}

export async function listGoals(): Promise<Goal[]> {
  return getDatabase()
    .select()
    .from(savingsGoals)
    .where(isNull(savingsGoals.deletedAt))
    .orderBy(desc(savingsGoals.createdAt));
}

/** Starts a goal. Only one is active: any other active goal is set aside (kept in history). */
export async function createGoal(name: string, targetMinor: number): Promise<Goal> {
  const db = getDatabase();
  const t = now();
  await db
    .update(savingsGoals)
    .set({ isActive: false, updatedAt: t })
    .where(eq(savingsGoals.isActive, true));
  const row = {
    ...stamps(),
    name: name.trim(),
    targetMinor,
    isActive: true,
    completedAt: null,
  };
  await db.insert(savingsGoals).values(row);
  return { ...row, deletedAt: null };
}

export async function completeGoal(id: string, at: number): Promise<void> {
  await getDatabase()
    .update(savingsGoals)
    .set({ isActive: false, completedAt: at, updatedAt: now() })
    .where(eq(savingsGoals.id, id));
}

export async function countCompletedGoals(): Promise<number> {
  const rows = await getDatabase()
    .select({ n: count() })
    .from(savingsGoals)
    .where(and(isNotNull(savingsGoals.completedAt), isNull(savingsGoals.deletedAt)));
  return rows[0]?.n ?? 0;
}

/** Credited savings of runs completed after a moment (goal progress). */
export async function creditedSince(since: number): Promise<{ total: number; runs: number }> {
  const rows = await getDatabase()
    .select({
      total: sql<number>`COALESCE(SUM(${runs.creditedSavingsMinor}), 0)`,
      n: count(),
    })
    .from(runs)
    .where(
      and(
        eq(runs.status, 'completed'),
        isNull(runs.deletedAt),
        sql`${runs.completedAt} > ${since}`,
        await myRunsOnly(),
      ),
    );
  return { total: Number(rows[0]?.total ?? 0), runs: rows[0]?.n ?? 0 };
}
