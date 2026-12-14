import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { currencyDigits, minorToInputString, parseMoneyInput } from '@/domain/money';
import { FeatureGate } from '@/features/levels/components/FeatureGate';
import { formatDayKey, formatMonth } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { useSettings } from '@/shared/state/settingsStore';
import { Icon, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Field, ProgressBar, Row } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { spendingActions, useMonthlyBudget } from '../hooks/useSpending';

export default function MonthlyBudgetScreen() {
  return (
    <FeatureGate feature="monthlyBudget">
      <MonthlyBudget />
    </FeatureGate>
  );
}

const RUNS_SHOWN = 5;

/** F7: an optional cap across every run this month. */
function MonthlyBudget() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const money = useMoney();
  const { currency, locale, monthlyBudgetMinor } = useSettings();
  const { data } = useMonthlyBudget();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  if (!data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  const value =
    text ?? (monthlyBudgetMinor > 0 ? minorToInputString(monthlyBudgetMinor, currency) : '');
  const status = data.status;
  const over = status !== null && status.remainingMinor < 0;

  const save = async (amount: number) => {
    setBusy(true);
    try {
      await spendingActions.setMonthlyBudget(amount);
      haptics.light();
      setText(null);
      setError(null);
    } catch (e) {
      setError(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    const parsed = parseMoneyInput(value, currency);
    if (!parsed.ok) {
      setError(t(`money.${parsed.error}`));
      return;
    }
    void save(parsed.value);
  };

  const runs = showAll ? data.runs : data.runs.slice(0, RUNS_SHOWN);

  return (
    <Screen testID="monthly-screen">
      {status ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Tile name="calendar" color={colors.accent.blue} size={40} />
            <View style={{ flex: 1 }}>
              <AppText variant="heading">{formatMonth(data.today.slice(0, 7), locale)}</AppText>
              <AppText variant="caption" muted>
                {t('monthly.daysLeft', { count: status.daysLeft })}
              </AppText>
            </View>
          </View>
          <AppText
            testID="monthly-left"
            variant="title"
            color={over ? colors.negative : colors.text}
          >
            {over
              ? t('monthly.over', { amount: money(-status.remainingMinor) })
              : t('monthly.left', { amount: money(status.remainingMinor) })}
          </AppText>
          <ProgressBar
            valueBps={Math.min(status.usageBps, 10_000)}
            color={
              over
                ? colors.level.over
                : status.usageBps >= 9000
                  ? colors.level.warning
                  : colors.level.ok
            }
            height={16}
            accessibilityLabel={t('monthly.spentOf', {
              spent: money(status.spentMinor),
              cap: money(status.capMinor),
            })}
          />
          <AppText variant="label">
            {t('monthly.spentOf', { spent: money(status.spentMinor), cap: money(status.capMinor) })}
          </AppText>
          {status.perWeekMinor > 0 ? (
            <AppText testID="monthly-per-week" variant="caption" muted>
              {t('monthly.perWeek', { amount: money(status.perWeekMinor) })}
            </AppText>
          ) : null}
        </Card>
      ) : (
        <AppText muted>{t('monthly.intro')}</AppText>
      )}

      <Card>
        <Field
          testID="monthly-input"
          label={t('monthly.amount')}
          hint={t('monthly.amountHint')}
          value={value}
          onChangeText={(v) => {
            setError(null);
            setText(v);
          }}
          keyboardType={currencyDigits(currency) > 0 ? 'decimal-pad' : 'number-pad'}
          error={error}
        />
        <Row>
          {monthlyBudgetMinor > 0 ? (
            <Button
              testID="monthly-off"
              variant="secondary"
              label={t('monthly.turnOff')}
              style={{ flex: 1 }}
              disabled={busy}
              onPress={() => void save(0)}
            />
          ) : null}
          <Button
            testID="monthly-save"
            variant="go"
            icon="check"
            label={t('monthly.save')}
            style={{ flex: 1 }}
            loading={busy}
            onPress={submit}
          />
        </Row>
      </Card>

      {data.runs.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('monthly.runs')}
          </AppText>
          {runs.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/history/[runId]', params: { runId: r.id } })}
              style={{
                minHeight: TOUCH,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                padding: spacing.sm,
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 2,
                borderRadius: radius.md,
              }}
            >
              <Tile name="pin" color={colors.accent.blue} size={30} />
              <AppText variant="label" style={{ flex: 1 }}>
                {t('monthly.runRow', {
                  date: formatDayKey(r.localDate, locale),
                  store: r.storeName,
                })}
              </AppText>
              <AppText variant="label">{money(r.totalMinor)}</AppText>
              <Icon name="chev" size={18} color={colors.textMuted} />
            </Pressable>
          ))}
          {!showAll && data.runs.length > RUNS_SHOWN ? (
            <Button
              variant="ghost"
              label={t('monthly.more', { count: data.runs.length - RUNS_SHOWN })}
              onPress={() => setShowAll(true)}
            />
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}
