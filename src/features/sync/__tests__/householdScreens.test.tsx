import '@/shared/i18n';

import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { eq } from 'drizzle-orm';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DashboardScreen from '@/features/dashboard/screens/DashboardScreen';
import RunScreen from '@/features/run/screens/RunScreen';
import * as run from '@/features/run/services/runService';
import * as storeService from '@/features/settings/services/storeService';
import { useSyncStore } from '@/features/sync/state/syncStore';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import { runs } from '@/shared/db/schema';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { mockRouter, resetRouter, setParams } from '@/test/routerMock';
import { createTestDb, type TestDb } from '@/test/testDb';

configure({ asyncUtilTimeout: 5000 });

jest.mock('expo-router', () => jest.requireActual('@/test/routerMock').routerModule);

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderDashboard = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <DashboardScreen />
    </SafeAreaProvider>,
  );

let test: TestDb;

beforeEach(async () => {
  test = createTestDb();
  resetRouter();
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', locale: 'en-PH' });
  useSyncStore.setState({
    members: [
      { userId: 'ana', email: 'ana@example.com', role: 'owner' },
      { userId: 'ben', email: 'ben@example.com', role: 'member' },
    ],
  });
  await seedCategories();
});

afterAll(() => useSyncStore.setState({ members: [] }));

/** A run that arrived by sync from Ana's phone. */
async function anasRun() {
  const store = await storeService.createStore({ name: 'SM', taxRateBps: 1200, taxIncluded: true });
  const id = await run.startRun(store.id, 100_000);
  await test.db
    .update(runs)
    .set({ deviceId: 'anas-phone', startedBy: 'ana' })
    .where(eq(runs.id, id));
  return id;
}

it('offers to join a run someone in the household is shopping', async () => {
  const id = await anasRun();
  await renderDashboard();
  expect(await screen.findByTestId('join-run')).toBeOnTheScreen();
  expect(screen.getByText(/ana started this run/)).toBeOnTheScreen();
  expect(screen.queryByTestId('active-run-banner')).toBeNull();
  await fireEvent.press(screen.getByTestId('join-run'));
  await waitFor(() =>
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/run/[runId]',
      params: { runId: id },
    }),
  );
  expect((await run.getActiveRun())?.id).toBe(id);
});

it('shows the household total under your own savings', async () => {
  await renderDashboard();
  expect(await screen.findByTestId('household-saved')).toHaveTextContent(/Household/);
});

it('marks a joined run as shared and lets you stop shopping it', async () => {
  const id = await anasRun();
  await run.joinRun(id);
  setParams({ runId: id });
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <RunScreen />
    </SafeAreaProvider>,
  );
  expect(await screen.findByTestId('run-together')).toHaveTextContent(/started by ana/);
  await fireEvent.press(screen.getByTestId('leave-run'));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/'));
  expect(await run.getActiveRun()).toBeUndefined();
  expect((await run.getJoinableRuns()).map((r) => r.id)).toEqual([id]);
});

it("doesn't mark a run as shared on the phone that started it", async () => {
  const store = await storeService.createStore({ name: 'SM', taxRateBps: 1200, taxIncluded: true });
  const id = await run.startRun(store.id, 100_000);
  setParams({ runId: id });
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <RunScreen />
    </SafeAreaProvider>,
  );
  expect(await screen.findByTestId('run-screen')).toBeOnTheScreen();
  expect(screen.queryByTestId('run-together')).toBeNull();
});
