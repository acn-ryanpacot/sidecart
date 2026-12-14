import * as run from '@/features/run/services/runService';
import { loadSettings, updateSettings } from '@/features/settings/services/settingsService';
import * as storeService from '@/features/settings/services/storeService';
import { sendEmailCode } from '@/features/sync/services/authService';
import {
  acceptInvite,
  completeSignIn,
  createInvite,
  getAccount,
  leaveHousehold,
  removeMember,
  setPendingInvite,
  setSyncRemoteFactory,
  sharePreview,
  subscribeToHousehold,
  syncNow,
} from '@/features/sync/services/syncService';
import { useSyncStore } from '@/features/sync/state/syncStore';
import { setDatabase } from '@/shared/db/database';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import * as runsRepo from '@/shared/db/repositories/runsRepo';
import * as storesRepo from '@/shared/db/repositories/storesRepo';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { FakeSyncServer } from '@/test/fakeSyncServer';
import { createTestDb, type TestDb } from '@/test/testDb';

/** Phase 4b-2: households, levels per person and shopping a run together. */

let clock = Date.UTC(2026, 11, 15, 4, 0);
let server: FakeSyncServer;
const ANA = 'ana';
const BEN = 'ben';
const opts = { taxRateBps: 1200, taxIncluded: true };

const item = (name: string, price: number): run.ItemDraft => ({
  name,
  unitPriceMinor: price,
  pricingMode: 'each',
  quantity: 1,
  weightUnit: null,
  weightMilli: null,
  discountMinor: 0,
  discountPercentBps: null,
  isTaxable: true,
  categoryId: null,
});

interface Phone {
  db: TestDb;
  user: string;
}

const phones: Phone[] = [];

/** Switches the app to this phone: its database and its signed-in user. */
function on(phone: Phone): void {
  setDatabase(phone.db.db);
  setSyncRemoteFactory(() => server.client(phone.user));
}

async function newPhone(user: string, level = 1): Promise<Phone> {
  const phone = { db: createTestDb(), user };
  phones.push(phone);
  on(phone);
  await seedCategories();
  await updateSettings({ onboarded: true, currency: 'PHP', weightUnit: 'kg' });
  for (let l = 2; l <= level; l += 1) await engagementRepo.insertLevelEvent(l, clock);
  return phone;
}

async function signIn(phone: Phone) {
  on(phone);
  await completeSignIn(
    { id: phone.user, email: `${phone.user}@example.com` },
    server.client(phone.user),
  );
  await loadSettings();
}

async function sync(phone: Phone) {
  on(phone);
  const result = await syncNow();
  if (!result) throw new Error(`sync failed: ${useSyncStore.getState().errorCode}`);
  return result;
}

async function trip(storeId: string, price: number, budget = 100_000) {
  const id = await run.startRun(storeId, budget);
  await run.addItem(id, item('Rice', price));
  await run.finishRun(id, null);
  return id;
}

/** Ana (level 6, owner) and Ben (level 1) in one household, both synced. */
async function household() {
  const ana = await newPhone(ANA, 6);
  const sm = await storeService.createStore({ name: 'SM', ...opts });
  await signIn(ana);
  const code = await createInvite();

  const ben = await newPhone(BEN);
  const pg = await storeService.createStore({ name: 'Puregold', ...opts });
  await signIn(ben);
  await acceptInvite(code);
  await sync(ana);
  return { ana, ben, sm: sm.id, pg: pg.id };
}

beforeEach(() => {
  server = new FakeSyncServer();
  phones.length = 0;
  clock = Date.UTC(2026, 11, 15, 4, 0);
  setNow(() => (clock += 60_000));
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', weightUnit: 'kg' });
});

afterAll(() => {
  setNow(null);
  setSyncRemoteFactory(() => null);
});

describe('invites', () => {
  it('only the owner at level 6 can invite (decision A)', async () => {
    const low = await newPhone('low', 5);
    await signIn(low);
    await expect(createInvite()).rejects.toMatchObject({ code: 'featureLocked' });
  });

  it('lets an invited person sign in below level 6', async () => {
    await newPhone(BEN, 1);
    await expect(sendEmailCode('ben@example.com')).rejects.toMatchObject({ code: 'featureLocked' });
    await setPendingInvite('abcd2345');
    // Past the level check; this test build has no Supabase, so it stops there.
    await expect(sendEmailCode('ben@example.com')).rejects.toMatchObject({
      code: 'syncNotConfigured',
    });
  });

  it('rejects malformed and unknown codes', async () => {
    const ben = await newPhone(BEN);
    await signIn(ben);
    await expect(acceptInvite('nope')).rejects.toMatchObject({ code: 'inviteInvalid' });
    await expect(acceptInvite('ZZZZ2222')).rejects.toMatchObject({ code: 'inviteInvalid' });
  });

  it('previews what joining shares', async () => {
    await newPhone(BEN);
    const store = await storeService.createStore({ name: 'SM', ...opts });
    await trip(store.id, 5000);
    expect(await sharePreview()).toEqual({ runs: 1, stores: 1, lists: 0 });
  });
});

describe('a shared household', () => {
  it('shares stores both ways and keeps personal things personal', async () => {
    const { ana, ben } = await household();
    on(ben);
    await engagementRepo.createGoal('Bike', 500_000);
    await sync(ben);
    await sync(ana);
    expect((await storesRepo.listStores()).map((s) => s.name).sort()).toEqual(['Puregold', 'SM']);
    expect(await engagementRepo.getActiveGoal()).toBeUndefined();
    await sync(ben);
    expect((await storesRepo.listStores()).map((s) => s.name).sort()).toEqual(['Puregold', 'SM']);
    expect(useSyncStore.getState().members.map((m) => [m.userId, m.role])).toEqual([
      [ANA, 'owner'],
      [BEN, 'member'],
    ]);
  });

  it("counts each person's own runs for levels, with a household total (decision B)", async () => {
    const { ana, ben, sm } = await household();
    on(ana);
    await trip(sm, 10_000); // Ana saves ₱900 → credited 30% of ₱1,000 = ₱300
    await sync(ana);
    on(ben);
    await sync(ben);
    await trip(sm, 50_000); // Ben saves ₱500 → credited ₱300
    await sync(ben);
    await sync(ana);

    const stats = await runsRepo.getSavingsStats();
    expect(stats.completedCount).toBe(1);
    expect(await runsRepo.householdSavingsMinor()).toBe(60_000);
    // Both runs are in Ana's history.
    expect(await runsRepo.listRecentCompleted(5)).toHaveLength(2);
    // Ben's badges are his own.
    on(ben);
    expect((await runsRepo.getSavingsStats()).completedCount).toBe(1);
  });

  it("tells a phone when it's joined on another of the person's phones", async () => {
    const { ana } = await household();
    const ben2 = await newPhone(BEN);
    await signIn(ben2);
    expect((await storesRepo.listStores()).map((s) => s.name).sort()).toEqual(['Puregold', 'SM']);
    // Ana renames a store; Ben's second phone must not push an old copy back over it.
    on(ana);
    const sm = (await storesRepo.listStores()).find((s) => s.name === 'SM')!;
    await storeService.updateStore(sm.id, { name: 'SM Megamall', ...opts });
    await sync(ana);
    await sync(ben2);
    await sync(ana);
    expect((await storesRepo.getStore(sm.id))?.name).toBe('SM Megamall');
  });

  it('a removed member keeps their copy and gets a household of their own', async () => {
    const { ana, ben } = await household();
    on(ana);
    await removeMember(BEN);
    expect(useSyncStore.getState().members).toHaveLength(1);
    await sync(ben);
    const account = await getAccount();
    expect(account?.householdId).not.toBe(server.members.get(ANA)?.householdId);
    expect(useSyncStore.getState().members.map((m) => m.role)).toEqual(['owner']);
    // Everything on Ben's phone is uploaded to his new household.
    expect(
      [...server.rows.values()].filter(
        (r) => r.scopeId === account?.householdId && r.table === 'stores',
      ),
    ).toHaveLength(2);
    // Ana's later changes no longer reach him.
    on(ana);
    await storeService.createStore({ name: 'S&R', ...opts });
    await sync(ana);
    await sync(ben);
    expect((await storesRepo.listStores()).map((s) => s.name)).not.toContain('S&R');
  });

  it('a member can leave', async () => {
    const { ben } = await household();
    on(ben);
    await leaveHousehold();
    expect(useSyncStore.getState().members.map((m) => m.userId)).toEqual([BEN]);
    expect(await storesRepo.listStores()).toHaveLength(2);
  });
});

describe('shopping a run together', () => {
  it('lets Ben join Ana’s run, add items she sees, and finish it', async () => {
    const { ana, ben, sm } = await household();
    on(ana);
    const runId = await run.startRun(sm, 200_000);
    await run.addItem(runId, item('Eggs', 12_000));
    await sync(ana);

    await sync(ben);
    const joinable = await run.getJoinableRuns();
    expect(joinable.map((r) => [r.id, r.startedBy])).toEqual([[runId, ANA]]);
    await run.joinRun(runId);
    expect((await run.getActiveRun())?.id).toBe(runId);
    expect(await run.getJoinableRuns()).toEqual([]);
    await expect(run.startRun(sm, 100_000)).rejects.toMatchObject({ code: 'activeRunExists' });
    await run.addItem(runId, item('Milk', 9_000));
    await sync(ben);

    await sync(ana);
    const view = await run.getRunView(runId);
    expect(view.items.map((i) => i.name).sort()).toEqual(['Eggs', 'Milk']);
    expect(view.remainingMinor).toBe(200_000 - 21_000);

    on(ben);
    await run.finishRun(runId, null);
    expect(await run.getActiveRun()).toBeUndefined();
    await sync(ben);
    await sync(ana);
    expect(await run.getActiveRun()).toBeUndefined();
    const finished = await runsRepo.getRun(runId);
    expect(finished?.completedBy).toBe(BEN);
  });

  it('can stop shopping a joined run, which carries on for the others', async () => {
    const { ana, ben, sm } = await household();
    on(ana);
    const runId = await run.startRun(sm, 200_000);
    await sync(ana);
    await sync(ben);
    await run.joinRun(runId);
    await run.leaveJoinedRun();
    expect(await run.getActiveRun()).toBeUndefined();
    expect((await run.getJoinableRuns()).map((r) => r.id)).toEqual([runId]);
  });

  it('hears about the other phone’s changes live', async () => {
    const { ana, ben, sm } = await household();
    on(ben);
    const heard = jest.fn();
    const off = await subscribeToHousehold(heard);
    on(ana);
    await run.startRun(sm, 100_000);
    await sync(ana);
    expect(heard).toHaveBeenCalled();
    off();
  });
});
