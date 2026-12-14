import type { User } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { Platform, TurboModuleRegistry } from 'react-native';

import { requireFeature } from '@/features/levels/services/engagementService';
import { AppError } from '@/shared/lib/errors';

import { getSupabase, supabaseConfigured } from './supabaseClient';
import { supabaseRemote } from './supabaseRemote';
import {
  acceptInvite,
  completeSignIn,
  forgetAccount,
  getAccount,
  getPendingInvite,
  setSyncRemoteFactory,
} from './syncService';

/**
 * Sign-in with an emailed code (or the link in the same email) or Google. Signing in
 * unlocks at level 6 (DECISIONS: Phase 4b); signing out and deleting the account don't
 * need a level.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

/** Points sync at Supabase. Called once at start-up. */
export function installSupabaseSync(): void {
  setSyncRemoteFactory(() => {
    const client = getSupabase();
    return client ? supabaseRemote(client) : null;
  });
}

export { supabaseConfigured };

function requireClient() {
  const client = getSupabase();
  if (!client) throw new AppError('syncNotConfigured');
  return client;
}

function isNetworkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /network|fetch|timed? ?out/i.test(message);
}

async function finishSignIn(user: User | null | undefined): Promise<void> {
  const client = requireClient();
  if (!user) throw new AppError('signInFailed');
  await completeSignIn({ id: user.id, email: user.email ?? null }, supabaseRemote(client));
  const invite = await getPendingInvite();
  if (invite) await acceptInvite(invite);
}

/**
 * Signing in unlocks at level 6, except for someone joining a household with an invite:
 * only the owner needs level 6 (decision A).
 */
async function requireSignInAllowed(): Promise<void> {
  if (await getPendingInvite()) return;
  await requireFeature('householdSync');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function sendEmailCode(email: string): Promise<void> {
  await requireSignInAllowed();
  const address = normalizeEmail(email);
  if (!EMAIL.test(address)) throw new AppError('emailInvalid');
  const client = requireClient();
  const { error } = await client.auth.signInWithOtp({
    email: address,
    options: { shouldCreateUser: true, emailRedirectTo: Linking.createURL('auth-callback') },
  });
  if (error) throw new AppError(isNetworkError(error) ? 'offline' : 'signInFailed', error.message);
}

export async function verifyEmailCode(email: string, code: string): Promise<void> {
  const token = code.replace(/\s/g, '');
  if (!/^\d{6,10}$/.test(token)) throw new AppError('codeInvalid');
  const client = requireClient();
  const { data, error } = await client.auth.verifyOtp({
    email: normalizeEmail(email),
    token,
    type: 'email',
  });
  if (error) throw new AppError(isNetworkError(error) ? 'offline' : 'codeInvalid', error.message);
  await finishSignIn(data.user);
}

/** The link in the sign-in email opens sidecart://auth-callback?code=… */
export async function completeEmailLink(code: string): Promise<void> {
  const client = requireClient();
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error) throw new AppError('codeInvalid', error.message);
  await finishSignIn(data.user);
}

/** Native Google sign-in needs the installed app (not Expo Go or the browser). */
export function googleSignInAvailable(): boolean {
  return (
    Platform.OS === 'android' &&
    Boolean(googleWebClientId) &&
    TurboModuleRegistry.get('RNGoogleSignin') != null
  );
}

export async function signInWithGoogle(): Promise<void> {
  await requireSignInAllowed();
  const client = requireClient();
  if (!googleSignInAvailable()) throw new AppError('needsInstalledApp');
  // Loaded only here: importing it without its native module throws.
  const { GoogleSignin } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId: googleWebClientId });
  await GoogleSignin.hasPlayServices();
  const response = await GoogleSignin.signIn();
  if (response.type !== 'success') throw new AppError('signInCancelled');
  const idToken = response.data.idToken;
  if (!idToken) throw new AppError('signInFailed');
  const { data, error } = await client.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
  });
  if (error) throw new AppError('signInFailed', error.message);
  await finishSignIn(data.user);
}

/** Signs out on this phone only. Local data stays. */
export async function signOut(): Promise<void> {
  const client = getSupabase();
  if (client) await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
  await forgetAccount();
}

/** Deletes the account and its server data. This phone keeps its local copy. */
export async function deleteAccount(): Promise<void> {
  if (!(await getAccount())) return;
  const client = requireClient();
  const { error } = await client.rpc('delete_my_account');
  if (error) throw new AppError(isNetworkError(error) ? 'offline' : 'unknown', error.message);
  await signOut();
}
