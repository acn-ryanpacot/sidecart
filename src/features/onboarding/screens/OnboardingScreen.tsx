import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';

import { CURRENCY_THRESHOLDS } from '@/features/levels/levels.config';
import { StoreForm, useStoreForm } from '@/features/settings/components/StoreForm';
import { useSettingsActions } from '@/features/settings/hooks/useSettingsActions';
import { errorCode } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import { useSettings } from '@/shared/state/settingsStore';
import { Coin, LevelShield, Star } from '@/shared/ui/icons';
import { AppText, Button, Field, Hero, Pill } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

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
  const { colors } = useTheme();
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
  const totalSteps = needsScale ? 3 : 2;

  /** Blue band at the top of each step: step counter, title and optional subtitle. */
  const band = (n: number, title: string, sub?: string, art?: ReactNode) => (
    <Hero style={{ paddingTop: spacing.xl, gap: spacing.md }}>
      <Pill label={t('onboarding.stepOf', { n, total: totalSteps })} tone="gold" icon="flag" />
      {art}
      <AppText variant="title" color={colors.onHero} accessibilityRole="header">
        {title}
      </AppText>
      {sub ? <AppText color={colors.heroMuted}>{sub}</AppText> : null}
    </Hero>
  );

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
        {band(
          1,
          t('onboarding.welcomeTitle'),
          t('app.tagline'),
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
            <LevelShield level={1} size={56} tone="gold" />
            <Coin size={34} />
            <Star size={26} />
          </View>,
        )}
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
              variant={needsScale ? 'primary' : 'go'}
              icon={needsScale ? undefined : 'flag'}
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
        {band(2, t('onboarding.storeTitle'), t('onboarding.storeBody'))}
        <StoreForm form={storeForm} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <>
          <Button
            variant="go"
            icon="flag"
            label={t('onboarding.start')}
            loading={busy}
            onPress={() => void finish()}
          />
          <Button variant="ghost" label={t('common.back')} onPress={() => setStep('store')} />
        </>
      }
    >
      {band(3, t('onboarding.scaleTitle'))}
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
