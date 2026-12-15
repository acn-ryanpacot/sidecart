import { editActualTotal } from '@/features/history/services/historyService';
import * as run from '@/features/run/services/runService';
import * as storeService from '@/features/settings/services/storeService';
import { listCategories, seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { createTestDb } from '@/test/testDb';

import {
  createGoal,
  evaluateEngagement,
  getEngagement,
  getRunOutcome,
} from '../services/engagementService';

let clock = 1_765_500_000_000;
let storeId = '';

const item = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
  name: 'Rice',
  unitPriceMinor: 10_000,
  pricingMode: 'each',
  quantity: 1,
  weightUnit: null,
  weightMilli: null,
  discountMinor: 0,
  discountPercentBps: null,
  isTaxable: true,
  categoryId: null,
  ...over,
});

/** Finishes a run with one item; `actual` is the receipt total (minor units). */
async function trip(
  budget: number,
  actual: number,
  options: run.StartOptions = {},
  items: run.ItemDraft[] = [item()],
) {
  const id = await run.startRun(storeId, budget, options);
  for (const i of items) await run.addItem(id, i);
  const result = await run.finishRun(id, actual);
  return { id, result };
}

/** Records level 2 (Scout) without touching savings, so gated features are open. */
const unlockScout = () => engagementRepo.insertLevelEvent(2, clock);

beforeEach(async () => {
  createTestDb();
  clock = 1_765_500_000_000;
  setNow(() => (clock += 60_000));
  useSettingsStore.getState().replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP' });
  await seedCategories();
  storeId = (await storeService.createStore({ name: 'SM', taxRateBps: 1200, taxIncluded: true }))
    .id;
});

afterAll(() => setNow(null));

describe('levels', () => {
  it('records crossing a threshold once, at the run that crossed it', async () => {
    // ₱5,000 budget, ₱3,500 spent: ₱1,500 saved, all of it credited (30% cap) → Scout.
    const { id, result } = await trip(500_000, 350_000);
    expect(result.engagement.newLevels).toEqual([2]);
    expect((await getRunOutcome(id))?.newLevels).toEqual([2]);

    // Checking again finds nothing new.
    expect((await evaluateEngagement()).newLevels).toEqual([]);
    const next = await trip(100_000, 90_000);
    expect(next.result.engagement.newLevels).toEqual([]);
    expect((await getEngagement()).standing.level).toBe(2);
  });

  it('an over-budget run lowers total saved but never re-locks a level', async () => {
    await trip(500_000, 350_000);
    await trip(100_000, 300_000); // ₱2,000 over
    const e = await getEngagement();
    expect(e.lifetimeMinor).toBe(-50_000);
    expect(e.standing.level).toBe(2);
    expect(e.streak).toEqual({ current: 0, best: 1 });
  });

  it('editing an old run updates savings, streak, badges and keeps the level', async () => {
    const first = await trip(500_000, 350_000);
    await trip(100_000, 90_000);
    let e = await getEngagement();
    expect(e.streak.current).toBe(2);
    expect(e.badges.find((b) => b.id === 'bigSaver')?.earned).toBe(true);

    // The first receipt was really ₱6,000: over budget.
    await editActualTotal(first.id, 600_000);
    e = await getEngagement();
    expect(e.lifetimeMinor).toBe(-100_000 + 10_000);
    expect(e.streak).toEqual({ current: 1, best: 1 });
    expect(e.standing.level).toBe(2); // ratchet: never re-locks
    expect(e.badges.find((b) => b.id === 'bigSaver')?.earned).toBe(true); // badges are kept
  });

  it('edits can also unlock: raising savings records the new level', async () => {
    const first = await trip(500_000, 450_000);
    expect((await getEngagement()).standing.level).toBe(1);
    await editActualTotal(first.id, 350_000);
    const events = await engagementRepo.listLevelEvents();
    expect(events.map((l) => l.level)).toEqual([2]);
  });
});

describe('badges and streaks', () => {
  it('awards First Run, Under Budget and Big Saver on the first good run', async () => {
    const { id, result } = await trip(100_000, 75_000);
    expect(result.engagement.newBadges).toEqual(['firstRun', 'underBudget', 'bigSaver']);
    expect((await getRunOutcome(id))?.newBadges).toEqual(['firstRun', 'underBudget', 'bigSaver']);
  });

  it('builds a streak, skipping cancelled runs', async () => {
    await trip(100_000, 95_000);
    const cancelled = await run.startRun(storeId, 100_000);
    await run.abandonRun(cancelled);
    await trip(100_000, 95_000);
    const e = await getEngagement();
    expect(e.streak.current).toBe(2);
    const five = e.badges.find((b) => b.id === 'fiveInARow');
    expect(five).toMatchObject({ current: 2, target: 5, earned: false });
  });

  it('counts scanned items in completed runs for Scanner Pro', async () => {
    await trip(1_000_000, 10_000, {}, [item({ barcode: '4800017001030', quantity: 1 })]);
    const e = await getEngagement();
    expect(e.badges.find((b) => b.id === 'scannerPro')?.current).toBe(1);
  });
});

describe('savings goals', () => {
  it('counts only savings after the goal started, floors at zero and completes', async () => {
    await unlockScout();
    await trip(100_000, 70_000); // before the goal: not counted
    await createGoal('Noche Buena fund', 40_000);
    let e = await getEngagement();
    expect(e.goal?.progress).toMatchObject({ savedMinor: 0, reached: false });

    await trip(100_000, 110_000); // over budget: still shows zero (B6)
    e = await getEngagement();
    expect(e.goal?.progress.savedMinor).toBe(0);

    await trip(200_000, 140_000); // +₱600 credited, -₱100 earlier → ₱500 > ₱400
    const { id, result } = await trip(100_000, 99_000);
    void id;
    e = await getEngagement();
    expect(e.goal).toBeNull();
    const goals = await engagementRepo.listGoals();
    expect(goals[0]?.completedAt).not.toBeNull();
    expect(e.badges.find((b) => b.id === 'goalGetter')?.earned).toBe(true);
    // The goal was reached on the previous trip, not this one.
    expect(result.engagement.goalReached).toBeNull();
  });

  it('reports the goal on the run that reached it', async () => {
    await unlockScout();
    await createGoal('Baon', 10_000);
    const { id, result } = await trip(100_000, 80_000);
    expect(result.engagement.goalReached).toMatchObject({ name: 'Baon', targetMinor: 10_000 });
    expect((await getRunOutcome(id))?.goalReached?.name).toBe('Baon');
  });

  it('keeps one active goal and validates input', async () => {
    await expect(createGoal('A', 1000)).rejects.toMatchObject({ code: 'featureLocked' });
    await unlockScout();
    await createGoal('A', 1000);
    await createGoal('B', 2000);
    expect((await getEngagement()).goal?.name).toBe('B');
    await expect(createGoal('  ', 1000)).rejects.toMatchObject({ code: 'goalInvalid' });
    await expect(createGoal('C', 0)).rejects.toMatchObject({ code: 'goalInvalid' });
  });
});

describe('side quests', () => {
  it('judges No snacks at checkout and adds XP', async () => {
    await unlockScout();
    const snacks = (await listCategories()).find((c) => c.slug === 'snacks');
    const ok = await trip(100_000, 90_000, { questId: 'noSnacks' });
    const failed = await trip(100_000, 90_000, { questId: 'noSnacks' }, [
      item({ categoryId: snacks?.id ?? null }),
    ]);
    expect(await getRunOutcome(ok.id)).toMatchObject({ questCompleted: true, questXp: 50 });
    expect(await getRunOutcome(failed.id)).toMatchObject({ questCompleted: false, questXp: 0 });
    expect((await getEngagement()).questXp).toBe(50);
  });

  it('re-judges Beat last time when the total is edited', async () => {
    await unlockScout();
    await trip(100_000, 80_000);
    const second = await trip(100_000, 79_000, { questId: 'beatLastTime' });
    expect((await getRunOutcome(second.id))?.questCompleted).toBe(true);
    await editActualTotal(second.id, 85_000);
    expect((await getRunOutcome(second.id))?.questCompleted).toBe(false);
  });

  it("re-judges the next run's Beat last time when an earlier total is edited", async () => {
    await unlockScout();
    const first = await trip(100_000, 80_000);
    const second = await trip(100_000, 79_000, { questId: 'beatLastTime' });
    const third = await trip(100_000, 78_000, { questId: 'beatLastTime' });
    expect((await getRunOutcome(second.id))?.questCompleted).toBe(true);
    // The first receipt was really ₱700: the second run no longer beat it.
    await editActualTotal(first.id, 70_000);
    expect((await getRunOutcome(second.id))?.questCompleted).toBe(false);
    // Only the very next run compares with the first; the third still beat the second.
    expect((await getRunOutcome(third.id))?.questCompleted).toBe(true);
    await editActualTotal(first.id, 90_000);
    expect((await getRunOutcome(second.id))?.questCompleted).toBe(true);
  });

  it('needs level 2', async () => {
    await expect(run.startRun(storeId, 1000, { questId: 'noSnacks' })).rejects.toMatchObject({
      code: 'featureLocked',
    });
  });

  it('rejects unknown quest ids', async () => {
    await expect(
      run.startRun(storeId, 1000, { questId: 'flyToTheMoon' as never }),
    ).rejects.toMatchObject({ code: 'itemInvalid' });
  });
});

describe('savings series', () => {
  it('is the running credited total after each run', async () => {
    await trip(100_000, 90_000);
    await trip(100_000, 120_000);
    const e = await getEngagement();
    expect(e.series.map((p) => p.lifetimeMinor)).toEqual([10_000, -10_000]);
  });
});
