import { badgeProgress, earnedBadges, savingsShareBps, type BadgeStats } from '../badges';
import { goalProgress, validateGoalTarget } from '../goals';
import { ratchetedProgress } from '../levels';
import { putBackSuggestions } from '../putBack';
import {
  availableQuests,
  isQuestCompleted,
  isQuestId,
  questDef,
  questXp,
  type QuestFacts,
} from '../quests';
import { computeStreaks, type StreakRun } from '../streaks';

const done = (savingsMinor: number): StreakRun => ({ status: 'completed', savingsMinor });
const cancelled: StreakRun = { status: 'abandoned', savingsMinor: null };

describe('streaks', () => {
  it('counts runs at or under budget in a row', () => {
    expect(computeStreaks([done(100), done(0), done(5)])).toEqual({ current: 3, best: 3 });
  });

  it('resets on an over-budget run and remembers the best', () => {
    expect(computeStreaks([done(1), done(1), done(1), done(-1), done(1)])).toEqual({
      current: 1,
      best: 3,
    });
  });

  it('skips cancelled and active runs', () => {
    expect(
      computeStreaks([done(1), cancelled, done(1), { status: 'active', savingsMinor: null }]),
    ).toEqual({ current: 2, best: 2 });
    expect(computeStreaks([])).toEqual({ current: 0, best: 0 });
  });
});

const stats = (over: Partial<BadgeStats> = {}): BadgeStats => ({
  completedRuns: 0,
  underBudgetRuns: 0,
  bestStreak: 0,
  scannedItems: 0,
  bestSavingsBps: 0,
  peakMinor: 0,
  centuryClubMinor: 500_000,
  goalsCompleted: 0,
  questsCompleted: 0,
  ...over,
});

describe('badges', () => {
  it('earns nothing at the start', () => {
    expect(earnedBadges(stats())).toEqual([]);
  });

  it('earns each badge exactly at its threshold', () => {
    const at = stats({
      completedRuns: 1,
      underBudgetRuns: 1,
      bestStreak: 10,
      scannedItems: 100,
      bestSavingsBps: 2000,
      peakMinor: 500_000,
      goalsCompleted: 1,
      questsCompleted: 5,
    });
    expect(earnedBadges(at)).toHaveLength(9);
    const below = stats({
      bestStreak: 4,
      scannedItems: 99,
      bestSavingsBps: 1999,
      peakMinor: 499_999,
      questsCompleted: 4,
    });
    expect(earnedBadges(below)).toEqual([]);
  });

  it('reports progress, clamped to the target', () => {
    expect(badgeProgress('fiveInARow', stats({ bestStreak: 3 }))).toEqual({
      current: 3,
      target: 5,
      earned: false,
    });
    expect(badgeProgress('scannerPro', stats({ scannedItems: 250 }))).toEqual({
      current: 100,
      target: 100,
      earned: true,
    });
    expect(badgeProgress('centuryClub', stats({ peakMinor: -50 })).current).toBe(0);
  });

  it('computes savings share in bps', () => {
    expect(savingsShareBps(40_000, 200_000)).toBe(2000);
    expect(savingsShareBps(-100, 1000)).toBe(-1000);
    expect(savingsShareBps(100, 0)).toBe(0);
  });
});

describe('goals', () => {
  it('shows zero rather than negative progress (B6)', () => {
    expect(goalProgress(200_000, -5000)).toEqual({
      savedMinor: 0,
      progressBps: 0,
      reached: false,
    });
  });

  it('caps at 100% and reports reached', () => {
    expect(goalProgress(200_000, 98_640)).toMatchObject({ progressBps: 4932, reached: false });
    expect(goalProgress(200_000, 250_000)).toEqual({
      savedMinor: 250_000,
      progressBps: 10_000,
      reached: true,
    });
    expect(goalProgress(0, 0).reached).toBe(true);
  });

  it('validates targets', () => {
    expect(validateGoalTarget(1)).toBe(true);
    expect(validateGoalTarget(0)).toBe(false);
    expect(validateGoalTarget(1.5)).toBe(false);
    expect(validateGoalTarget(2_000_000_000)).toBe(false);
  });
});

const facts = (over: Partial<QuestFacts> = {}): QuestFacts => ({
  lineCategorySlugs: ['dairy', null],
  discountedLines: 0,
  couponApplied: false,
  actualTotalMinor: 10_000,
  previousActualMinor: null,
  hasList: false,
  linesFromList: 0,
  ...over,
});

describe('side quests', () => {
  it('no snacks: any line in Snacks fails; an empty cart does not count', () => {
    expect(isQuestCompleted('noSnacks', facts())).toBe(true);
    expect(isQuestCompleted('noSnacks', facts({ lineCategorySlugs: ['snacks'] }))).toBe(false);
    expect(isQuestCompleted('noSnacks', facts({ lineCategorySlugs: [] }))).toBe(false);
  });

  it('beat last time: strictly less than the previous run at the store', () => {
    expect(isQuestCompleted('beatLastTime', facts({ previousActualMinor: 10_001 }))).toBe(true);
    expect(isQuestCompleted('beatLastTime', facts({ previousActualMinor: 10_000 }))).toBe(false);
    expect(isQuestCompleted('beatLastTime', facts())).toBe(false);
  });

  it('coupon hunter: two discounts, or one discount plus the run coupon', () => {
    expect(isQuestCompleted('couponHunter', facts({ discountedLines: 2 }))).toBe(true);
    expect(
      isQuestCompleted('couponHunter', facts({ discountedLines: 1, couponApplied: true })),
    ).toBe(true);
    expect(isQuestCompleted('couponHunter', facts({ discountedLines: 1 }))).toBe(false);
  });

  it('stick to the list: every line came from the list', () => {
    expect(isQuestCompleted('stickToList', facts({ hasList: true, linesFromList: 2 }))).toBe(true);
    expect(isQuestCompleted('stickToList', facts({ hasList: true, linesFromList: 1 }))).toBe(false);
    expect(isQuestCompleted('stickToList', facts({ hasList: false, linesFromList: 2 }))).toBe(
      false,
    );
  });

  it('offers only quests that make sense for the run', () => {
    const ids = (c: { hasPreviousRun: boolean; hasList: boolean }) =>
      availableQuests(c).map((q) => q.id);
    expect(ids({ hasPreviousRun: false, hasList: false })).toEqual(['noSnacks', 'couponHunter']);
    expect(ids({ hasPreviousRun: true, hasList: true })).toHaveLength(4);
  });

  it('adds up XP and recognises quest ids', () => {
    expect(questXp(['noSnacks', 'couponHunter', 'stickToList'])).toBe(120);
    expect(questDef('beatLastTime').xp).toBe(50);
    expect(isQuestId('noSnacks')).toBe(true);
    expect(isQuestId('nope')).toBe(false);
    expect(isQuestId(null)).toBe(false);
  });
});

describe('put-back suggestions', () => {
  const lines = [
    { id: 'rice', savesMinor: 38_500 },
    { id: 'chips', savesMinor: 8_900 },
    { id: 'soda', savesMinor: 4_500 },
    { id: 'free', savesMinor: 0 },
  ];

  it('picks the cheapest single line that gets back under', () => {
    expect(putBackSuggestions(lines, 4_000)).toEqual(['soda']);
    expect(putBackSuggestions(lines, 5_000)).toEqual(['chips']);
  });

  it('combines the biggest lines when no single line is enough', () => {
    expect(putBackSuggestions(lines, 45_000)).toEqual(['rice', 'chips']);
  });

  it('gives nothing when under budget or when three lines cannot cover it', () => {
    expect(putBackSuggestions(lines, 0)).toEqual([]);
    expect(putBackSuggestions(lines, 100_000)).toEqual([]);
  });
});

describe('level ratchet', () => {
  const t = [0, 125_000, 375_000, 750_000];

  it('keeps a recorded level when the peak drops below it', () => {
    const p = ratchetedProgress(100_000, t, 2);
    expect(p.level).toBe(2);
    expect(p.toNextMinor).toBe(275_000);
    expect(p.progressBps).toBe(0);
  });

  it('uses the peak when it is higher than the record', () => {
    expect(ratchetedProgress(400_000, t, 1).level).toBe(3);
    expect(ratchetedProgress(800_000, t, 2)).toMatchObject({ level: 4, nextLevel: null });
  });
});
