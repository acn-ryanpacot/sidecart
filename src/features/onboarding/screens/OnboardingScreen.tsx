import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { CURRENCY_THRESHOLDS } from '@/features/levels/levels.config';
import { StoreForm, useStoreForm } from '@/features/settings/components/StoreForm';
import { useSettingsActions } from '@/features/settings/hooks/useSettingsActions';
import { errorCode } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import { useSettings } from '@/shared/state/settingsStore';
import { AppText, Button, Field } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';

function isValidCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: code });
    return true;
  } catch {
    return false;
  }
}

/** First launch: currency → first store and tax → level pacing (B4) when needed. */
export default function OnboardingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const settings = useSettings();
  const actions = useSettingsActions();
  const [step, setStep] = useState<'currency' | 'store' | 'scale'>('currency');
  const [currency, setCurrency] = useState(settings.currency);
  const [currencyError, setCurrencyError] = useState(false);
  const [scale, setScale] = useState('1');
  const [busy, setBusy] = useState(false);
  const isPhp = currency === 'PHP';
  const storeForm = useStoreForm({ name: '', taxRateBps: isPhp ? 1200 : 0, taxIncluded: isPhp });
  const needsScale = !(currency in CURRENCY_THRESHOLDS) && currency !== 'USD';

  const finish = async () => {
    const store = storeForm.submit();
    if (!store) {
      setStep('store');
      return;
    }
    const levelScale = Math.max(1, Math.round(Number(scale) || 1));
    setBusy(true);
    try {
      await actions.createStore(store);
      await actions.updateSettings({ currency, levelScale, onboarded: true });
      router.replace('/');
    } catch (e) {
      logger.error('Onboarding failed', e);
      Alert.alert(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(false);
    }
  };

  if (step === 'currency') {
    return (
      <Screen
        testID="onboarding-currency"
        footer={
          <Button
            testID="onboarding-next"
            label={t('common.next')}
            onPress={() => {
              const code = currency.trim().toUpperCase();
              if (!isValidCurrency(code)) {
                setCurrencyError(true);
                return;
              }
              setCurrency(code);
              setCurrencyError(false);
              if (code === 'PHP') {
                storeForm.fields.setRate('12');
                storeForm.fields.setTaxIncluded(true);
              }
              setStep('store');
            }}
          />
        }
      >
        <AppText variant="title" accessibilityRole="header">
          {t('onboarding.welcomeTitle')}
        </AppText>
        <AppText variant="heading" muted>
          {t('app.tagline')}
        </AppText>
        <AppText>{t('onboarding.welcomeBody')}</AppText>
        <Field
          testID="onboarding-currency-input"
          label={t('onboarding.currencyLabel')}
          hint={t('onboarding.currencyHint')}
          value={currency}
          onChangeText={setCurrency}
          autoCapitalize="characters"
          maxLength={3}
          error={currencyError ? t('onboarding.currencyInvalid') : null}
        />
      </Screen>
    );
  }

  if (step === 'store') {
    return (
      <Screen
        testID="onboarding-store"
        footer={
          <>
            <Button
              testID="onboarding-finish"
              label={needsScale ? t('common.next') : t('onboarding.start')}
              loading={busy}
              onPress={() => {
                if (!storeForm.submit()) return;
                if (needsScale) setStep('scale');
                else void finish();
              }}
            />
            <Button variant="ghost" label={t('common.back')} onPress={() => setStep('currency')} />
          </>
        }
      >
        <AppText variant="title" accessibilityRole="header">
          {t('onboarding.storeTitle')}
        </AppText>
        <AppText muted>{t('onboarding.storeBody')}</AppText>
        <StoreForm form={storeForm} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <>
          <Button label={t('onboarding.start')} loading={busy} onPress={() => void finish()} />
          <Button variant="ghost" label={t('common.back')} onPress={() => setStep('store')} />
        </>
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('onboarding.scaleTitle')}
      </AppText>
      <AppText>{t('onboarding.scaleBody', { currency })}</AppText>
      <Field
        label={t('onboarding.scaleLabel', { currency })}
        value={scale}
        onChangeText={setScale}
        keyboardType="number-pad"
      />
    </Screen>
  );
}
