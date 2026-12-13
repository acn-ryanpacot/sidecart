import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { validateBudget } from '@/domain/budget';
import { currencyDigits, minorToInputString, parseMoneyInput } from '@/domain/money';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { logger } from '@/shared/lib/logger';
import { useSettings } from '@/shared/state/settingsStore';
import { Keypad } from '@/shared/ui/Keypad';
import { Coin } from '@/shared/ui/icons';
import { AppText, Banner, Button, Chip, Row } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { useRunActions } from '../hooks/useRunActions';
import { useBudgetSuggestions, useStartRunContext } from '../hooks/useStartRun';

export default function StartRunScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { currency } = useSettings();
  const money = useMoney();
  const actions = useRunActions();
  const ctx = useStartRunContext();
  const [pickedStoreId, setStoreId] = useState<string | null>(null);
  const [budgetText, setBudgetText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Pre-select the most recently used store until the user picks one.
  const storeId = pickedStoreId ?? ctx.data?.defaultStoreId ?? null;
  const suggestions = useBudgetSuggestions(storeId);

  const parsed = parseMoneyInput(budgetText, currency);
  const budgetMinor = parsed.ok ? parsed.value : 0;
  const inflatedCheck = useAsyncData(
    () =>
      storeId && budgetMinor > 0
        ? actions.checkBudgetInflated(storeId, budgetMinor)
        : Promise.resolve(false),
    [storeId, budgetMinor],
  );
  const inflated = inflatedCheck.data === true;

  if (!ctx.data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  const { stores, activeRunId } = ctx.data;

  if (activeRunId) {
    return (
      <Screen
        footer={
          <Button
            label={t('dashboard.resumeRunA11y', { store: '' }).trim()}
            onPress={() =>
              router.replace({ pathname: '/run/[runId]', params: { runId: activeRunId } })
            }
          />
        }
      >
        <AppText>{t('errors.activeRunExists')}</AppText>
      </Screen>
    );
  }

  const start = async () => {
    if (!storeId) {
      setError(t('errors.storeMissing'));
      return;
    }
    if (!parsed.ok) {
      setError(t(`money.${parsed.error}`));
      return;
    }
    if (validateBudget(budgetMinor)) {
      setError(t('errors.budgetInvalid'));
      return;
    }
    setBusy(true);
    try {
      const runId = await actions.startRun(storeId, budgetMinor);
      haptics.success();
      router.replace({ pathname: '/run/[runId]', params: { runId } });
    } catch (e) {
      logger.error('Start run failed', e);
      setError(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(false);
    }
  };

  const suggestionChips = [
    suggestions.data?.lastBudget != null
      ? { key: 'last', amount: suggestions.data.lastBudget, label: 'startRun.lastBudget' }
      : null,
    suggestions.data?.averageSpend != null
      ? { key: 'avg', amount: suggestions.data.averageSpend, label: 'startRun.averageSpend' }
      : null,
  ].filter((c) => c !== null);

  return (
    <Screen
      testID="start-run-screen"
      footer={
        <Button
          testID="start-run-confirm"
          variant="go"
          icon="flag"
          label={t('startRun.start')}
          onPress={() => void start()}
          loading={busy}
          disabled={stores.length === 0}
        />
      }
    >
      <View style={{ gap: spacing.sm }}>
        <AppText variant="label" accessibilityRole="header">
          {t('startRun.store')}
        </AppText>
        {stores.length === 0 ? <AppText muted>{t('startRun.noStores')}</AppText> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Row>
            {stores.map((s) => (
              <Chip
                key={s.id}
                icon="pin"
                label={s.name}
                selected={s.id === storeId}
                onPress={() => setStoreId(s.id)}
              />
            ))}
            <Chip
              icon="plus"
              label={t('store.addStore')}
              onPress={() => router.push('/settings/store')}
            />
          </Row>
        </ScrollView>
      </View>

      <View style={{ gap: spacing.sm }}>
        <AppText variant="label">{t('startRun.budget')}</AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Coin size={36} />
          <AppText
            testID="budget-display"
            variant="display"
            adjustsFontSizeToFit
            numberOfLines={1}
            accessibilityLiveRegion="polite"
            style={{ flexShrink: 1 }}
          >
            {budgetText === '' ? money(0) : money(budgetMinor)}
          </AppText>
        </View>
        {suggestionChips.length > 0 ? (
          <Row style={{ flexWrap: 'wrap' }}>
            {suggestionChips.map((c) => (
              <Chip
                key={c.key}
                icon={c.key === 'last' ? 'repeat' : 'chart'}
                label={t(c.label, { amount: money(c.amount) })}
                onPress={() => setBudgetText(minorToInputString(c.amount, currency))}
              />
            ))}
          </Row>
        ) : null}
        {inflated ? (
          <Banner tone="gold" icon="info" message={t('startRun.inflatedWarning')} />
        ) : null}
        {error ? (
          <AppText color={colors.negative} accessibilityLiveRegion="assertive">
            {error}
          </AppText>
        ) : null}
      </View>

      <Keypad
        value={budgetText}
        onChange={(v) => {
          setError(null);
          setBudgetText(v);
        }}
        decimals={currencyDigits(currency)}
      />
    </Screen>
  );
}
