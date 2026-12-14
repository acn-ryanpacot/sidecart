import '@/shared/i18n';

import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import * as auth from '@/features/sync/services/authService';
import {
  completeSignIn,
  forgetAccount,
  loadSyncState,
  setSyncRemoteFactory,
  syncNow,
} from '@/features/sync/services/syncService';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import * as engagementRepo from '@/shared/db/repositories/engagementRepo';
import { AppError } from '@/shared/lib/errors';
import { setNow } from '@/shared/lib/clock';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/shared/state/settingsStore';
import { FakeSyncServer } from '@/test/fakeSyncServer';
import { resetRouter } from '@/test/routerMock';
import { createTestDb } from '@/test/testDb';

import AccountScreen from '../screens/AccountScreen';

configure({ asyncUtilTimeout: 5000 });

jest.mock('expo-router', () => jest.requireActual('@/test/routerMock').routerModule);
// Supabase itself isn't reachable in tests: sign-in goes to the fake server instead.
jest.mock('@/features/sync/services/authService', () => ({
  supabaseConfigured: jest.fn(() => true),
  googleSignInAvailable: jest.fn(() => false),
  sendEmailCode: jest.fn(async () => undefined),
  verifyEmailCode: jest.fn(),
  signInWithGoogle: jest.fn(),
  signOut: jest.fn(),
  deleteAccount: jest.fn(),
}));
const mocked = jest.mocked(auth);

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderScreen = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AccountScreen />
    </SafeAreaProvider>,
  );

let clock = Date.UTC(2026, 11, 14, 4, 0);
let server: FakeSyncServer;

const reachLevel = async (level: number) => {
  for (let l = 2; l <= level; l += 1) await engagementRepo.insertLevelEvent(l, clock);
  useSettingsStore.getState().replace({
    ...useSettingsStore.getState().settings,
    celebratedLevel: level,
  });
};

beforeEach(async () => {
  createTestDb();
  resetRouter();
  server = new FakeSyncServer();
  setSyncRemoteFactory(() => server.client('user-1'));
  clock = Date.UTC(2026, 11, 14, 4, 0);
  setNow(() => (clock += 60_000));
  useSettingsStore
    .getState()
    .replace({ ...DEFAULT_SETTINGS, onboarded: true, currency: 'PHP', weightUnit: 'kg' });
  await seedCategories();
  await loadSyncState();
  jest.clearAllMocks();
  mocked.supabaseConfigured.mockReturnValue(true);
  mocked.verifyEmailCode.mockImplementation(async (email: string) => {
    await completeSignIn({ id: 'user-1', email }, server.client('user-1'));
  });
  mocked.signOut.mockImplementation(forgetAccount);
  mocked.deleteAccount.mockImplementation(forgetAccount);
});

afterAll(() => {
  setNow(null);
  setSyncRemoteFactory(() => null);
});

it('is locked below level 6', async () => {
  await reachLevel(5);
  await renderScreen();
  expect(await screen.findByTestId('account-locked')).toBeTruthy();
  expect(screen.queryByTestId('account-email-input')).toBeNull();
});

it('lets someone with an invite code sign in below level 6', async () => {
  await reachLevel(1);
  await renderScreen();
  await fireEvent.changeText(await screen.findByTestId('account-invite-code'), 'abcd2345');
  await fireEvent.press(screen.getByTestId('account-invite-continue'));
  expect(await screen.findByTestId('account-joining')).toHaveTextContent(/ABCD2345/);
  expect(screen.getByTestId('account-email-input')).toBeTruthy();
});

describe('household', () => {
  const signedIn = async () => {
    await completeSignIn({ id: 'user-1', email: 'me@example.com' }, server.client('user-1'));
    await syncNow();
  };

  it('lets the owner make an invite code', async () => {
    await reachLevel(6);
    await signedIn();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId('household-invite-button'));
    expect(await screen.findByTestId('household-invite-code')).toHaveTextContent(/^[A-Z0-9]{8}$/);
  });

  it('joins with a code, then can leave', async () => {
    await server.client('owner').householdInfo();
    const code = await server.client('owner').createInvite();
    await signedIn();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId('household-join-open'));
    await fireEvent.changeText(screen.getByTestId('household-join-code'), code);
    expect(screen.getByTestId('household-join-preview')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('household-join'));
    expect(await screen.findByTestId('household-member-owner')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('household-leave'));
    await fireEvent.press(await screen.findByTestId('household-leave-confirm'));
    await waitFor(() => expect(screen.queryByTestId('household-member-owner')).toBeNull());
    expect(server.members.get('user-1')?.role).toBe('owner');
  });

  it('asks before the owner removes someone', async () => {
    await reachLevel(6);
    await signedIn();
    const code = await server.client('user-1').createInvite();
    await server.client('partner').acceptInvite(code);
    await syncNow();
    await renderScreen();
    await fireEvent.press(await screen.findByTestId('household-remove-partner'));
    expect(server.members.get('partner')?.role).toBe('member');
    await fireEvent.press(await screen.findByTestId('household-remove-confirm'));
    await waitFor(() => expect(screen.queryByTestId('household-member-partner')).toBeNull());
  });
});

it('says so when this build has no sign-in set up', async () => {
  await reachLevel(6);
  mocked.supabaseConfigured.mockReturnValue(false);
  await renderScreen();
  expect(await screen.findByTestId('account-not-configured')).toBeTruthy();
  expect(screen.queryByTestId('account-email-input')).toBeNull();
});

it('signs in with an emailed code and shows the sync status', async () => {
  await reachLevel(6);
  await renderScreen();
  await fireEvent.changeText(await screen.findByTestId('account-email-input'), 'me@example.com');
  await fireEvent.press(screen.getByTestId('account-send-code'));
  await waitFor(() => expect(mocked.sendEmailCode).toHaveBeenCalledWith('me@example.com'));
  await fireEvent.changeText(await screen.findByTestId('account-code-input'), '123456');
  await fireEvent.press(screen.getByTestId('account-verify'));
  expect(await screen.findByTestId('account-email')).toHaveTextContent('me@example.com');
  expect(screen.getByTestId('account-status')).toHaveTextContent(/Last synced/);
});

it('shows sign-in errors next to the field', async () => {
  await reachLevel(6);
  mocked.sendEmailCode.mockRejectedValueOnce(new AppError('emailInvalid'));
  await renderScreen();
  await fireEvent.changeText(await screen.findByTestId('account-email-input'), 'nope');
  await fireEvent.press(screen.getByTestId('account-send-code'));
  expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
  expect(screen.queryByTestId('account-code-input')).toBeNull();
});

it('offers Google only in the installed app', async () => {
  await reachLevel(6);
  await renderScreen();
  expect(await screen.findByTestId('account-google-unavailable')).toBeTruthy();
  expect(screen.queryByTestId('account-google')).toBeNull();
});

it('asks before deleting the account, then shows signed out', async () => {
  await reachLevel(6);
  await completeSignIn({ id: 'user-1', email: 'me@example.com' }, server.client('user-1'));
  await renderScreen();
  await fireEvent.press(await screen.findByTestId('account-delete'));
  expect(mocked.deleteAccount).not.toHaveBeenCalled();
  await fireEvent.press(await screen.findByTestId('account-delete-confirm'));
  await waitFor(() => expect(mocked.deleteAccount).toHaveBeenCalled());
  expect(await screen.findByTestId('account-email-input')).toBeTruthy();
});

it('stays reachable when signed in, whatever the level', async () => {
  await completeSignIn({ id: 'user-1', email: 'me@example.com' }, server.client('user-1'));
  await renderScreen();
  expect(await screen.findByTestId('account-sign-out')).toBeTruthy();
});
