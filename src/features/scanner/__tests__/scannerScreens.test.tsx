import '@/shared/i18n';

import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import * as run from '@/features/run/services/runService';
import ItemEditorScreen from '@/features/run/screens/ItemEditorScreen';
import * as storeService from '@/features/settings/services/storeService';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as productsRepo from '@/shared/db/repositories/productsRepo';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { mockRouter, resetRouter, setParams } from '@/test/routerMock';
import { createTestDb } from '@/test/testDb';

import ScannerScreen from '../screens/ScannerScreen';
import { lookupProduct } from '../services/productLookup';

configure({ asyncUtilTimeout: 5000 });

jest.mock('expo-router', () => jest.requireActual('@/test/routerMock').routerModule);

// The camera is native; the test drives its barcode callback directly.
const mockCamera: { onScan?: (r: { data: string; type: string }) => void } = {};
const mockPermission = { current: { granted: true, canAskAgain: true } };
jest.mock('expo-camera', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react') as typeof import('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native') as typeof import('react-native');
  return {
    CameraView: (props: { onBarcodeScanned?: (r: { data: string; type: string }) => void }) => {
      mockCamera.onScan = props.onBarcodeScanned;
      return React.createElement(View, { testID: 'scanner-camera' });
    },
    useCameraPermissions: () => [mockPermission.current, jest.fn()],
  };
});

jest.mock('../services/productLookup', () => ({
  LOOKUP_TIMEOUT_MS: 3000,
  lookupProduct: jest.fn(async () => null),
}));
const mockLookup = lookupProduct as jest.MockedFunction<typeof lookupProduct>;

const CODE = '4800017001030';
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderScreen = (ui: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

const draft = (over: Partial<run.ItemDraft> = {}): run.ItemDraft => ({
  name: 'Bear Brand Swak',
  unitPriceMinor: 1250,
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

async function startAt(name: string) {
  const store = await storeService.createStore({ name, taxRateBps: 1200, taxIncluded: true });
  const runId = await run.startRun(store.id, 50_000);
  return { store, runId };
}

/** The camera reports a barcode. */
async function scan(data: string, type = 'ean13') {
  await waitFor(() => expect(mockCamera.onScan).toBeDefined());
  mockCamera.onScan?.({ data, type });
}

beforeEach(async () => {
  createTestDb();
  resetRouter();
  mockCamera.onScan = undefined;
  mockPermission.current = { granted: true, canAskAgain: true };
  mockLookup.mockReset();
  mockLookup.mockResolvedValue(null);
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', locale: 'en-PH' });
  await seedCategories();
});

describe('ScannerScreen', () => {
  it('sends a new product to the add-item screen to be named (offline)', async () => {
    const { runId } = await startAt('SM');
    setParams({ runId });
    await renderScreen(<ScannerScreen />);
    expect(await screen.findByTestId('scanner-remaining')).toHaveTextContent('₱500.00 left');
    await scan(CODE);
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/run/[runId]/item',
        params: { runId, barcode: CODE, found: 'none' },
      }),
    );
  });

  it('passes an online match on as a saved product', async () => {
    mockLookup.mockResolvedValue({
      name: 'Bear Brand Powdered milk',
      brand: 'Bear Brand',
      categorySlug: 'dairy',
      family: 'food',
    });
    const { runId } = await startAt('SM');
    setParams({ runId });
    await renderScreen(<ScannerScreen />);
    await scan(CODE);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalled());
    const product = await productsRepo.findByBarcode(CODE);
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/run/[runId]/item',
      params: { runId, barcode: CODE, found: 'online', productId: product?.id },
    });
  });

  it('offers one more for a product already in the cart', async () => {
    const { runId } = await startAt('SM');
    await run.addItem(runId, draft({ barcode: CODE }));
    setParams({ runId });
    await renderScreen(<ScannerScreen />);
    await scan(CODE);
    expect(await screen.findByTestId('scanner-duplicate')).toHaveTextContent(/Bear Brand Swak × 1/);
    await fireEvent.press(screen.getByTestId('scanner-one-more'));
    expect(await screen.findByTestId('scanner-notice')).toHaveTextContent('Bear Brand Swak × 2');
    const view = await run.getRunView(runId);
    expect(view.items).toHaveLength(1);
    expect(view.items[0]?.quantity).toBe(2);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('says so when the code is not a product barcode', async () => {
    const { runId } = await startAt('SM');
    setParams({ runId });
    await renderScreen(<ScannerScreen />);
    await scan('4800017001031');
    expect(await screen.findByTestId('scanner-invalid')).toBeOnTheScreen();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('lets the user type the barcode instead', async () => {
    const { runId } = await startAt('SM');
    setParams({ runId });
    await renderScreen(<ScannerScreen />);
    await fireEvent.press(await screen.findByTestId('scanner-type'));
    await fireEvent.changeText(screen.getByTestId('scanner-code-input'), '4800017001030');
    await fireEvent.press(screen.getByTestId('scanner-lookup'));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/run/[runId]/item',
        params: { runId, barcode: CODE, found: 'none' },
      }),
    );
  });

  it('explains a blocked camera and links to settings, keeping the fallbacks', async () => {
    mockPermission.current = { granted: false, canAskAgain: false };
    const { runId } = await startAt('SM');
    setParams({ runId });
    await renderScreen(<ScannerScreen />);
    expect(await screen.findByTestId('scanner-settings')).toBeOnTheScreen();
    expect(screen.queryByTestId('scanner-camera')).toBeNull();
    expect(screen.getByTestId('scanner-type')).toBeOnTheScreen();
    expect(screen.getByTestId('scanner-manual')).toBeOnTheScreen();
  });
});

describe('ItemEditorScreen after a scan', () => {
  it('adds a known product at a known store with one tap', async () => {
    const { runId } = await startAt('SM');
    await run.addItem(runId, draft({ barcode: CODE }));
    const first = (await run.getRunView(runId)).items[0];
    if (!first) throw new Error('missing line');
    await run.removeItem(first.id);
    const product = await productsRepo.findByBarcode(CODE);
    setParams({ runId, barcode: CODE, productId: product?.id ?? '', found: 'saved' });

    await renderScreen(<ItemEditorScreen />);
    expect((await screen.findByTestId('item-price')).props.value).toBe('12.50');
    expect(screen.getByTestId('item-name').props.value).toBe('Bear Brand Swak');
    expect(screen.getByText(/Last paid here on/)).toBeOnTheScreen();
    expect(screen.queryByTestId('item-add-next')).toBeNull();

    // Tap 1 was the scan; this is tap 2.
    await fireEvent.press(screen.getByTestId('item-add'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const view = await run.getRunView(runId);
    expect(view.items).toHaveLength(1);
    expect(view.items[0]).toMatchObject({ addedVia: 'scan', unitPriceMinor: 1250 });
  });

  it('does not pre-fill a price from another store', async () => {
    const a = await startAt('Store A');
    await run.addItem(a.runId, draft({ barcode: CODE }));
    await run.abandonRun(a.runId);
    const b = await startAt('Store B');
    const product = await productsRepo.findByBarcode(CODE);
    setParams({ runId: b.runId, barcode: CODE, productId: product?.id ?? '', found: 'saved' });

    await renderScreen(<ItemEditorScreen />);
    expect((await screen.findByTestId('item-name')).props.value).toBe('Bear Brand Swak');
    expect(screen.getByTestId('item-price').props.value).toBe('');
    expect(screen.queryByText(/Last paid here on/)).toBeNull();
  });

  it('asks for a name for a new product, then remembers it with its barcode', async () => {
    const { store, runId } = await startAt('SM');
    setParams({ runId, barcode: CODE, found: 'none' });
    await renderScreen(<ItemEditorScreen />);
    await fireEvent.changeText(await screen.findByTestId('item-price'), '45.50');
    await fireEvent.press(screen.getByTestId('item-add'));
    expect(
      await screen.findByText('Enter a name so SideCart remembers this product.'),
    ).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('item-name'), 'Lucky Me Pancit Canton');
    await fireEvent.press(screen.getByTestId('item-add'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const product = await productsRepo.findByBarcode(CODE);
    expect(product).toMatchObject({ displayName: 'Lucky Me Pancit Canton', source: 'user' });
    const price = await productsRepo.latestPrice(product?.id ?? '', store.id);
    expect(price?.unitPriceMinor).toBe(4550);
  });
});
