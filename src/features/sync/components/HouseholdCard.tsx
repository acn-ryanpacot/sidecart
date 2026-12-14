import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, View } from 'react-native';

import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { Tile } from '@/shared/ui/icons';
import { AppText, Banner, Button, Card, Field, Pill } from '@/shared/ui/primitives';
import { spacing, useTheme } from '@/shared/ui/theme';

import { householdActions, useHousehold, useSharePreview } from '../hooks/useAccount';
import { memberName } from '../members';

type Busy = 'invite' | 'join' | 'leave' | 'remove' | null;

/** Household members, invites, leaving and joining (Phase 4b-2). */
export function HouseholdCard() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { members, me, isOwner, shared } = useHousehold();
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  // An invite link opened while signed in lands here with its code filled in.
  useEffect(() => {
    if (shared) return;
    void householdActions.getPendingInvite().then((pending) => {
      if (pending) {
        setJoinCode(pending);
        setJoinOpen(true);
      }
    });
  }, [shared]);

  const act = async (what: Busy, fn: () => Promise<void>) => {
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

  const share = (invite: string) => {
    const link = Linking.createURL('join', { queryParams: { code: invite } });
    void Share.share({ message: t('household.shareMessage', { code: invite, link }) });
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Tile name="crown" color={colors.accent.gold} size={36} />
        <AppText variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
          {t('household.title')}
        </AppText>
      </View>
      {!shared ? <AppText muted>{t('household.alone')}</AppText> : null}

      {members.map((m) => {
        const isMe = m.userId === me?.userId;
        return (
          <View key={m.userId} style={{ gap: spacing.xs }}>
            <View
              testID={`household-member-${m.userId}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
            >
              <Tile name="heart" color={colors.accent.blue} size={28} />
              <View style={{ flex: 1 }}>
                <AppText variant="label">{memberName(m) ?? t('household.someone')}</AppText>
                {m.email ? (
                  <AppText variant="caption" muted>
                    {m.email}
                  </AppText>
                ) : null}
              </View>
              {m.role === 'owner' ? <Pill tone="gold" label={t('household.owner')} /> : null}
              {isMe ? <Pill tone="blue" label={t('household.you')} /> : null}
              {isOwner && !isMe ? (
                <Button
                  testID={`household-remove-${m.userId}`}
                  variant="ghost"
                  label={t('household.remove')}
                  disabled={busy !== null}
                  onPress={() => setConfirmRemove(m.userId)}
                />
              ) : null}
            </View>
            {confirmRemove === m.userId ? (
              <View style={{ gap: spacing.xs }}>
                <AppText>{t('household.removeBody', { name: memberName(m) ?? '' })}</AppText>
                <Button
                  testID="household-remove-confirm"
                  variant="danger"
                  label={t('household.removeConfirm')}
                  loading={busy === 'remove'}
                  disabled={busy !== null}
                  onPress={() =>
                    void act('remove', async () => {
                      await householdActions.remove(m.userId);
                      setConfirmRemove(null);
                    })
                  }
                />
                <Button
                  variant="ghost"
                  label={t('common.cancel')}
                  onPress={() => setConfirmRemove(null)}
                />
              </View>
            ) : null}
          </View>
        );
      })}

      {error ? <Banner testID="household-error" tone="red" icon="info" message={error} /> : null}

      {isOwner ? (
        code ? (
          <View testID="household-invite" style={{ gap: spacing.sm }}>
            <AppText variant="caption" muted>
              {t('household.inviteCode')}
            </AppText>
            <AppText testID="household-invite-code" variant="title" selectable>
              {code}
            </AppText>
            <AppText variant="caption" muted>
              {t('household.inviteRules')}
            </AppText>
            <Button
              testID="household-share"
              icon="upload"
              label={t('household.share')}
              onPress={() => share(code)}
            />
          </View>
        ) : (
          <Button
            testID="household-invite-button"
            icon="plus"
            label={t('household.invite')}
            loading={busy === 'invite'}
            disabled={busy !== null}
            onPress={() =>
              void act('invite', async () => {
                setCode(await householdActions.createInvite());
              })
            }
          />
        )
      ) : null}

      {!isOwner && me ? (
        confirmLeave ? (
          <View style={{ gap: spacing.xs }}>
            <AppText>{t('household.leaveBody')}</AppText>
            <Button
              testID="household-leave-confirm"
              variant="danger"
              label={t('household.leaveConfirm')}
              loading={busy === 'leave'}
              disabled={busy !== null}
              onPress={() =>
                void act('leave', async () => {
                  await householdActions.leave();
                  setConfirmLeave(false);
                })
              }
            />
            <Button
              variant="ghost"
              label={t('common.cancel')}
              onPress={() => setConfirmLeave(false)}
            />
          </View>
        ) : (
          <Button
            testID="household-leave"
            variant="ghost"
            label={t('household.leave')}
            disabled={busy !== null}
            onPress={() => setConfirmLeave(true)}
          />
        )
      ) : null}

      {!shared ? (
        joinOpen ? (
          <JoinWithCode
            code={joinCode}
            onChange={setJoinCode}
            busy={busy === 'join'}
            onJoin={() =>
              void act('join', async () => {
                await householdActions.acceptInvite(joinCode);
                setJoinOpen(false);
                setJoinCode('');
              })
            }
          />
        ) : (
          <Button
            testID="household-join-open"
            variant="ghost"
            label={t('household.haveCode')}
            onPress={() => setJoinOpen(true)}
          />
        )
      ) : null}
    </Card>
  );
}

function JoinWithCode({
  code,
  onChange,
  busy,
  onJoin,
}: {
  code: string;
  onChange: (code: string) => void;
  busy: boolean;
  onJoin: () => void;
}) {
  const { t } = useTranslation();
  const { data: preview } = useSharePreview();
  return (
    <View style={{ gap: spacing.sm }}>
      <Field
        testID="household-join-code"
        label={t('household.code')}
        value={code}
        onChangeText={onChange}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={12}
      />
      {preview ? (
        <AppText testID="household-join-preview" variant="caption" muted>
          {t('household.joinPreview', {
            runs: t('household.runs', { count: preview.runs }),
            stores: t('household.stores', { count: preview.stores }),
            lists: t('household.lists', { count: preview.lists }),
          })}
        </AppText>
      ) : null}
      <Button
        testID="household-join"
        variant="go"
        icon="check"
        label={t('household.join')}
        loading={busy}
        disabled={busy || code.trim().length < 8}
        onPress={onJoin}
      />
    </View>
  );
}
