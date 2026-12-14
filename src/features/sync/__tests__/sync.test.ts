import { eq } from 'drizzle-orm';

import * as run from '@/features/run/services/runService';
import {
  buildBackupJson,
  restoreBackup,
  resetAllData,
} from '@/features/settings/services/backupService';
import { loadSettings, updateSettings } from '@/features/settings/services/settingsService';
import * as storeService from '@/features/settings/services/storeService';
import { pullChanges, pushChanges, syncOnce, PULL_PAGE } from '@/features/sync/services/syncEngine';
import {
  completeSignIn,
  forgetAccount,
  getAccount,
  pendingChangeCount,
  requireSignedOut,
  setSyncRemoteFactory,
  syncNow,
} from '@/features/sync/services/syncService';
import { useSyncStore } from '@/features/sync/state/syncStore';
import { setDatabase } from '@/shared/db/database';
import { migrations } from '@/shared/db/migrations';
import { listCategories, seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import * as runsRepo from '@/shared/db/repositories/runsRepo';
import * as storesRepo from '@/shared/db/repositories/storesRepo';
import * as syncState from '@/shared/db/repositories/syncStateRepo';
import { cartItems, products, runs, stores } from '@/shared/db/schema';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { FakeSyncServer } from '@/test/fakeSyncServer';
import { applyMigrations, createTestDb, type TestDb } from '@/test/testDb';

let clock = Date.UTC(2026, 11, 14, 4, 0);
let server: FakeSyncServer;
const USER = 'user-1';

const item = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
  name: 'Eggs',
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

/** A phone: its own database, switched in as the app database while in use. */
async function newPhone(): Promise<TestDb> {
  const phone = createTestDb();
  await seedCategories();
  // Currency is a per-phone setting; both phones were set up in pesos.
  await updateSettings({ onboarded: true, currency: 'PHP', weightUnit: 'kg' });
  return phone;
}

function onPhone(phone: TestDb): void {
  setDatabase(phone.db);
}

async function signIn(phone: TestDb, userId = USER) {
  onPhone(phone);
  // The app's remote always speaks for whoever is signed in.
  setSyncRemoteFactory(() => server.client(userId));
  return completeSignIn({ id: userId, email: `${userId}@example.com` }, server.client(userId));
}

async function sync(phone: TestDb, userId = USER) {
  onPhone(phone);
  const account = await getAccount();
  if (!account) throw new Error('not signed in');
  return syncOnce(server.client(userId), account);
}

const storeOpts = { taxRateBps: 1200, taxIncluded: true };

beforeEach(() => {
  server = new FakeSyncServer();
  setSyncRemoteFactory(() => server.client(USER));
  clock = Date.UTC(2026, 11, 14, 4, 0);
  setNow(() => (clock += 60_000));
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', weightUnit: 'kg' });
});

afterAll(() => {
  setNow(null);
  setSyncRemoteFactory(() => null);
});

describe('local bookkeeping', () => {
  it('queues every change to a synced table, and nothing else', async () => {
    await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    await updateSettings({ colorTheme: 'ube' });
    await updateSettings({ monthlyBudgetMinor: 4_000_000 });
    const queued = await syncState.listOutbox();
    expect(queued.map((e) => `${e.tableName}/${e.rowId}`).sort()).toEqual(
      [`settings/setting-monthlyBudgetMinor`, `stores/${store.id}`].sort(),
    );
  });

  it('gives categories, badges, levels and settings the same ids on every phone', async () => {
    await newPhone();
    await engagementRepo.insertLevelEvent(2, clock);
    await engagementRepo.insertAchievement('firstRun', clock);
    const cats = await listCategories();
    expect(cats.every((c) => c.id === `cat-${c.slug}`)).toBe(true);
    expect((await syncState.listOutbox()).map((e) => e.rowId)).toEqual(
      expect.arrayContaining(['level-2', 'badge-firstRun']),
    );
  });

  it('keeps one active run per phone, not per database', async () => {
    const phone = await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    await run.startRun(store.id, 100_000);
    // A run another phone started arrives through sync and stays out of the way.
    await phone.db.insert(runs).values({
      ...(await phone.db.select().from(runs))[0]!,
      id: 'other-phone-run',
      deviceId: 'other-device',
    });
    expect((await runsRepo.getActiveRun())?.deviceId).toBe(await syncState.getDeviceId());
    await expect(run.startRun(store.id, 100_000)).rejects.toMatchObject({
      code: 'activeRunExists',
    });
  });
});

describe('migration 0004', () => {
  it('moves old random ids to stable ones without breaking references', async () => {
    const phone = createTestDb({ migrate: false });
    applyMigrations(phone.raw, migrations, 2);
    const t = 1_700_000_000_000;
    phone.raw
      .exec(`INSERT INTO categories (id, created_at, updated_at, slug, name, icon, sort_order, default_taxable)
      VALUES ('random-cat', ${t}, ${t}, 'dairy', 'Dairy', 'x', 1, 1)`);
    phone.raw
      .exec(`INSERT INTO products (id, created_at, updated_at, normalized_name, display_name, category_id, source)
      VALUES ('p1', ${t}, ${t}, 'milk', 'Milk', 'random-cat', 'user')`);
    phone.raw.exec(
      `INSERT INTO achievements (id, created_at, updated_at, badge_id, unlocked_at) VALUES ('a1', ${t}, ${t}, 'firstRun', ${t})`,
    );
    phone.raw.exec(
      `INSERT INTO stores (id, created_at, updated_at, name, tax_rate_bps, tax_included, is_default) VALUES ('s1', ${t}, ${t}, 'SM', 1200, 1, 1)`,
    );
    phone.raw
      .exec(`INSERT INTO runs (id, created_at, updated_at, store_id, status, currency, time_zone, local_date, started_at, budget_minor, tax_rate_bps, tax_included)
      VALUES ('r1', ${t}, ${t}, 's1', 'active', 'PHP', 'Asia/Manila', '2026-12-01', ${t}, 100000, 1200, 1)`);

    applyMigrations(phone.raw, migrations);

    const one = (q: string) => phone.raw.prepare(q).get() as Record<string, unknown>;
    expect(one(`SELECT category_id FROM products WHERE id = 'p1'`).category_id).toBe('cat-dairy');
    expect(one(`SELECT id FROM achievements`).id).toBe('badge-firstRun');
    expect(one(`SELECT device_id FROM runs`).device_id).toBe(
      one(`SELECT value FROM sync_state WHERE key = 'deviceId'`).value,
    );
    expect(one(`PRAGMA foreign_key_check`)).toBeUndefined();
  });
});

describe('sign-in and sync between two phones', () => {
  it('uploads everything on first sign-in and gives it to the second phone', async () => {
    const a = await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    const runId = await run.startRun(store.id, 100_000);
    await run.addItem(runId, item({ categoryId: 'cat-dairy' }));
    await run.finishRun(runId, null);
    await updateSettings({ monthlyBudgetMinor: 4_000_000, colorTheme: 'ube' });

    const result = await signIn(a);
    expect(result?.pushed).toBeGreaterThan(0);
    expect(await pendingChangeCount()).toBe(0);
    expect(useSyncStore.getState()).toMatchObject({ status: 'idle', errorCode: null });
    // Runs finished before sign-in belong to this person.
    expect((await a.db.select().from(runs))[0]?.completedBy).toBe(USER);

    const b = await newPhone();
    await updateSettings({ colorTheme: 'quest' });
    await signIn(b);
    expect((await storesRepo.listStores()).map((s) => s.name)).toEqual(['SM']);
    const history = await runsRepo.listRecentCompleted(5);
    expect(history).toHaveLength(1);
    expect((await b.db.select().from(cartItems))[0]?.categoryId).toBe('cat-dairy');
    // The monthly budget follows the person; the theme stays on each phone.
    const settings = await loadSettings();
    expect(settings.monthlyBudgetMinor).toBe(4_000_000);
    expect(settings.colorTheme).toBe('quest');
    // Levels and badges earned on phone A arrive as the same records.
    onPhone(a);
    const badgesA = (await engagementRepo.listAchievements()).map((x) => x.badgeId).sort();
    onPhone(b);
    expect((await engagementRepo.listAchievements()).map((x) => x.badgeId).sort()).toEqual(badgesA);
  });

  it('sends edits and deletes both ways', async () => {
    const a = await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    await signIn(a);
    const b = await newPhone();
    await signIn(b);

    await storeService.updateStore(store.id, { name: 'SM Megamall', ...storeOpts });
    await sync(b);
    onPhone(a);
    await sync(a);
    expect((await storesRepo.getStore(store.id))?.name).toBe('SM Megamall');

    await storeService.deleteStore(store.id);
    await sync(a);
    await sync(b);
    expect(await storesRepo.listStores()).toEqual([]);
  });

  it('lets the edit that reaches the server last win', async () => {
    const a = await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    await signIn(a);
    const b = await newPhone();
    await signIn(b);

    // Both phones edit offline. B's edit is older but reaches the server last.
    await storeService.updateStore(store.id, { name: 'From B', ...storeOpts });
    onPhone(a);
    await storeService.updateStore(store.id, { name: 'From A', ...storeOpts });
    await sync(a);
    await sync(b);
    await sync(a);
    expect((await storesRepo.getStore(store.id))?.name).toBe('From B');
    onPhone(b);
    expect((await storesRepo.getStore(store.id))?.name).toBe('From B');
  });

  it("never overwrites a local edit that hasn't been sent yet", async () => {
    const a = await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    await signIn(a);
    const b = await newPhone();
    await signIn(b);
    await storeService.updateStore(store.id, { name: 'From B', ...storeOpts });
    await sync(b);

    onPhone(a);
    await storeService.updateStore(store.id, { name: 'From A', ...storeOpts });
    const account = (await getAccount())!;
    // Pull only: A's unsent edit must survive and then win when it's pushed.
    const pulled = await pullChanges(server.client(USER));
    expect(pulled.skipped).toBe(1);
    expect((await storesRepo.getStore(store.id))?.name).toBe('From A');
    await pushChanges(server.client(USER), account);
    await sync(b);
    expect((await storesRepo.getStore(store.id))?.name).toBe('From A');
  });

  it('keeps a change made while its push was in flight', async () => {
    const a = await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    await signIn(a);
    await storeService.updateStore(store.id, { name: 'One', ...storeOpts });
    const account = (await getAccount())!;
    const client = server.client(USER, {
      beforePush: () => storeService.updateStore(store.id, { name: 'Two', ...storeOpts }),
    });
    // The hook edits during every push, so only check the first round's outcome.
    const entries = await syncState.listOutbox();
    await client.push([]);
    expect(await syncState.listOutbox()).not.toEqual(entries);
    await pushChanges(server.client(USER), account);
    expect(server.live('stores')[0]?.data.name).toBe('Two');
    expect(await pendingChangeCount()).toBe(0);
  });

  it('merges products two phones made for the same barcode', async () => {
    const a = await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    await signIn(a);
    const b = await newPhone();
    await signIn(b);

    // Offline, both phones scan the same new product. A's is older.
    onPhone(a);
    const older = await productsRepo.insertBarcodeProduct({
      barcode: '4800016644290',
      displayName: 'Piattos',
      brand: null,
      categoryId: 'cat-snacks',
      source: 'user',
    });
    onPhone(b);
    const newer = await productsRepo.insertBarcodeProduct({
      barcode: '4800016644290',
      displayName: 'Piattos Cheese',
      brand: null,
      categoryId: 'cat-snacks',
      source: 'user',
    });
    const runId = await run.startRun(store.id, 100_000);
    await run.addItem(runId, item({ name: 'Piattos Cheese', productId: newer.id }));

    await sync(a);
    await sync(b);
    await sync(a);

    for (const phone of [a, b]) {
      onPhone(phone);
      expect((await productsRepo.findByBarcode('4800016644290'))?.id).toBe(older.id);
    }
    onPhone(b);
    expect((await b.db.select().from(cartItems))[0]?.productId).toBe(older.id);
    expect(server.live('products').map((p) => p.id)).toEqual([older.id]);
  });

  it('keeps only the newest active savings goal when two phones start one', async () => {
    const a = await newPhone();
    await signIn(a);
    const b = await newPhone();
    await signIn(b);
    onPhone(a);
    await engagementRepo.createGoal('Rice cooker', 300_000);
    onPhone(b);
    await engagementRepo.createGoal('New shoes', 500_000);
    await sync(a);
    await sync(b);
    await sync(a);
    for (const phone of [a, b]) {
      onPhone(phone);
      const active = await engagementRepo.getActiveGoal();
      expect(active?.name).toBe('New shoes');
    }
  });

  it('pages through large pulls', async () => {
    const a = await newPhone();
    for (let i = 0; i < PULL_PAGE + 20; i++) {
      await storesRepo.createStore({ name: `Store ${i}`, ...storeOpts });
    }
    await signIn(a);
    const b = await newPhone();
    await signIn(b);
    expect(await storesRepo.listStores()).toHaveLength(PULL_PAGE + 20);
  });

  it('shows an error and keeps changes when offline', async () => {
    const a = await newPhone();
    await storeService.createStore({ name: 'SM', ...storeOpts });
    await signIn(a);
    await storeService.createStore({ name: 'Puregold', ...storeOpts });
    server.offline = true;
    expect(await syncNow()).toBeNull();
    expect(useSyncStore.getState()).toMatchObject({ status: 'error', errorCode: 'syncFailed' });
    expect(await pendingChangeCount()).toBe(1);
    server.offline = false;
    expect(await syncNow()).not.toBeNull();
    expect(await pendingChangeCount()).toBe(0);
    expect(server.live('stores')).toHaveLength(2);
  });

  it("only sees the account's own data", async () => {
    const a = await newPhone();
    await storeService.createStore({ name: 'Mine', ...storeOpts });
    await signIn(a);
    const other = await newPhone();
    await storeService.createStore({ name: 'Theirs', ...storeOpts });
    await signIn(other, 'user-2');
    expect((await storesRepo.listStores()).map((s) => s.name)).toEqual(['Theirs']);
  });
});

describe('signed-in safety', () => {
  it('blocks restore and reset while signed in, and allows them after signing out', async () => {
    const a = await newPhone();
    await storeService.createStore({ name: 'SM', ...storeOpts });
    const backup = await buildBackupJson();
    await signIn(a);
    await expect(requireSignedOut()).rejects.toMatchObject({ code: 'signedIn' });
    await expect(restoreBackup(backup)).rejects.toMatchObject({ code: 'signedIn' });
    await expect(resetAllData()).rejects.toMatchObject({ code: 'signedIn' });

    await forgetAccount();
    expect(useSyncStore.getState().status).toBe('signedOut');
    expect(await storesRepo.listStores()).toHaveLength(1);
    await restoreBackup(backup);
    await resetAllData();
    expect(await syncState.getDeviceId()).toBeTruthy();
  });

  it('restoring an old backup moves its ids to the stable ones', async () => {
    const a = await newPhone();
    const store = await storeService.createStore({ name: 'SM', ...storeOpts });
    await run.startRun(store.id, 100_000);
    const file = JSON.parse(await buildBackupJson());
    // As exported before migration 0004, or from another phone.
    file.data.categories = file.data.categories.map((c: { slug: string }) => ({
      ...c,
      id: `old-${c.slug}`,
    }));
    file.data.runs = file.data.runs.map((r: object) => ({ ...r, deviceId: 'old-phone' }));
    await restoreBackup(JSON.stringify(file));
    expect((await listCategories()).every((c) => c.id === `cat-${c.slug}`)).toBe(true);
    expect(await runsRepo.getActiveRun()).toBeDefined();
    expect((await a.db.select().from(stores).where(eq(stores.id, store.id))).length).toBe(1);
    expect((await a.db.select().from(products)).length).toBe(0);
  });
});

describe('repeat pulls', () => {
  it("don't count rows that already match as changes", async () => {
    const a = await newPhone();
    await storeService.createStore({ name: 'SM', ...storeOpts });
    await signIn(a);
    const b = await newPhone();
    await signIn(b);
    // The next pull re-reads the last minute of rows, which B already has.
    const again = await sync(b);
    expect(again.pulled).toBeGreaterThan(0);
    expect(again.applied).toBe(0);
  });
});
