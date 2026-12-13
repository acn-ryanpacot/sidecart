import '@/shared/i18n';

import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ResultScreen from '@/features/checkout/screens/ResultScreen';
import DashboardScreen from '@/features/dashboard/screens/DashboardScreen';
import * as run from '@/features/run/services/runService';
import * as storeService from '@/features/settings/services/storeService';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { mockRouter, resetRouter, setParams } from '@/test/routerMock';
import { createTestDb } from '@/test/testDb';

import BadgesScreen from '../screens/BadgesScreen';
import FeaturePreviewScreen from '../screens/FeaturePreviewScreen';
import FeaturesScreen from '../screens/FeaturesScreen';
import GoalsScreen from '../screens/GoalsScreen';

configure({ asyncUtilTimeout: 5000 });

jest.mock('expo-router', () => jest.requireActual('@/test/routerMock').routerModule);

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderScreen = (ui: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

let clock = 1_765_500_000_000;
let storeId = '';

const draft: run.ItemDraft = {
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
};

async function trip(budget: number, actual: number) {
  const id = await run.startRun(storeId, budget);
  await run.addItem(id, draft);
  await run.finishRun(id, actual);
  return id;
}

beforeEach(async () => {
  createTestDb();
  resetRouter();
  clock = 1_765_500_000_000;
  setNow(() => (clock += 60_000));
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', locale: 'en-PH' });
  await seedCategories();
  storeId = (await storeService.createStore({ name: 'SM', taxRateBps: 1200, taxIncluded: true }))
    .id;
});

afterAll(() => setNow(null));

describe('level-up celebration', () => {
  it('shows once after crossing a threshold, then never again', async () => {
    // ₱5,000 budget, ₱3,700 spent: ₱1,300 saved (under the 30% cap) crosses ₱1,250.
    await trip(500_000, 370_000);
    const first = await renderScreen(<DashboardScreen />);
    expect(await screen.findByTestId('level-up')).toBeOnTheScreen();
    expect(screen.getByTestId('level-up-title')).toHaveTextContent('Level 2 · Scout');
    expect(screen.getByTestId('unlocked-shoppingLists')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('level-up-continue'));
    await waitFor(() => expect(screen.queryByTestId('level-up')).toBeNull());
    expect(useSettingsStore.getState().settings.celebratedLevel).toBe(2);
    await first.unmount();

    await renderScreen(<DashboardScreen />);
    expect(await screen.findByTestId('level-card')).toBeOnTheScreen();
    expect(screen.queryByTestId('level-up')).toBeNull();
  });

  it('"Try it" records the level and opens the feature', async () => {
    await trip(500_000, 370_000);
    await renderScreen(<DashboardScreen />);
    await fireEvent.press(await screen.findByTestId('try-savingsGoals'));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/goals'));
    expect(useSettingsStore.getState().settings.celebratedLevel).toBe(2);
  });

  it('stays unlocked after an over-budget run drops the total', async () => {
    await trip(500_000, 370_000);
    await trip(100_000, 200_000); // -₱1,000
    await renderScreen(<FeaturesScreen />);
    expect(await screen.findByTestId('feature-shoppingLists')).toHaveTextContent(
      /Plan a trip and see its total/,
    );
  });
});

describe('features hub', () => {
  it('shows locked tools with the amount to go and opens a preview', async () => {
    await trip(100_000, 90_000); // ₱100 saved
    await renderScreen(<FeaturesScreen />);
    const lists = await screen.findByTestId('feature-shoppingLists');
    expect(lists).toHaveTextContent(/₱1,150\.00 to go/);
    await fireEvent.press(lists);
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/feature/[id]',
      params: { id: 'shoppingLists' },
    });
  });

  it('previews a locked feature with its level and progress', async () => {
    await trip(100_000, 90_000);
    setParams({ id: 'receiptScan' });
    await renderScreen(<FeaturePreviewScreen />);
    expect(await screen.findByText('Unlocks at level 5 · Champion')).toBeOnTheScreen();
    expect(screen.getByTestId('feature-to-go')).toHaveTextContent('₱14,900.00 to go');
  });

  it('keeps gated screens closed below their level', async () => {
    await renderScreen(<GoalsScreen />);
    expect(await screen.findByTestId('feature-locked')).toBeOnTheScreen();
  });
});

describe('badges and result', () => {
  it('counts earned badges and shows progress on the rest', async () => {
    await trip(100_000, 90_000);
    await renderScreen(<BadgesScreen />);
    // First Run and Under Budget.
    expect(await screen.findByTestId('badges-count')).toHaveTextContent('2 of 9');
    expect(screen.getByTestId('badge-fiveInARow')).toHaveTextContent(/1 of 5/);
  });

  it('shows the streak and new badges on the result screen', async () => {
    const id = await trip(100_000, 90_000);
    setParams({ runId: id });
    await renderScreen(<ResultScreen />);
    expect(await screen.findByTestId('result-streak')).toHaveTextContent(
      '1 run in a row under budget',
    );
    expect(screen.getByTestId('result-badge-firstRun')).toHaveTextContent(/First Run/);
    expect(screen.queryByTestId('level-up')).toBeNull();
  });

  it('shows a reached goal on the result screen', async () => {
    await engagementRepo.insertLevelEvent(2, clock);
    useSettingsStore
      .getState()
      .replace({ ...useSettingsStore.getState().settings, celebratedLevel: 2 });
    await engagementRepo.createGoal('Baon', 5_000);
    const id = await trip(100_000, 90_000);
    setParams({ runId: id });
    await renderScreen(<ResultScreen />);
    expect(await screen.findByTestId('result-goal')).toHaveTextContent(/Goal reached: Baon/);
  });
});
