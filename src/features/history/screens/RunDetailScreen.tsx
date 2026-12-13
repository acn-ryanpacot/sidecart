import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, View } from 'react-native';

import { weightMilliToString } from '@/domain/lineItems';
import { currencyDigits, minorToInputString, parseMoneyInput } from '@/domain/money';
import { formatDate } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import { useSettings } from '@/shared/state/settingsStore';
import { storeColorKey, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Divider, Field, Pill, Row } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { editActualTotal, useRunDetail } from '../hooks/useHistory';

function Line({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <AppText muted>{label}</AppText>
      <AppText variant="label" color={color} style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </AppText>
    </Row>
  );
}

export default function RunDetailScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { locale } = useSettings();
  const { data, error } = useRunDetail(runId);
  const money = useMoney(data?.run.currency);
  const [editing, setEditing] = useState(false);
  const [actualText, setActualText] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  if (!data) {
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

  const { run, items, totals } = data;
  const savings = run.savingsMinor ?? 0;
  const status =
    run.status === 'completed'
      ? t('detail.statusCompleted')
      : run.status === 'abandoned'
        ? t('detail.statusAbandoned')
        : t('detail.statusActive');

  const saveActual = async () => {
    const parsed = parseMoneyInput(actualText, run.currency);
    if (!parsed.ok) {
      setFieldError(t(`money.${parsed.error}`));
      return;
    }
    try {
      await editActualTotal(run.id, parsed.value);
      setEditing(false);
    } catch (e) {
      logger.error('Edit actual failed', e);
      Alert.alert(t(`errors.${errorCode(e)}`));
    }
  };

  return (
    <Screen testID="run-detail">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Tile
            name={run.status === 'abandoned' ? 'x' : 'pin'}
            color={
              run.status === 'abandoned'
                ? colors.accent.grey
                : colors.accent[storeColorKey(run.storeName)]
            }
            size={44}
          />
          <AppText variant="heading" style={{ flex: 1 }} numberOfLines={2}>
            {run.storeName}
          </AppText>
          <Pill
            label={status}
            tone={run.status === 'abandoned' ? 'grey' : run.status === 'active' ? 'blue' : 'green'}
            icon={run.status === 'completed' ? 'check' : run.status === 'active' ? 'cart' : 'x'}
          />
        </View>
        <Divider />
        <Line label={t('detail.store')} value={run.storeName} />
        <Line label={t('detail.date')} value={formatDate(run.startedAt, run.timeZone, locale)} />
        <Line label={t('detail.status')} value={status} />
        <Divider />
        <Line label={t('detail.budget')} value={money(run.budgetMinor)} />
        <Line label={t('detail.estimated')} value={money(run.estimatedTotalMinor)} />
        {totals.couponApplied > 0 ? (
          <Line label={t('detail.coupon')} value={`−${money(totals.couponApplied)}`} />
        ) : null}
        <Line
          label={run.taxIncluded ? t('detail.taxIncl') : t('detail.tax')}
          value={money(run.taxMinor)}
        />
        {run.status === 'completed' ? (
          <>
            <Line label={t('detail.actual')} value={money(run.actualTotalMinor ?? 0)} />
            <Line
              label={t('detail.savings')}
              value={savings >= 0 ? `+${money(savings)}` : money(savings)}
              color={savings >= 0 ? colors.positive : colors.negative}
            />
            {run.creditedSavingsMinor !== null && run.creditedSavingsMinor !== savings ? (
              <Line label={t('detail.credited')} value={money(run.creditedSavingsMinor)} />
            ) : null}
          </>
        ) : null}
      </Card>

      {run.status === 'completed' ? (
        editing ? (
          <Card>
            <Field
              testID="detail-actual"
              label={t('detail.actual')}
              value={actualText}
              onChangeText={(v) => {
                setFieldError(null);
                setActualText(v);
              }}
              keyboardType={currencyDigits(run.currency) > 0 ? 'decimal-pad' : 'number-pad'}
              error={fieldError}
              autoFocus
            />
            <Row>
              <Button
                variant="secondary"
                label={t('common.cancel')}
                style={{ flex: 1 }}
                onPress={() => setEditing(false)}
              />
              <Button
                testID="detail-actual-save"
                label={t('common.save')}
                style={{ flex: 1 }}
                onPress={() => void saveActual()}
              />
            </Row>
          </Card>
        ) : (
          <Button
            testID="detail-edit-actual"
            variant="secondary"
            icon="edit"
            label={t('detail.editActual')}
            onPress={() => {
              setActualText(minorToInputString(run.actualTotalMinor ?? 0, run.currency));
              setEditing(true);
            }}
          />
        )
      ) : null}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Tile name="cart" color={colors.accent.orange} size={34} />
          <AppText variant="heading" accessibilityRole="header">
            {t('detail.items')}
          </AppText>
        </View>
        {items.map((item, i) => (
          <View key={item.id} style={{ gap: spacing.xs }}>
            {i > 0 ? <Divider /> : null}
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <AppText>{item.name ?? t('run.unnamed', { n: items.length - i })}</AppText>
                <AppText variant="caption" muted>
                  {item.pricingMode === 'weight'
                    ? t('run.quantityWeight', {
                        weight: weightMilliToString(item.weightMilli ?? 0),
                        unit: item.weightUnit ?? '',
                      })
                    : t('run.quantityEach', { qty: item.quantity })}{' '}
                  · {money(item.unitPriceMinor)}
                </AppText>
              </View>
              <AppText variant="label">{money(item.lineTotalMinor)}</AppText>
            </Row>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
