import '@/shared/i18n';

import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CheckoutScreen from '@/features/checkout/screens/CheckoutScreen';
import DashboardScreen from '@/features/dashboard/screens/DashboardScreen';
import LevelsScreen from '@/features/levels/screens/LevelsScreen';
import { levelThresholdsMinor } from '@/features/levels/thresholds';
import * as run from '@/features/run/services/runService';
import RunScreen from '@/features/run/screens/RunScreen';
import * as storeService from '@/features/settings/services/storeService';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { mockRouter, resetRouter, setParams } from '@/test/routerMock';
import { createTestDb } from '@/test/testDb';

// Coverage instrumentation on a cold cache can make the first renders slow.
configure({ asyncUtilTimeout: 5000 });

jest.mock('expo-router', () => jest.requireActual('@/test/routerMock').routerModule);

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderScreen = (ui: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

const draft = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
  name: 'Eggs',
  unitPriceMinor: 2500,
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

beforeEach(async () => {
  createTestDb();
  resetRouter();
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', locale: 'en-PH' });
  await seedCategories();
});

describe('DashboardScreen', () => {
  it('redirects to onboarding on first launch', async () => {
    useSettingsStore.getState().replace({ ...DEFAULT_SETTINGS, onboarded: false });
    await renderScreen(<DashboardScreen />);
    expect(screen.getByTestId('redirect')).toHaveTextContent('/onboarding');
  });

  it('shows the welcome state before any run', async () => {
    await renderScreen(<DashboardScreen />);
    expect(await screen.findByText('Ready for your first side quest?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Start your first run'));
    expect(mockRouter.push).toHaveBeenCalledWith('/run/new');
  });

  it('shows total saved and recent runs after a completed run', async () => {
    const store = await storeService.createStore({
      name: 'SM',
      taxRateBps: 1200,
      taxIncluded: true,
    });
    const id = await run.startRun(store.id, 100000);
    await run.addItem(id, draft({ unitPriceMinor: 90000 }));
    await run.finishRun(id, null);
    await renderScreen(<DashboardScreen />);
    await waitFor(() => expect(screen.getByTestId('total-saved')).toHaveTextContent('₱100.00'));
    expect(screen.getByText('SM')).toBeOnTheScreen();
    expect(screen.getByText(/Saved ₱100\.00/)).toBeOnTheScreen();
  });

  it('shows negative lifetime savings and a resume banner for an active run', async () => {
    const store = await storeService.createStore({
      name: 'SM',
      taxRateBps: 1200,
      taxIncluded: true,
    });
    const done = await run.startRun(store.id, 1000);
    await run.addItem(done, draft({ unitPriceMinor: 1500 }));
    await run.finishRun(done, null);
    const active = await run.startRun(store.id, 5000);
    await renderScreen(<DashboardScreen />);
    await waitFor(() => expect(screen.getByTestId('total-saved')).toHaveTextContent('-₱5.00'));
    await fireEvent.press(screen.getByTestId('active-run-banner'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/run/[runId]',
      params: { runId: active },
    });
  });
});

describe('Levels', () => {
  const finishWithSavings = async (budgetMinor: number, spentMinor: number) => {
    const store = await storeService.createStore({
      name: 'SM',
      taxRateBps: 1200,
      taxIncluded: true,
    });
    const id = await run.startRun(store.id, budgetMinor);
    await run.addItem(id, draft({ unitPriceMinor: spentMinor }));
    await run.finishRun(id, null);
    return store;
  };

  it('uses the PHP table, and scales other currencies', () => {
    expect(levelThresholdsMinor('PHP', 1)).toEqual([
      0, 125_000, 375_000, 750_000, 1_500_000, 2_500_000,
    ]);
    expect(levelThresholdsMinor('USD', 1)).toEqual([0, 2500, 7500, 15_000, 30_000, 50_000]);
    expect(levelThresholdsMinor('JPY', 150)).toEqual([0, 3750, 11_250, 22_500, 45_000, 75_000]);
  });

  it('hides the level on first launch', async () => {
    await renderScreen(<DashboardScreen />);
    await screen.findByText('Ready for your first side quest?');
    expect(screen.queryByTestId('level-card')).toBeNull();
  });

  it('shows Level 1 after the first run and opens the Levels screen', async () => {
    // ₱1,000 budget, ₱900 spent: ₱100 saved, under the 30% cap.
    await finishWithSavings(100_000, 90_000);
    await renderScreen(<DashboardScreen />);
    const card = await screen.findByTestId('level-card');
    expect(card).toHaveTextContent(/Level 1 · Wanderer/);
    expect(screen.getByText('Next: Scout')).toBeOnTheScreen();
    expect(screen.getByTestId('level-detail')).toHaveTextContent(
      'Save ₱1,150.00 more to unlock lists, savings goals and side quests',
    );
    await fireEvent.press(card);
    expect(mockRouter.push).toHaveBeenCalledWith('/levels');
  });

  it('shrinks to one line while a run is in progress', async () => {
    const store = await finishWithSavings(100_000, 90_000);
    await run.startRun(store.id, 50_000);
    await renderScreen(<DashboardScreen />);
    const card = await screen.findByTestId('level-card');
    expect(card).toHaveTextContent(/Lv 1 Wanderer · ₱1,150\.00 to Scout/);
    expect(screen.queryByText('Next: Scout')).toBeNull();
  });

  it('marks the current level on the Levels screen', async () => {
    // ₱10,000 budget, ₱8,500 spent: ₱1,500 saved (cap ₱3,000) → Level 2.
    await finishWithSavings(1_000_000, 850_000);
    await renderScreen(<LevelsScreen />);
    expect(await screen.findByTestId('best-total')).toHaveTextContent('₱1,500.00');
    expect(screen.getByText('Scout · you are here')).toBeOnTheScreen();
    expect(screen.getByTestId('level-row-1')).toHaveTextContent(/Reached/);
    expect(screen.getByTestId('level-row-3')).toHaveTextContent(/₱3,750\.00/);
  });

  it('says everything is unlocked at the top level', async () => {
    useSettingsStore
      .getState()
      .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'USD', locale: 'en-US' });
    // $1,000 budget, $500 spent: $500 saved but capped at $300 → Level 5.
    // Two such runs → $600 peak → Level 6.
    await finishWithSavings(100_000, 50_000);
    await finishWithSavings(100_000, 50_000);
    await renderScreen(<DashboardScreen />);
    const card = await screen.findByTestId('level-card');
    expect(card).toHaveTextContent(/Level 6 · Guildmaster/);
    expect(screen.getByTestId('level-detail')).toHaveTextContent('Everything unlocked');
  });
});

describe('RunScreen', () => {
  it('shows remaining budget, totals and items', async () => {
    const store = await storeService.createStore({
      name: 'SM',
      taxRateBps: 1200,
      taxIncluded: true,
    });
    const id = await run.startRun(store.id, 50000);
    await run.addItem(id, draft({ name: 'Rice', unitPriceMinor: 11200 }));
    setParams({ runId: id });
    await renderScreen(<RunScreen />);
    await waitFor(() =>
      expect(screen.getByTestId('remaining-budget')).toHaveTextContent('₱388.00'),
    );
    expect(screen.getByTestId('totals-line')).toHaveTextContent(/incl\. VAT ₱12\.00/);
    expect(screen.getByText('Rice')).toBeOnTheScreen();
    expect(screen.getByTestId('budget-level')).toHaveTextContent(/On track/);
  });

  it('shows over budget with text, not colour alone', async () => {
    const store = await storeService.createStore({ name: 'SM', taxRateBps: 0, taxIncluded: true });
    const id = await run.startRun(store.id, 1000);
    await run.addItem(id, draft({ unitPriceMinor: 1500 }));
    setParams({ runId: id });
    await renderScreen(<RunScreen />);
    await waitFor(() => expect(screen.getByTestId('remaining-budget')).toHaveTextContent('-₱5.00'));
    expect(screen.getAllByText(/Over budget/).length).toBeGreaterThan(0);
  });

  it('opens the add-item sheet', async () => {
    const store = await storeService.createStore({ name: 'SM', taxRateBps: 0, taxIncluded: true });
    const id = await run.startRun(store.id, 1000);
    setParams({ runId: id });
    await renderScreen(<RunScreen />);
    await fireEvent.press(await screen.findByTestId('add-item'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/run/[runId]/item',
      params: { runId: id },
    });
  });
});

describe('CheckoutScreen', () => {
  async function setupRun() {
    const store = await storeService.createStore({
      name: 'SM',
      taxRateBps: 1200,
      taxIncluded: true,
    });
    const id = await run.startRun(store.id, 50000);
    await run.addItem(id, draft({ unitPriceMinor: 12345 }));
    setParams({ runId: id });
    return id;
  }

  it('pre-fills the estimate and records the typed receipt total', async () => {
    const id = await setupRun();
    await renderScreen(<CheckoutScreen />);
    const field = await screen.findByTestId('checkout-receipt');
    expect(field.props.value).toBe('123.45');
    await fireEvent.changeText(field, '120.00');
    await fireEvent.press(screen.getByTestId('checkout-confirm'));
    await waitFor(() =>
      expect(mockRouter.dismissTo).toHaveBeenCalledWith({
        pathname: '/run/[runId]/result',
        params: { runId: id },
      }),
    );
    const view = await run.getRunView(id);
    expect(view.run.status).toBe('completed');
    expect(view.run.actualTotalMinor).toBe(12000);
    expect(view.run.savingsMinor).toBe(38000);
  });

  it('skip uses the estimate', async () => {
    const id = await setupRun();
    await renderScreen(<CheckoutScreen />);
    await fireEvent.press(await screen.findByTestId('checkout-skip'));
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalled());
    expect((await run.getRunView(id)).run.actualTotalMinor).toBe(12345);
  });

  it('shows a validation error for a bad amount', async () => {
    await setupRun();
    await renderScreen(<CheckoutScreen />);
    await fireEvent.changeText(await screen.findByTestId('checkout-receipt'), '1.234');
    await fireEvent.press(screen.getByTestId('checkout-confirm'));
    expect(await screen.findByText('Too many decimal places.')).toBeOnTheScreen();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });
});
