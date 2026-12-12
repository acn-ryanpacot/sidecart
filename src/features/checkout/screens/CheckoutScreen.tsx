import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert } from 'react-native';

import { currencyDigits, minorToInputString, parseMoneyInput } from '@/domain/money';
import { useRunActions } from '@/features/run/hooks/useRunActions';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { logger } from '@/shared/lib/logger';
import { AppText, Button, Card, Field } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { useTheme } from '@/shared/ui/theme';

export default function CheckoutScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const actions = useRunActions();
  const { data: view } = useAsyncData(() => actions.getRunView(runId), [runId]);
  const currency = view?.run.currency ?? 'PHP';
  const money = useMoney(currency);
  // null until the user edits: the field shows the estimate pre-filled.
  const [edited, setReceipt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!view) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  const receipt = edited ?? minorToInputString(view.totals.estimatedTotal, currency);

  const complete = async (actualMinor: number | null) => {
    setBusy(true);
    try {
      await actions.finishRun(runId, actualMinor);
      haptics.success();
      router.dismissTo({ pathname: '/run/[runId]/result', params: { runId } });
    } catch (e) {
      logger.error('Finish run failed', e);
      Alert.alert(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    const parsed = parseMoneyInput(receipt, currency);
    if (!parsed.ok) {
      setError(t(`money.${parsed.error}`));
      return;
    }
    void complete(parsed.value);
  };

  return (
    <Screen
      testID="checkout-screen"
      footer={
        <>
          <Button
            testID="checkout-confirm"
            label={t('checkout.confirm')}
            loading={busy}
            onPress={confirm}
          />
          <Button
            testID="checkout-skip"
            variant="ghost"
            label={t('checkout.skip')}
            disabled={busy}
            onPress={() => void complete(null)}
          />
        </>
      }
    >
      <Card>
        <AppText variant="label" muted>
          {t('checkout.estimated')}
        </AppText>
        <AppText testID="checkout-estimated" variant="title">
          {money(view.totals.estimatedTotal)}
        </AppText>
      </Card>
      <AppText variant="heading">{t('checkout.question')}</AppText>
      <Field
        testID="checkout-receipt"
        label={t('checkout.receiptLabel')}
        value={receipt}
        onChangeText={(v) => {
          setError(null);
          setReceipt(v);
        }}
        keyboardType={currencyDigits(currency) > 0 ? 'decimal-pad' : 'number-pad'}
        selectTextOnFocus
        error={error}
      />
    </Screen>
  );
}
