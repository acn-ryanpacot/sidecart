import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, View } from 'react-native';

import { currencyDigits, minorToInputString, parseMoneyInput } from '@/domain/money';
import { useFeatureAccess } from '@/features/levels/hooks/useEngagement';
import { useReceiptScan } from '@/features/receipt/hooks/useReceiptScan';
import { useRunActions } from '@/features/run/hooks/useRunActions';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { logger } from '@/shared/lib/logger';
import { Icon, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Field, Pill, Row } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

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
  const scanAccess = useFeatureAccess('receiptScan');
  const receipt = useReceiptScan(currency);
  const [scanNote, setScanNote] = useState<string | null>(null);

  if (!view) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  const receiptText = edited ?? minorToInputString(view.totals.estimatedTotal, currency);

  const scanReceipt = (source: 'camera' | 'library') => {
    setScanNote(null);
    receipt
      .scan(source)
      .then((reading) => {
        if (!reading) return;
        if (reading.match) {
          setError(null);
          setReceipt(minorToInputString(reading.match.totalMinor, currency));
          haptics.light();
        } else {
          setScanNote(t('receipt.notFound'));
        }
      })
      .catch((e: unknown) => {
        logger.warn('Receipt scan failed', e);
        setScanNote(t(`errors.${errorCode(e)}`));
      });
  };

  const complete = async (actualMinor: number | null) => {
    setBusy(true);
    try {
      await actions.finishRun(runId, actualMinor);
      await receipt.settle(runId);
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
    const parsed = parseMoneyInput(receiptText, currency);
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
            variant="go"
            icon="check"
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
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Tile name="cart" color={colors.accent.blue} size={48} />
        <View style={{ flex: 1 }}>
          <AppText variant="label" muted>
            {t('checkout.estimated')}
          </AppText>
          <AppText testID="checkout-estimated" variant="title">
            {money(view.totals.estimatedTotal)}
          </AppText>
        </View>
      </Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Tile name="receipt" color={colors.accent.orange} size={40} />
        <AppText variant="heading" style={{ flex: 1 }}>
          {t('checkout.question')}
        </AppText>
      </View>
      <Field
        testID="checkout-receipt"
        label={t('checkout.receiptLabel')}
        value={receiptText}
        onChangeText={(v) => {
          setError(null);
          setReceipt(v);
        }}
        keyboardType={currencyDigits(currency) > 0 ? 'decimal-pad' : 'number-pad'}
        selectTextOnFocus
        error={error}
      />
      {scanAccess?.unlocked ? (
        <Card testID="receipt-scan">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Tile name="receipt" color={colors.accent.brown} size={32} />
            <AppText variant="heading" style={{ flex: 1 }}>
              {t('receipt.title')}
            </AppText>
          </View>
          {!receipt.supported ? (
            <Pill tone="grey" icon="info" label={t('receipt.needsApp')} />
          ) : (
            <Row>
              <Button
                testID="receipt-camera"
                variant="secondary"
                icon="camera"
                label={receipt.reading ? t('receipt.retake') : t('receipt.take')}
                style={{ flex: 1 }}
                loading={receipt.busy}
                disabled={busy}
                onPress={() => scanReceipt('camera')}
              />
              <Button
                testID="receipt-library"
                variant="ghost"
                icon="image"
                label={t('receipt.pick')}
                style={{ flex: 1 }}
                disabled={busy || receipt.busy}
                onPress={() => scanReceipt('library')}
              />
            </Row>
          )}
          {scanNote ? (
            <AppText testID="receipt-note" variant="caption" muted>
              {scanNote}
            </AppText>
          ) : null}
          {receipt.reading?.match ? (
            <View testID="receipt-found" style={{ gap: spacing.sm }}>
              <View
                style={{
                  backgroundColor: colors.surfaceAlt,
                  borderRadius: 10,
                  padding: spacing.sm,
                  gap: 2,
                }}
              >
                {receipt.reading.lines
                  .map((line, i) => ({ line, i }))
                  .filter(({ i }) => Math.abs(i - (receipt.reading?.match?.lineIndex ?? 0)) <= 3)
                  .map(({ line, i }) => {
                    const hit = i === receipt.reading?.match?.lineIndex;
                    return (
                      <AppText
                        key={i}
                        variant={hit ? 'label' : 'caption'}
                        color={hit ? colors.tint.gold.ink : colors.textMuted}
                        style={
                          hit
                            ? {
                                backgroundColor: colors.tint.gold.bg,
                                borderRadius: 6,
                                paddingHorizontal: 4,
                              }
                            : undefined
                        }
                      >
                        {line}
                      </AppText>
                    );
                  })}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Icon name="sparkle" size={18} color={colors.accent.pink} />
                <AppText variant="caption" style={{ flex: 1 }}>
                  {t('receipt.found', {
                    amount: money(receipt.reading.match.totalMinor),
                    estimate: money(view.totals.estimatedTotal),
                  })}
                </AppText>
              </View>
            </View>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}
