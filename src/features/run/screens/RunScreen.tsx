import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, View } from 'react-native';

import { currencyDigits, minorToInputString, parseMoneyInput } from '@/domain/money';
import { canFinishRun } from '@/domain/savings';
import { formatBps } from '@/shared/format';
import { errorCode } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import type { BudgetLevel } from '@/domain/budget';
import { useMoney } from '@/shared/hooks/useMoney';
import { Icon, Tile } from '@/shared/ui/icons';
import { AppText, Banner, Button, Card, Field, Pill, Row, Snackbar } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, type Tone, TOUCH, useTheme } from '@/shared/ui/theme';

import { useHousehold } from '@/features/sync/hooks/useAccount';
import { findMember, memberName } from '@/features/sync/members';
import { useAsyncData } from '@/shared/hooks/useAsyncData';

import { BudgetHeader } from '../components/BudgetHeader';
import { isJoinedRun, leaveJoinedRun } from '../services/runService';
import { CartRow } from '../components/CartRow';
import { useCategories } from '../hooks/useCategories';
import { useRun } from '../hooks/useRun';
import { useRunActions } from '../hooks/useRunActions';

const ALERT_TONE: Record<BudgetLevel, Tone> = {
  ok: 'green',
  caution: 'gold',
  warning: 'orange',
  limit: 'red',
  over: 'red',
};

export default function RunScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const actions = useRunActions();
  const categories = useCategories();
  const {
    data: view,
    error,
    alert,
    undoItem,
    removeItem,
    putBack,
    undoRemove,
    setCoupon,
  } = useRun(runId);
  const money = useMoney(view?.run.currency);
  const household = useHousehold();
  const { data: joined } = useAsyncData(() => isJoinedRun(runId), [runId]);
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponText, setCouponText] = useState('');
  const [couponError, setCouponError] = useState<string | null>(null);

  if (!view) {
    return (
      <Screen>
        {error ? (
          <AppText>{t(`errors.${errorCode(error)}`)}</AppText>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </Screen>
    );
  }

  const { run, items, totals } = view;
  const currency = run.currency;
  const fail = (e: unknown) => {
    logger.error('Run action failed', e);
    Alert.alert(t(`errors.${errorCode(e)}`));
  };

  if (run.status !== 'active') {
    return (
      <Screen footer={<Button label={t('result.home')} onPress={() => router.replace('/')} />}>
        <AppText>{t('errors.runNotActive')}</AppText>
      </Screen>
    );
  }

  const nameFor = (index: number, name: string | null) =>
    name ?? t('run.unnamed', { n: items.length - index });

  // F2: lines that would bring the run back under budget.
  const putBackLines = view.putBack
    .map((id) => {
      const index = items.findIndex((i) => i.id === id);
      const item = items[index];
      return item ? { id, name: nameFor(index, item.name), total: item.lineTotalMinor } : null;
    })
    .filter((l) => l !== null);
  const putBackSaves = putBackLines.reduce((sum, l) => sum + l.total, 0);
  const putBackText =
    putBackLines.length === 1 && putBackLines[0]
      ? t('putBack.one', { name: putBackLines[0].name, amount: money(putBackSaves) })
      : t('putBack.many', { count: putBackLines.length, amount: money(putBackSaves) });

  const list = view.list;
  const listDone = list?.items.filter((i) => i.isChecked).length ?? 0;

  const header = (
    <View style={{ gap: spacing.sm }}>
      {run.questId ? (
        <Pill
          testID="run-quest"
          tone="blue"
          icon="flag"
          label={t('quests.active', { name: t(`quests.names.${run.questId}`) })}
        />
      ) : null}
      {putBackLines.length > 0 ? (
        <Card testID="put-back" style={{ borderColor: colors.accent.orange }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Tile name="heart" color={colors.accent.orange} size={36} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="label">{t('putBack.title')}</AppText>
              <AppText variant="caption" muted>
                {putBackText}
              </AppText>
            </View>
          </View>
          <Button
            testID="put-back-action"
            variant="secondary"
            label={t('putBack.action')}
            onPress={() =>
              void putBack(
                putBackLines.map((l) => l.id),
                putBackLines.length === 1 && putBackLines[0]
                  ? putBackLines[0].name
                  : t('lists.items', { count: putBackLines.length }),
              ).catch(fail)
            }
          />
        </Card>
      ) : null}
      {list && list.items.length > 0 ? (
        <Card testID="quest-log">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Tile name="list" color={colors.accent.blue} size={32} />
            <AppText variant="label" style={{ flex: 1 }} numberOfLines={1}>
              {t('lists.questLog', { name: list.name })}
            </AppText>
            <Pill
              tone={listDone === list.items.length ? 'green' : 'grey'}
              label={t('lists.questLogCount', { done: listDone, total: list.items.length })}
            />
          </View>
          {list.items.map((li) => (
            <Pressable
              key={li.id}
              testID={`quest-log-${li.id}`}
              disabled={li.isChecked}
              onPress={() =>
                router.push({
                  pathname: '/run/[runId]/item',
                  params: { runId, listItemId: li.id },
                })
              }
              accessibilityRole="checkbox"
              accessibilityState={{ checked: li.isChecked }}
              accessibilityLabel={`${li.quantity > 1 ? `${li.quantity} × ` : ''}${li.name}`}
              accessibilityHint={li.isChecked ? undefined : t('lists.tickHint')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                minHeight: TOUCH,
              }}
            >
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 8,
                  borderWidth: 2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderColor: li.isChecked ? colors.accent.green : colors.borderStrong,
                  backgroundColor: li.isChecked ? colors.accent.green : 'transparent',
                }}
              >
                {li.isChecked ? <Icon name="check" size={16} color="#FFFFFF" /> : null}
              </View>
              <AppText
                style={{
                  flex: 1,
                  textDecorationLine: li.isChecked ? 'line-through' : 'none',
                }}
                muted={li.isChecked}
              >
                {li.quantity > 1 ? `${li.quantity} × ` : ''}
                {li.name}
              </AppText>
            </Pressable>
          ))}
        </Card>
      ) : null}
    </View>
  );

  const finish = () => {
    if (!canFinishRun(items.length)) {
      Alert.alert(t('errors.emptyRun'));
      return;
    }
    router.push({ pathname: '/run/[runId]/checkout', params: { runId } });
  };

  const cancelRun = () =>
    Alert.alert(t('run.cancelConfirmTitle'), t('run.cancelConfirmBody'), [
      { text: t('run.keepShopping'), style: 'cancel' },
      {
        text: t('run.cancelRun'),
        style: 'destructive',
        onPress: () => {
          actions
            .abandonRun(runId)
            .then(() => router.replace('/'))
            .catch(fail);
        },
      },
    ]);

  const saveCoupon = () => {
    const parsed =
      couponText.trim() === ''
        ? { ok: true as const, value: 0 }
        : parseMoneyInput(couponText, currency);
    if (!parsed.ok) {
      setCouponError(t(`money.${parsed.error}`));
      return;
    }
    setCoupon(parsed.value)
      .then(() => setCouponOpen(false))
      .catch(fail);
  };

  return (
    <Screen
      scroll={false}
      testID="run-screen"
      footer={
        <>
          <Row>
            <Button
              testID="scan"
              variant="secondary"
              label={t('run.scan')}
              icon="scan"
              style={{ flex: 1 }}
              onPress={() => router.push({ pathname: '/run/[runId]/scan', params: { runId } })}
            />
            <Button
              testID="add-item"
              variant="go"
              label={t('run.addManually')}
              icon="plus"
              style={{ flex: 2 }}
              onPress={() => router.push({ pathname: '/run/[runId]/item', params: { runId } })}
            />
          </Row>
          <Row>
            <Button
              testID="finish-run"
              variant="gold"
              icon="flag"
              label={t('run.finish')}
              style={{ flex: 1 }}
              onPress={finish}
            />
          </Row>
        </>
      }
      overlay={
        undoItem ? (
          <Snackbar
            message={t('run.itemRemoved', { name: undoItem.name })}
            actionLabel={t('common.undo')}
            onAction={() => void undoRemove().catch(fail)}
          />
        ) : null
      }
    >
      <Stack.Screen
        options={{
          title: run.storeName,
          headerRight: () => (
            <Pressable
              testID="cancel-run"
              onPress={cancelRun}
              accessibilityRole="button"
              accessibilityLabel={t('run.cancelRun')}
              style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: spacing.sm }}
            >
              <AppText variant="label" color={colors.heroMuted}>
                {t('run.cancelRun')}
              </AppText>
            </Pressable>
          ),
        }}
      />
      <View style={{ marginHorizontal: -spacing.lg, marginTop: -spacing.lg }}>
        <BudgetHeader
          budgetMinor={run.budgetMinor}
          remainingMinor={view.remainingMinor}
          usageBps={view.usageBps}
          level={view.level}
          totals={totals}
          taxIncluded={run.taxIncluded}
          currency={currency}
        />
      </View>
      {joined ? (
        <View
          testID="run-together"
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
        >
          <Pill
            tone="blue"
            icon="heart"
            label={
              memberName(findMember(household.members, run.startedBy))
                ? t('household.togetherWith', {
                    name: memberName(findMember(household.members, run.startedBy)),
                  })
                : t('household.togetherYou')
            }
            style={{ flex: 1 }}
          />
          <Button
            testID="leave-run"
            variant="ghost"
            label={t('household.leaveRun')}
            onPress={() => {
              void leaveJoinedRun().then(() => router.replace('/'));
            }}
          />
        </View>
      ) : null}
      {alert ? (
        <Banner
          key={alert.id}
          tone={ALERT_TONE[view.level]}
          icon={alert.over ? 'heartBroken' : 'bolt'}
          message={
            alert.over
              ? t('run.alertOver')
              : t('run.alertBanner', { pct: formatBps(alert.thresholdBps) })
          }
        />
      ) : null}
      <FlatList
        testID="cart-list"
        style={{ marginHorizontal: -spacing.lg }}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}
        data={items}
        keyExtractor={(i) => i.id}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Card style={{ alignItems: 'center', gap: spacing.md }}>
            <Tile name="cart" color={colors.accent.grey} size={52} />
            <AppText muted center>
              {t('run.emptyCart')}
            </AppText>
          </Card>
        }
        ListFooterComponent={
          <Button
            variant="ghost"
            icon="ticket"
            label={`${t('run.setCoupon')}${run.couponMinor > 0 ? ` (${minorToInputString(run.couponMinor, currency)})` : ''}`}
            onPress={() => {
              setCouponText(
                run.couponMinor > 0 ? minorToInputString(run.couponMinor, currency) : '',
              );
              setCouponError(null);
              setCouponOpen(true);
            }}
          />
        }
        renderItem={({ item, index }) => {
          const name = nameFor(index, item.name);
          return (
            <CartRow
              item={item}
              displayName={name}
              categorySlug={
                (item.categoryId && categories.data?.find((c) => c.id === item.categoryId)?.slug) ||
                null
              }
              currency={currency}
              unitPrice={view.insights.unitPrices[item.id] ?? null}
              hint={view.insights.hints[item.id] ?? null}
              onPress={() =>
                router.push({
                  pathname: '/run/[runId]/item',
                  params: { runId, itemId: item.id },
                })
              }
              onRemove={() => void removeItem(item.id, name).catch(fail)}
            />
          );
        }}
      />
      <Modal
        visible={couponOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCouponOpen(false)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            padding: spacing.xl,
            backgroundColor: '#0008',
          }}
        >
          <Card>
            <AppText variant="heading">{t('run.couponTitle')}</AppText>
            <Field
              label={t('run.setCoupon')}
              hint={t('run.couponHint')}
              value={couponText}
              onChangeText={setCouponText}
              keyboardType={currencyDigits(currency) > 0 ? 'decimal-pad' : 'number-pad'}
              error={couponError}
              autoFocus
            />
            <Row>
              <Button
                variant="secondary"
                label={t('common.cancel')}
                style={{ flex: 1 }}
                onPress={() => setCouponOpen(false)}
              />
              <Button label={t('common.save')} style={{ flex: 1 }} onPress={saveCoupon} />
            </Row>
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}
