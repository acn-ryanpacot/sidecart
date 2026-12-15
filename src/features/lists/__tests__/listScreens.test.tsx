import '@/shared/i18n';

import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import * as storeService from '@/features/settings/services/storeService';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { resetRouter, setParams } from '@/test/routerMock';
import { createTestDb } from '@/test/testDb';

import ListDetailScreen from '../screens/ListDetailScreen';
import * as lists from '../services/listsService';

configure({ asyncUtilTimeout: 5000 });

jest.mock('expo-router', () => jest.requireActual('@/test/routerMock').routerModule);

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

beforeEach(async () => {
  createTestDb();
  resetRouter();
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', locale: 'en-PH' });
  await seedCategories();
  await engagementRepo.insertLevelEvent(2, Date.now());
});

it('reorders items with move buttons in reorder mode', async () => {
  const store = await storeService.createStore({ name: 'SM', taxRateBps: 1200, taxIncluded: true });
  const id = await lists.createList('Weekly', store.id);
  for (const n of ['Eggs', 'Milk']) await lists.addListItem(id, n);
  setParams({ listId: id });
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ListDetailScreen />
    </SafeAreaProvider>,
  );
  expect(await screen.findByTestId('list-item-0')).toHaveTextContent(/Eggs/);
  expect(screen.queryByTestId('list-up-1')).toBeNull();

  await fireEvent.press(screen.getByTestId('list-reorder'));
  expect(screen.getByLabelText('Move Eggs up')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Move Milk up'));
  await waitFor(() => expect(screen.getByTestId('list-item-0')).toHaveTextContent(/Milk/));

  await fireEvent.press(screen.getByTestId('list-reorder'));
  expect(screen.queryByTestId('list-up-1')).toBeNull();
  expect(screen.getByLabelText('Remove Milk')).toBeOnTheScreen();
});
