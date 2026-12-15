import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Modal, View } from 'react-native';

import { normalizeThresholds } from '@/domain/alerts';
import type { WeightUnit } from '@/domain/lineItems';
import { bpsToPercentString, parsePercentBps } from '@/domain/money';
import { useSyncStatus } from '@/features/sync/hooks/useAccount';
import { errorCode } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import { useSettings } from '@/shared/state/settingsStore';
import { Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Field, Row, Segmented, ToggleRow } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { useSettingsActions } from '../hooks/useSettingsActions';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const settings = useSettings();
  const actions = useSettingsActions();
  const { account } = useSyncStatus();
  const [currency, setCurrency] = useState(settings.currency);
  const [thresholds, setThresholds] = useState(
    settings.alertThresholdsBps.map(bpsToPercentString).join(', '),
  );
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [currencyError, setCurrencyError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetText, setResetText] = useState('');

  const run = (fn: () => Promise<unknown>, done?: string) => {
    fn()
      .then(() => done && Alert.alert(done))
      .catch((e: unknown) => {
        logger.error('Settings action failed', e);
        Alert.alert(t(`errors.${errorCode(e)}`));
      });
  };

  const saveThresholds = () => {
    const parts = thresholds.split(/[,\s]+/).filter(Boolean);
    const parsed = parts.map((p) => parsePercentBps(p, 20_000));
    if (parts.length === 0 || parts.length > 8 || parsed.some((p) => p === null || p < 100)) {
      setThresholdError(t('settings.thresholdsInvalid'));
      return;
    }
    setThresholdError(null);
    const normalized = normalizeThresholds(parsed as number[]);
    setThresholds(normalized.map(bpsToPercentString).join(', '));
    run(() => actions.updateSettings({ alertThresholdsBps: normalized }));
  };

  const saveCurrency = () => {
    const code = currency.trim().toUpperCase();
    try {
      new Intl.NumberFormat('en', { style: 'currency', currency: code });
      if (!/^[A-Z]{3}$/.test(code)) throw new Error('bad');
    } catch {
      setCurrencyError(t('onboarding.currencyInvalid'));
      return;
    }
    setCurrencyError(null);
    setCurrency(code);
    run(() => actions.updateSettings({ currency: code }));
  };

  return (
    <Screen testID="settings-screen">
      <Button
        variant="secondary"
        icon="pin"
        label={t('settings.stores')}
        onPress={() => router.push('/settings/stores')}
      />
      <Button
        testID="settings-account"
        variant="secondary"
        icon="cloud"
        label={account ? t('settings.accountSignedIn') : t('settings.account')}
        onPress={() => router.push('/account')}
      />

      <Card>
        <Field
          label={t('settings.currency')}
          hint={t('onboarding.currencyHint')}
          value={currency}
          onChangeText={setCurrency}
          onEndEditing={saveCurrency}
          autoCapitalize="characters"
          maxLength={3}
          error={currencyError}
        />
        <Button
          testID="settings-appearance"
          variant="secondary"
          icon="palette"
          label={t('appearance.title')}
          onPress={() => router.push('/appearance')}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Tile name="scale" color={colors.accent.teal} size={30} />
          <AppText variant="label">{t('settings.weightUnit')}</AppText>
        </View>
        <Segmented<WeightUnit>
          accessibilityLabel={t('settings.weightUnit')}
          value={settings.weightUnit}
          onChange={(weightUnit) => run(() => actions.updateSettings({ weightUnit }))}
          options={(['kg', 'g', 'lb', 'oz'] as const).map((u) => ({ value: u, label: u }))}
        />
        <ToggleRow
          label={t('settings.haptics')}
          value={settings.hapticsEnabled}
          onChange={(hapticsEnabled) => run(() => actions.updateSettings({ hapticsEnabled }))}
        />
        {actions.budgetNotificationSupported() ? (
          <ToggleRow
            testID="settings-budget-notification"
            label={t('settings.budgetNotification')}
            hint={t('settings.budgetNotificationHint')}
            value={settings.budgetNotification}
            onChange={(on) => run(() => actions.setBudgetNotification(on))}
          />
        ) : null}
        {actions.levelNotificationSupported() ? (
          <ToggleRow
            testID="settings-level-notification"
            label={t('settings.levelNotification')}
            hint={t('settings.levelNotificationHint')}
            value={settings.levelUpNotification}
            onChange={(on) => run(() => actions.setLevelUpNotification(on))}
          />
        ) : null}
        <ToggleRow
          testID="settings-keep-receipts"
          label={t('settings.keepReceipts')}
          hint={t('settings.keepReceiptsHint')}
          value={settings.keepReceiptPhotos}
          onChange={(keepReceiptPhotos) => run(() => actions.updateSettings({ keepReceiptPhotos }))}
        />
      </Card>

      <Card>
        <Field
          label={t('settings.thresholds')}
          hint={t('settings.thresholdsHint')}
          value={thresholds}
          onChangeText={setThresholds}
          onEndEditing={saveThresholds}
          keyboardType="numbers-and-punctuation"
          error={thresholdError}
        />
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Tile name="cloud" color={colors.accent.blue} size={34} />
          <AppText variant="heading" accessibilityRole="header">
            {t('settings.data')}
          </AppText>
        </View>
        <Button
          variant="secondary"
          icon="download"
          label={t('settings.exportCsv')}
          onPress={() => run(actions.exportCsv)}
        />
        <Button
          variant="secondary"
          icon="cloud"
          label={t('settings.exportBackup')}
          onPress={() => run(actions.exportBackup)}
        />
        <Button
          variant="secondary"
          icon="upload"
          label={t('settings.importBackup')}
          onPress={() =>
            Alert.alert(t('settings.importBackup'), t('settings.importConfirm'), [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('common.confirm'),
                style: 'destructive',
                onPress: () =>
                  run(async () => {
                    if (await actions.importBackup()) Alert.alert(t('settings.importDone'));
                  }),
              },
            ])
          }
        />
        <Button
          variant="danger"
          icon="trash"
          label={t('settings.reset')}
          onPress={() => setResetOpen(true)}
        />
      </Card>

      <Modal
        visible={resetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setResetOpen(false)}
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
            <AppText variant="heading">{t('settings.resetTitle')}</AppText>
            <AppText>{t('settings.resetBody')}</AppText>
            <Field
              testID="reset-confirm-input"
              label={t('settings.resetWord')}
              value={resetText}
              onChangeText={setResetText}
              autoCapitalize="characters"
            />
            <Row>
              <Button
                variant="secondary"
                label={t('common.cancel')}
                style={{ flex: 1 }}
                onPress={() => {
                  setResetText('');
                  setResetOpen(false);
                }}
              />
              <Button
                variant="danger"
                label={t('common.delete')}
                style={{ flex: 1 }}
                disabled={resetText.trim() !== t('settings.resetWord')}
                onPress={() =>
                  run(async () => {
                    await actions.resetAllData();
                    setResetOpen(false);
                    setResetText('');
                    router.dismissTo('/');
                  })
                }
              />
            </Row>
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}
