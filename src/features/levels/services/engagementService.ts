import {
  BADGE_IDS,
  badgeProgress,
  savingsShareBps,
  type BadgeId,
  type BadgeProgress,
  type BadgeStats,
} from '@/domain/badges';
import { goalProgress, validateGoalTarget, type GoalProgress } from '@/domain/goals';
import { majorToMinor } from '@/domain/money';
import { isQuestCompleted, isQuestId, questXp, type QuestId } from '@/domain/quests';
import { computeStreaks, type Streaks } from '@/domain/streaks';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import * as runsRepo from '@/shared/db/repositories/runsRepo';
import { now } from '@/shared/lib/clock';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';
import { currentSettings } from '@/shared/state/settingsStore';

import {
  CENTURY_CLUB_DEFAULT_MAJOR,
  CENTURY_CLUB_MAJOR,
  LEVELS,
  type FeatureId,
} from '../levels.config';
import { levelStanding, type LevelStanding } from '../thresholds';
import { notifyLevelUpIfAway } from './levelNotification';

/**
 * Levels, streaks, badges, goals and side quests, all derived from run rows.
 * Only facts that must never go back are stored: badges earned (`achievements`)
 * and the highest level reached (`level_events`, the ratchet in DECISIONS B3).
 */

export interface BadgeView extends BadgeProgress {
  id: BadgeId;
  unlockedAt: number | null;
}

export interface GoalView {
  id: string;
  name: string;
  targetMinor: number;
  createdAt: number;
  runsSince: number;
  progress: GoalProgress;
}

export interface SeriesPoint {
  completedAt: number;
  localDate: string;
  lifetimeMinor: number;
}

export interface Engagement {
  lifetimeMinor: number;
  peakMinor: number;
  completedCount: number;
  streak: Streaks;
  standing: LevelStanding;
  recordedLevel: number;
  badges: BadgeView[];
  goal: GoalView | null;
  questsCompleted: number;
  questXp: number;
  /** Cumulative credited savings after each completed run, oldest first. */
  series: SeriesPoint[];
}

function centuryClubMinor(currency: string, levelScale: number): number {
  const major = CENTURY_CLUB_MAJOR[currency] ?? CENTURY_CLUB_DEFAULT_MAJOR * levelScale;
  return majorToMinor(major, currency);
}

async function loadStats() {
  const settings = currentSettings();
  const [facts, savings, scannedItems, goalsCompleted, achievements, levels] = await Promise.all([
    engagementRepo.listCompletedFacts(),
    runsRepo.getSavingsStats(),
    engagementRepo.countScannedItems(),
    engagementRepo.countCompletedGoals(),
    engagementRepo.listAchievements(),
    engagementRepo.listLevelEvents(),
  ]);
  const streak = computeStreaks(facts.map((f) => ({ status: 'completed', ...f })));
  const completedQuests = facts
    .filter((f) => f.questCompleted && isQuestId(f.questId))
    .map((f) => f.questId as QuestId);
  const stats: BadgeStats = {
    completedRuns: facts.length,
    underBudgetRuns: facts.filter((f) => f.savingsMinor >= 0).length,
    bestStreak: streak.best,
    scannedItems,
    bestSavingsBps: facts.reduce(
      (best, f) => Math.max(best, savingsShareBps(f.savingsMinor, f.budgetMinor)),
      0,
    ),
    peakMinor: savings.peakMinor,
    centuryClubMinor: centuryClubMinor(settings.currency, settings.levelScale),
    goalsCompleted,
    questsCompleted: completedQuests.length,
  };
  const recordedLevel = levels.reduce((max, l) => Math.max(max, l.level), 1);
  return { facts, savings, streak, stats, completedQuests, achievements, recordedLevel };
}

async function loadGoal(): Promise<GoalView | null> {
  const goal = await engagementRepo.getActiveGoal();
  if (!goal) return null;
  const since = await engagementRepo.creditedSince(goal.createdAt);
  return {
    id: goal.id,
    name: goal.name,
    targetMinor: goal.targetMinor,
    createdAt: goal.createdAt,
    runsSince: since.runs,
    progress: goalProgress(goal.targetMinor, since.total),
  };
}

export async function getEngagement(): Promise<Engagement> {
  const settings = currentSettings();
  const { facts, savings, streak, stats, completedQuests, achievements, recordedLevel } =
    await loadStats();
  const unlocked = new Map(achievements.map((a) => [a.badgeId, a.unlockedAt]));
  let running = 0;
  const series = facts.map((f) => {
    running += f.creditedSavingsMinor;
    return { completedAt: f.completedAt, localDate: f.localDate, lifetimeMinor: running };
  });
  return {
    lifetimeMinor: savings.lifetimeMinor,
    peakMinor: savings.peakMinor,
    completedCount: savings.completedCount,
    streak,
    standing: levelStanding(
      savings.peakMinor,
      settings.currency,
      settings.levelScale,
      recordedLevel,
    ),
    recordedLevel,
    badges: BADGE_IDS.map((id) => {
      const p = badgeProgress(id, stats);
      const at = unlocked.get(id) ?? null;
      // Earned badges stay earned even if the stats later drop (B3).
      return { ...p, id, earned: p.earned || at !== null, unlockedAt: at };
    }),
    goal: await loadGoal(),
    questsCompleted: completedQuests.length,
    questXp: questXp(completedQuests),
    series,
  };
}

export interface EngagementUpdate {
  newLevels: number[];
  newBadges: BadgeId[];
  goalReached: { name: string; targetMinor: number; createdAt: number } | null;
}

/**
 * Re-checks levels, the active goal and badges, recording anything newly reached
 * with timestamp `at`. Safe to call any time; it only ever adds.
 */
export async function evaluateEngagement(at: number = now()): Promise<EngagementUpdate> {
  const settings = currentSettings();
  const loaded = await loadStats();
  const { savings, recordedLevel, achievements } = loaded;
  let stats = loaded.stats;

  const earnedLevel = levelStanding(
    savings.peakMinor,
    settings.currency,
    settings.levelScale,
  ).level;
  const newLevels: number[] = [];
  for (let level = recordedLevel + 1; level <= earnedLevel; level++) {
    await engagementRepo.insertLevelEvent(level, at);
    newLevels.push(level);
  }
  await notifyLevelUpIfAway(newLevels);

  let goalReached: EngagementUpdate['goalReached'] = null;
  const goal = await loadGoal();
  if (goal?.progress.reached) {
    await engagementRepo.completeGoal(goal.id, at);
    goalReached = { name: goal.name, targetMinor: goal.targetMinor, createdAt: goal.createdAt };
    stats = { ...stats, goalsCompleted: stats.goalsCompleted + 1 };
  }

  const have = new Set(achievements.map((a) => a.badgeId));
  const newBadges = BADGE_IDS.filter((id) => !have.has(id) && badgeProgress(id, stats).earned);
  for (const id of newBadges) await engagementRepo.insertAchievement(id, at);

  return { newLevels, newBadges, goalReached };
}

/** Judges a finished run's side quest. Re-run after an edit (Beat last time depends on the total). */
export async function judgeQuest(runId: string): Promise<boolean | null> {
  const run = await runsRepo.getRun(runId);
  if (!run || run.status !== 'completed' || !isQuestId(run.questId)) return null;
  const lines = await engagementRepo.questLineFacts(runId);
  const previous = await engagementRepo.previousActualAtStore(run.storeId, run.completedAt ?? 0);
  const done = isQuestCompleted(run.questId, {
    lineCategorySlugs: lines.map((l) => l.categorySlug),
    discountedLines: lines.filter((l) => l.discounted).length,
    couponApplied: run.couponMinor > 0,
    actualTotalMinor: run.actualTotalMinor ?? 0,
    previousActualMinor: previous,
    hasList: run.listId !== null,
    linesFromList: lines.filter((l) => l.fromList).length,
  });
  await engagementRepo.setQuestCompleted(runId, done);
  return done;
}

export interface RunOutcome {
  streak: Streaks;
  questId: QuestId | null;
  questCompleted: boolean | null;
  questXp: number;
  newBadges: BadgeId[];
  newLevels: number[];
  goalReached: { name: string; targetMinor: number; createdAt: number } | null;
}

/**
 * What a finished run earned, read back from the database by the run's completion
 * time, so the result screen shows the same thing after a reload.
 */
export async function getRunOutcome(runId: string): Promise<RunOutcome | null> {
  const run = await runsRepo.getRun(runId);
  if (!run || run.status !== 'completed' || run.completedAt === null) return null;
  const at = run.completedAt;
  const [{ streak }, achievements, levels, goals] = await Promise.all([
    loadStats(),
    engagementRepo.listAchievements(),
    engagementRepo.listLevelEvents(),
    engagementRepo.listGoals(),
  ]);
  const questId = isQuestId(run.questId) ? run.questId : null;
  const goal = goals.find((g) => g.completedAt === at);
  return {
    streak,
    questId,
    questCompleted: run.questCompleted,
    questXp: questId && run.questCompleted ? questXp([questId]) : 0,
    newBadges: achievements
      .filter((a) => a.unlockedAt === at)
      .map((a) => a.badgeId)
      .filter((id): id is BadgeId => (BADGE_IDS as readonly string[]).includes(id)),
    newLevels: levels.filter((l) => l.reachedAt === at).map((l) => l.level),
    goalReached: goal
      ? { name: goal.name, targetMinor: goal.targetMinor, createdAt: goal.createdAt }
      : null,
  };
}

/** Starts a savings goal (level 2). Replaces any active goal. */
export async function createGoal(name: string, targetMinor: number) {
  await requireFeature('savingsGoals');
  if (!name.trim() || !validateGoalTarget(targetMinor)) throw new AppError('goalInvalid');
  const goal = await engagementRepo.createGoal(name, targetMinor);
  notifyDataChanged();
  return goal;
}

export interface GoalHistoryEntry {
  id: string;
  name: string;
  targetMinor: number;
  createdAt: number;
  completedAt: number | null;
}

/** Past goals, newest first: reached ones have `completedAt`, replaced ones don't. */
export async function listGoalHistory(): Promise<GoalHistoryEntry[]> {
  const goals = await engagementRepo.listGoals();
  return goals
    .filter((g) => !g.isActive)
    .map((g) => ({
      id: g.id,
      name: g.name,
      targetMinor: g.targetMinor,
      createdAt: g.createdAt,
      completedAt: g.completedAt,
    }));
}

/** Server-side check for level-gated actions, so a stale screen can't skip a lock. */
export async function isFeatureUnlocked(feature: FeatureId): Promise<boolean> {
  const settings = currentSettings();
  const [savings, levels] = await Promise.all([
    runsRepo.getSavingsStats(),
    engagementRepo.listLevelEvents(),
  ]);
  const recorded = levels.reduce((max, l) => Math.max(max, l.level), 1);
  const level = levelStanding(
    savings.peakMinor,
    settings.currency,
    settings.levelScale,
    recorded,
  ).level;
  return level >= (LEVELS.find((l) => l.unlocks.includes(feature))?.level ?? 1);
}

export async function requireFeature(feature: FeatureId): Promise<void> {
  if (!(await isFeatureUnlocked(feature))) throw new AppError('featureLocked');
}

export interface QuestOptions {
  unlocked: boolean;
  hasPreviousRun: boolean;
}

/** What the quest picker on the start screen may offer for a store. */
export async function getQuestOptions(storeId: string | null): Promise<QuestOptions> {
  const [unlocked, previous] = await Promise.all([
    isFeatureUnlocked('sideQuests'),
    storeId ? runsRepo.listCompletedAtStore(storeId, 1) : Promise.resolve([]),
  ]);
  return { unlocked, hasPreviousRun: previous.length > 0 };
}
