import '@/shared/i18n';

import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AppearanceScreen from '@/features/appearance/screens/AppearanceScreen';
import CheckoutScreen from '@/features/checkout/screens/CheckoutScreen';
import DashboardScreen from '@/features/dashboard/screens/DashboardScreen';
import ItemEditorScreen from '@/features/run/screens/ItemEditorScreen';
import RunScreen from '@/features/run/screens/RunScreen';
import * as run from '@/features/run/services/runService';
import * as storeService from '@/features/settings/services/storeService';
import MonthlyBudgetScreen from '@/features/spending/screens/MonthlyBudgetScreen';
import SpendingScreen from '@/features/spending/screens/SpendingScreen';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { resetRouter, setParams } from '@/test/routerMock';
import { createTestDb } from '@/test/testDb';

import PricesScreen from '../screens/PricesScreen';
import ProductPricesScreen from '../screens/ProductPricesScreen';

configure({ asyncUtilTimeout: 5000 });

jest.mock('expo-router', () => jest.requireActual('@/test/routerMock').routerModule);

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderScreen = (ui: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

let clock = Date.UTC(2026, 11, 14, 4, 0);
let sm = '';
let puregold = '';

const item = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
  name: 'Coffee',
  unitPriceMinor: 21_900,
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

const reachLevel = async (level: number) => {
  for (let l = 2; l <= level; l += 1) await engagementRepo.insertLevelEvent(l, clock);
  // Celebrations were shown already; they'd cover the screens under test.
  useSettingsStore.getState().replace({
    ...useSettingsStore.getState().settings,
    celebratedLevel: level,
  });
};

async function trip(storeId: string, items: run.ItemDraft[]) {
  const id = await run.startRun(storeId, 500_000);
  for (const i of items) await run.addItem(id, i);
  await run.finishRun(id, null);
  return id;
}

beforeEach(async () => {
  createTestDb();
  resetRouter();
  clock = Date.UTC(2026, 11, 14, 4, 0);
  setNow(() => (clock += 60_000));
  useSettingsStore.getState().replace({
    ...DEFAULT_SETTINGS,
    onboarded: true,
    currency: 'PHP',
    locale: 'en-PH',
    weightUnit: 'kg',
  });
  await seedCategories();
  const opts = { taxRateBps: 1200, taxIncluded: true };
  sm = (await storeService.createStore({ name: 'SM', ...opts })).id;
  puregold = (await storeService.createStore({ name: 'Puregold', ...opts })).id;
});

afterAll(() => setNow(null));

describe('price history screens', () => {
  it('lists priced products and shows a product by store', async () => {
    await reachLevel(3);
    await trip(puregold, [item({ unitPriceMinor: 20_450, packSize: '30 pcs' })]);
    await trip(sm, [item()]);
    await renderScreen(<PricesScreen />);
    expect(await screen.findByTestId('priced-Coffee')).toBeOnTheScreen();

    const [p] = await productsRepo.searchProducts('coffee');
    setParams({ productId: p?.id ?? '' });
    await renderScreen(<ProductPricesScreen />);
    expect(await screen.findByTestId('store-prices-Puregold')).toBeOnTheScreen();
    expect(screen.getByTestId('best-deal')).toHaveTextContent(
      'Best deal lately: Puregold, ₱14.50 less',
    );
    expect(screen.getByTestId('product-unit-price')).toHaveTextContent('₱7.30 / pc');
  });

  it('shows the lock screen below level 3', async () => {
    await renderScreen(<PricesScreen />);
    expect(await screen.findByTestId('feature-locked')).toBeOnTheScreen();
  });
});

describe('run screen extras', () => {
  it('shows the cheaper-elsewhere hint on the cart row', async () => {
    await reachLevel(3);
    await trip(puregold, [item({ unitPriceMinor: 20_450 })]);
    const id = await run.startRun(sm, 500_000);
    await run.addItem(id, item());
    setParams({ runId: id });
    await renderScreen(<RunScreen />);
    expect(await screen.findByTestId('cheaper-hint-Coffee')).toHaveTextContent(
      /₱204\.50 at Puregold on/,
    );
  });

  it('takes a pack size in the item editor and shows the unit price', async () => {
    await reachLevel(3);
    const id = await run.startRun(sm, 500_000);
    setParams({ runId: id });
    await renderScreen(<ItemEditorScreen />);
    await fireEvent.changeText(await screen.findByTestId('item-name'), 'Fish sauce');
    await fireEvent.changeText(screen.getByTestId('item-price'), '64');
    await fireEvent.changeText(screen.getByTestId('item-pack-size'), '750 ml');
    expect(screen.getByTestId('item-unit-price')).toHaveTextContent('₱8.53 / 100 ml');
    await fireEvent.press(screen.getByTestId('item-add'));
    await waitFor(async () =>
      expect((await productsRepo.searchProducts('fish'))[0]).toMatchObject({
        sizeMilli: 750_000,
        sizeUnit: 'ml',
      }),
    );
  });

  it('hides the pack size field below level 3', async () => {
    const id = await run.startRun(sm, 500_000);
    setParams({ runId: id });
    await renderScreen(<ItemEditorScreen />);
    expect(await screen.findByTestId('item-name')).toBeOnTheScreen();
    expect(screen.queryByTestId('item-pack-size')).toBeNull();
  });
});

describe('spending and monthly budget screens', () => {
  it('shows category rows for this month', async () => {
    await reachLevel(4);
    await trip(sm, [item({ unitPriceMinor: 30_000 })]);
    await renderScreen(<SpendingScreen />);
    expect(await screen.findByTestId('spending-total')).toHaveTextContent('₱300.00');
    expect(screen.getByTestId('spending-row-other')).toHaveTextContent(/Other.*₱300\.00.*100%/);
  });

  it('sets a monthly budget and shows it on the dashboard', async () => {
    await reachLevel(4);
    await trip(sm, [item({ unitPriceMinor: 200_000 })]);
    await renderScreen(<MonthlyBudgetScreen />);
    await fireEvent.changeText(await screen.findByTestId('monthly-input'), '8000');
    await fireEvent.press(screen.getByTestId('monthly-save'));
    expect(await screen.findByTestId('monthly-left')).toHaveTextContent('₱6,000.00 left');
    expect(screen.getByTestId('monthly-per-week')).toBeOnTheScreen();

    await renderScreen(<DashboardScreen />);
    expect(await screen.findByTestId('monthly-card')).toHaveTextContent(
      /₱2,000\.00 spent of ₱8,000\.00/,
    );
  });
});

describe('level 5 screens', () => {
  it('locks themes until level 5, then applies one', async () => {
    await renderScreen(<AppearanceScreen />);
    expect(await screen.findByTestId('theme-ube')).toBeDisabled();
    await reachLevel(5);
    await renderScreen(<AppearanceScreen />);
    await waitFor(() => expect(screen.getByTestId('theme-ube')).toBeEnabled());
    await fireEvent.press(screen.getByTestId('theme-ube'));
    await waitFor(() => expect(useSettingsStore.getState().settings.colorTheme).toBe('ube'));
  });

  it('offers receipt scan at checkout, explaining it needs the installed app here', async () => {
    const id = await run.startRun(sm, 500_000);
    await run.addItem(id, item());
    setParams({ runId: id });
    await renderScreen(<CheckoutScreen />);
    expect(await screen.findByTestId('checkout-receipt')).toBeOnTheScreen();
    expect(screen.queryByTestId('receipt-scan')).toBeNull();

    await reachLevel(5);
    await renderScreen(<CheckoutScreen />);
    expect(await screen.findByTestId('receipt-scan')).toHaveTextContent(/needs the installed app/);
  });
});
