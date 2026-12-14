import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import type { UnitPrice } from '@/domain/unitPrice';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { useMoney } from '@/shared/hooks/useMoney';

import {
  getPackSizeText,
  getProductPrices,
  searchPricedProducts,
  setPackSize,
} from '../services/priceService';

export function useProductPrices(productId: string) {
  return useAsyncData(() => getProductPrices(productId), [productId]);
}

export function usePricedProducts(query: string) {
  return useAsyncData(() => searchPricedProducts(query), [query]);
}

/** The product's pack size as text; '' when there's none or `enabled` is false. */
export function usePackSizeText(productId: string | null, enabled: boolean) {
  return useAsyncData(
    () => (productId && enabled ? getPackSizeText(productId) : Promise.resolve('')),
    [productId, enabled],
  );
}

export const priceActions = { setPackSize };

/** Formats a unit price: "₱7.30 / pc", "₱38.50 / 100 g". */
export function useUnitPriceLabel(currency?: string) {
  const { t } = useTranslation();
  const money = useMoney(currency);
  return useCallback(
    (u: UnitPrice) =>
      t('unitPrice.label', { amount: money(u.amountMinor), per: t(`unitPrice.per.${u.per}`) }),
    [money, t],
  );
}
