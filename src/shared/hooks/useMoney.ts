import { useCallback } from 'react';

import { formatMoney } from '../format';
import { useSettings } from '../state/settingsStore';

/** Formatter bound to the user's currency and locale. */
export function useMoney(currencyOverride?: string) {
  const { currency, locale } = useSettings();
  const cur = currencyOverride ?? currency;
  return useCallback(
    (minor: number, signDisplay?: 'auto' | 'always' | 'exceptZero') =>
      formatMoney(minor, cur, locale, { signDisplay }),
    [cur, locale],
  );
}
