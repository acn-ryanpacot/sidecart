import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useFeatureAccess } from '@/features/levels/hooks/useEngagement';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { useSettings } from '@/shared/state/settingsStore';
import { LevelShield, Tile } from '@/shared/ui/icons';
import { AppText, Banner, Button, Card, Field, Pill } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { HouseholdCard } from '../components/HouseholdCard';
import {
  accountActions,
  householdActions,
  usePendingChanges,
  useSyncStatus,
} from '../hooks/useAccount';

/**
 * Level 6: sign in to sync across your phones and share with a household (Phase 4b).
 * Signed in, the screen stays open whatever the level: signing out and deleting the
 * account must always be reachable. Below level 6, someone with an invite code can still
 * sign in to join a household (decision A: only the owner needs level 6).
 */
export default function AccountScreen() {
  const { account } = useSyncStatus();
  const access = useFeatureAccess('householdSync');
  const { data: pending } = useAsyncData(() => householdActions.getPendingInvite(), []);
  const [invite, setInvite] = useState<string | null>(null);
  if (account) return <SignedIn />;
  const code = invite ?? pending ?? null;
  if (!access || pending === undefined) return <Screen>{null}</Screen>;
  if (!access.unlocked && !code) return <Locked onInvite={setInvite} />;
  return <SignedOut invite={code} onCancelInvite={() => setInvite('')} />;
}

function Locked({ onInvite }: { onInvite: (code: string) => void }) {
  const { t } = useTranslation();
  const money = useMoney();
  const access = useFeatureAccess('householdSync');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Screen testID="account-locked">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <LevelShield level={access?.level ?? 6} size={44} tone="locked" />
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('errors.featureLocked')}
          </AppText>
        </View>
        <AppText muted>{t('features.toGo', { amount: money(access?.toGoMinor ?? 0) })}</AppText>
      </Card>
      <Card>
        <AppText variant="label">{t('household.invitedTitle')}</AppText>
        <AppText variant="caption" muted>
          {t('household.invitedBody')}
        </AppText>
        <Field
          testID="account-invite-code"
          label={t('household.code')}
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={12}
        />
        <Button
          testID="account-invite-continue"
          label={t('household.continue')}
          loading={busy}
          disabled={code.trim().length < 8}
          onPress={() => {
            setBusy(true);
            void householdActions
              .setPendingInvite(code)
              .then(() => onInvite(code.trim().toUpperCase()))
              .finally(() => setBusy(false));
          }}
        />
      </Card>
    </Screen>
  );
}

function formatWhen(epochMs: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(epochMs),
  );
}

function SignedIn() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { locale } = useSettings();
  const { account, status, lastSyncedAt, errorCode: syncError } = useSyncStatus();
  const { data: pending } = usePendingChanges();
  const [busy, setBusy] = useState<'sync' | 'signOut' | 'delete' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (what: 'sync' | 'signOut' | 'delete', fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
      haptics.light();
    } catch (e) {
      setError(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(null);
    }
  };

  const statusText =
    status === 'syncing'
      ? t('account.syncing')
      : lastSyncedAt
        ? t('account.lastSynced', { when: formatWhen(lastSyncedAt, locale) })
        : t('account.notSyncedYet');

  return (
    <Screen testID="account-screen">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Tile name="cloud" color={colors.accent.blue} size={40} />
          <View style={{ flex: 1 }}>
            <AppText variant="caption" muted>
              {t('account.signedInAs')}
            </AppText>
            <AppText testID="account-email" variant="heading">
              {account?.email ?? t('account.noEmail')}
            </AppText>
          </View>
        </View>
        <AppText testID="account-status" variant="label">
          {statusText}
        </AppText>
        {pending ? (
          <Pill
            testID="account-pending"
            tone="orange"
            icon="upload"
            label={t('account.pending', { count: pending })}
          />
        ) : null}
        {status === 'error' && syncError ? (
          <Banner
            testID="account-sync-error"
            tone="red"
            icon="info"
            message={t(`errors.${syncError}`)}
          />
        ) : null}
        <Button
          testID="account-sync-now"
          icon="repeat"
          label={t('account.syncNow')}
          loading={busy === 'sync' || status === 'syncing'}
          disabled={busy !== null}
          onPress={() => void act('sync', accountActions.syncNow)}
        />
      </Card>

      <HouseholdCard />

      <AppText muted>{t('account.whatSyncs')}</AppText>

      {error ? <Banner testID="account-error" tone="red" icon="info" message={error} /> : null}

      <Button
        testID="account-sign-out"
        variant="secondary"
        label={t('account.signOut')}
        loading={busy === 'signOut'}
        disabled={busy !== null}
        onPress={() => void act('signOut', accountActions.signOut)}
      />
      <AppText variant="caption" muted>
        {t('account.signOutHint')}
      </AppText>

      {confirmDelete ? (
        <Card>
          <AppText variant="heading" accessibilityRole="header">
            {t('account.deleteTitle')}
          </AppText>
          <AppText>{t('account.deleteBody')}</AppText>
          <Button
            testID="account-delete-confirm"
            variant="danger"
            icon="trash"
            label={t('account.deleteConfirm')}
            loading={busy === 'delete'}
            disabled={busy !== null}
            onPress={() => void act('delete', accountActions.deleteAccount)}
          />
          <Button
            variant="ghost"
            label={t('account.deleteKeep')}
            disabled={busy !== null}
            onPress={() => setConfirmDelete(false)}
          />
        </Card>
      ) : (
        <Button
          testID="account-delete"
          variant="ghost"
          icon="trash"
          label={t('account.delete')}
          disabled={busy !== null}
          onPress={() => setConfirmDelete(true)}
        />
      )}
    </Screen>
  );
}

function SignedOut({
  invite,
  onCancelInvite,
}: {
  invite: string | null;
  onCancelInvite: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState<'send' | 'verify' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const configured = accountActions.configured();
  const google = accountActions.googleAvailable();

  const act = async (what: 'send' | 'verify' | 'google', fn: () => Promise<void>) => {
    const show = what === 'google' ? setGoogleError : setError;
    setBusy(what);
    setError(null);
    setGoogleError(null);
    try {
      await fn();
      haptics.light();
    } catch (e) {
      show(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen testID="account-screen">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Tile name="cloud" color={colors.accent.blue} size={40} />
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('account.title')}
          </AppText>
        </View>
        <AppText>{t('account.intro')}</AppText>
        {invite ? (
          <View style={{ gap: spacing.xs }}>
            <Pill
              testID="account-joining"
              tone="gold"
              icon="crown"
              label={t('household.joiningWith', { code: invite })}
            />
            <Button
              variant="ghost"
              label={t('household.notJoining')}
              onPress={() => {
                void householdActions.setPendingInvite(null).then(onCancelInvite);
              }}
            />
          </View>
        ) : null}
        <AppText variant="caption" muted>
          {t('account.localStays')}
        </AppText>
      </Card>

      {!configured ? (
        <Banner
          testID="account-not-configured"
          tone="grey"
          icon="info"
          message={t('errors.syncNotConfigured')}
        />
      ) : step === 'email' ? (
        <Card>
          <Field
            testID="account-email-input"
            label={t('account.email')}
            value={email}
            onChangeText={(v) => {
              setError(null);
              setEmail(v);
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            error={error}
          />
          <Button
            testID="account-send-code"
            icon="bolt"
            label={t('account.sendCode')}
            loading={busy === 'send'}
            disabled={busy !== null}
            onPress={() =>
              void act('send', async () => {
                await accountActions.sendEmailCode(email);
                setStep('code');
              })
            }
          />
        </Card>
      ) : (
        <Card>
          <AppText>{t('account.codeSent', { email: email.trim() })}</AppText>
          <Field
            testID="account-code-input"
            label={t('account.code')}
            hint={t('account.codeHint')}
            value={code}
            onChangeText={(v) => {
              setError(null);
              setCode(v);
            }}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={10}
            error={error}
          />
          <Button
            testID="account-verify"
            variant="go"
            icon="check"
            label={t('account.verify')}
            loading={busy === 'verify'}
            disabled={busy !== null}
            onPress={() => void act('verify', () => accountActions.verifyEmailCode(email, code))}
          />
          <Button
            variant="ghost"
            label={t('account.resend')}
            disabled={busy !== null}
            onPress={() => void act('send', () => accountActions.sendEmailCode(email))}
          />
          <Button
            variant="ghost"
            label={t('account.otherEmail')}
            disabled={busy !== null}
            onPress={() => {
              setCode('');
              setError(null);
              setStep('email');
            }}
          />
        </Card>
      )}

      {configured ? (
        <Card>
          <AppText variant="label">{t('account.orGoogle')}</AppText>
          {google ? (
            <Button
              testID="account-google"
              variant="secondary"
              label={t('account.google')}
              loading={busy === 'google'}
              disabled={busy !== null}
              onPress={() => void act('google', accountActions.signInWithGoogle)}
            />
          ) : (
            <Pill
              testID="account-google-unavailable"
              icon="lock"
              label={t('account.googleNeedsApp')}
            />
          )}
          {googleError ? (
            <Banner testID="account-google-error" tone="red" icon="info" message={googleError} />
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}
