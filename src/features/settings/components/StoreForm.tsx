import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { bpsToPercentString, parsePercentBps } from '@/domain/money';
import { Field, ToggleRow } from '@/shared/ui/primitives';
import { spacing } from '@/shared/ui/theme';

export interface StoreFormValue {
  name: string;
  taxRateBps: number;
  taxIncluded: boolean;
}

/** Controlled store form. `onValid` receives a value only when it validates. */
export function useStoreForm(initial: StoreFormValue) {
  const [name, setName] = useState(initial.name);
  const [rate, setRate] = useState(bpsToPercentString(initial.taxRateBps));
  const [taxIncluded, setTaxIncluded] = useState(initial.taxIncluded);
  const [submitted, setSubmitted] = useState(false);
  const bps = parsePercentBps(rate);
  const nameError = name.trim() === '' ? 'errors.storeNameRequired' : null;
  const rateError = bps === null ? 'errors.taxRateInvalid' : null;
  return {
    fields: { name, setName, rate, setRate, taxIncluded, setTaxIncluded },
    errors: submitted ? { name: nameError, rate: rateError } : { name: null, rate: null },
    submit(): StoreFormValue | null {
      setSubmitted(true);
      if (nameError || rateError || bps === null) return null;
      return { name: name.trim(), taxRateBps: bps, taxIncluded };
    },
  };
}

export function StoreForm({ form }: { form: ReturnType<typeof useStoreForm> }) {
  const { t } = useTranslation();
  const { fields, errors } = form;
  return (
    <View style={{ gap: spacing.lg }}>
      <Field
        testID="store-name"
        label={t('store.name')}
        placeholder={t('store.namePlaceholder')}
        value={fields.name}
        onChangeText={fields.setName}
        error={errors.name ? t(errors.name) : null}
        autoCapitalize="words"
      />
      <Field
        testID="store-tax"
        label={t('store.taxRate')}
        value={fields.rate}
        onChangeText={fields.setRate}
        keyboardType="decimal-pad"
        error={errors.rate ? t(errors.rate) : null}
      />
      <ToggleRow
        testID="store-tax-included"
        label={t('store.taxIncluded')}
        hint={t('store.taxIncludedHint')}
        value={fields.taxIncluded}
        onChange={fields.setTaxIncluded}
      />
    </View>
  );
}
