import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import '@/shared/i18n';
import { editActualTotal } from '@/features/history/services/historyService';
import * as run from '@/features/run/services/runService';
import * as storeService from '@/features/settings/services/storeService';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { createTestDb } from '@/test/testDb';

import { LEVEL_UP_DATA, levelUpText, notifyLevelUpIfAway } from '../services/levelNotification';

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationChannelAsync: jest.fn(async () => null),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
}));
const notifications = jest.mocked(Notifications);

let clock = 1_765_500_000_000;
let storeId = '';

const item: run.ItemDraft = {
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

/** A ₱5,000 budget and ₱100 spent: ₱1,500 credited (30% cap), enough for level 2. */
async function bigTrip() {
  const id = await run.startRun(storeId, 500_000);
  await run.addItem(id, item);
  await run.finishRun(id, 10_000);
  return id;
}

// React Native's Jest setup mocks AppState; give it a state the tests control.
let appState: 'active' | 'background' = 'background';
Object.defineProperty(AppState, 'currentState', { get: () => appState, configurable: true });
const setAppState = (state: 'active' | 'background') => {
  appState = state;
};

beforeEach(async () => {
  createTestDb();
  jest.clearAllMocks();
  notifications.getPermissionsAsync.mockResolvedValue({ granted: true } as never);
  jest.replaceProperty(Platform, 'OS', 'android');
  setAppState('background');
  clock = 1_765_500_000_000;
  setNow(() => (clock += 60_000));
  useSettingsStore.getState().replace({
    ...DEFAULT_SETTINGS,
    onboarded: true,
    currency: 'PHP',
    levelUpNotification: true,
  });
  await seedCategories();
  storeId = (await storeService.createStore({ name: 'SM', taxRateBps: 1200, taxIncluded: true }))
    .id;
});

afterEach(() => jest.restoreAllMocks());
afterAll(() => setNow(null));

it('names the level and what it unlocks', () => {
  expect(levelUpText(2)).toEqual({
    title: "Level 2! You're a Scout now",
    body: 'You unlocked lists, savings goals and side quests. Open SideCart to see them.',
  });
});

it('notifies when a level is reached while the app is in the background', async () => {
  await bigTrip();
  expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  const request = notifications.scheduleNotificationAsync.mock.calls[0]![0];
  expect(request.content.title).toBe("Level 2! You're a Scout now");
  expect(request.content.data).toEqual({ [LEVEL_UP_DATA]: 2 });
  expect(notifications.setNotificationChannelAsync).toHaveBeenCalled();
});

it('notifies after an edited total crosses a level', async () => {
  setAppState('active');
  const id = await run.startRun(storeId, 500_000);
  await run.addItem(id, item);
  await run.finishRun(id, 490_000); // ₱100 saved: still level 1
  setAppState('background');
  await editActualTotal(id, 10_000);
  expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});

it('stays quiet while the app is on screen (the celebration shows instead)', async () => {
  setAppState('active');
  await bigTrip();
  expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it('stays quiet when the setting is off or notifications are not allowed', async () => {
  useSettingsStore.getState().replace({
    ...useSettingsStore.getState().settings,
    levelUpNotification: false,
  });
  expect(await notifyLevelUpIfAway([3])).toBe(false);
  useSettingsStore.getState().replace({
    ...useSettingsStore.getState().settings,
    levelUpNotification: true,
  });
  notifications.getPermissionsAsync.mockResolvedValueOnce({ granted: false } as never);
  expect(await notifyLevelUpIfAway([3])).toBe(false);
  expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it('sends one notification for the highest of several levels, and never throws', async () => {
  expect(await notifyLevelUpIfAway([2, 3, 4])).toBe(true);
  expect(notifications.scheduleNotificationAsync.mock.calls[0]![0].content.title).toMatch(
    /^Level 4!/,
  );
  notifications.scheduleNotificationAsync.mockRejectedValueOnce(new Error('boom'));
  await expect(notifyLevelUpIfAway([5])).resolves.toBe(false);
});

it('does nothing on platforms without it', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  expect(await notifyLevelUpIfAway([2])).toBe(false);
});
