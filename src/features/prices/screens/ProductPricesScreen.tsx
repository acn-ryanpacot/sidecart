import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { formatPackSize } from '@/domain/unitPrice';
import { FeatureGate } from '@/features/levels/components/FeatureGate';
import { formatDate } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { deviceTimeZone } from '@/shared/lib/clock';
import { errorCode } from '@/shared/lib/errors';
import { useSettings } from '@/shared/state/settingsStore';
import { Icon, Tile } from '@/shared/ui/icons';
import { AppText, Banner, Card, Field, Pill } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { PriceChart, storeColor, MAX_CHART_STORES } from '../components/PriceChart';
import { priceActions, useProductPrices, useUnitPriceLabel } from '../hooks/usePrices';

export default function ProductPricesScreen() {
  return (
    <FeatureGate feature="priceHistory">
      <ProductPrices />
    </FeatureGate>
  );
}

function ProductPrices() {
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const { t } = useTranslation();
  const { colors, dark } = useTheme();
  const money = useMoney();
  const unitLabel = useUnitPriceLabel();
  const { locale } = useSettings();
  const { data, error } = useProductPrices(productId);
  const [sizeText, setSizeText] = useState<string | null>(null);
  const [sizeError, setSizeError] = useState<string | null>(null);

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
  const { product, history, unitPrice } = data;
  const sizeValue = sizeText ?? (data.size ? formatPackSize(data.size) : '');
  // Colour follows the store: order stores by when they were first seen.
  const firstSeen: string[] = [];
  for (const p of history.points) if (!firstSeen.includes(p.storeId)) firstSeen.push(p.storeId);
  const names = Object.fromEntries(history.stores.map((s) => [s.storeId, s.storeName]));
  const tz = deviceTimeZone();
  const perLabel =
    history.basis?.pricingMode === 'weight'
      ? t('prices.perWeight', { unit: history.basis.weightUnit ?? '' })
      : t('prices.perEach');

  const saveSize = () => {
    if (sizeText === null) return;
    priceActions
      .setPackSize(product.id, sizeText)
      .then(() => {
        setSizeError(null);
        setSizeText(null);
      })
      .catch((e: unknown) => setSizeError(t(`errors.${errorCode(e)}`)));
  };

  return (
    <Screen testID="product-prices">
      <Stack.Screen options={{ title: product.displayName }} />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Tile name="trend" color={colors.accent.teal} size={36} />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{t('prices.overTime')}</AppText>
            <AppText variant="caption" muted>
              {perLabel}
            </AppText>
          </View>
          {unitPrice ? (
            <Pill
              testID="product-unit-price"
              tone="blue"
              icon="ruler"
              label={unitLabel(unitPrice)}
            />
          ) : null}
        </View>
        {history.points.length > 0 ? (
          <PriceChart points={history.points} storeOrder={firstSeen} storeNames={names} />
        ) : (
          <AppText muted>{t('prices.none')}</AppText>
        )}
        {firstSeen.length > MAX_CHART_STORES ? (
          <AppText variant="caption" muted>
            {t('prices.moreStores', { count: firstSeen.length - MAX_CHART_STORES })}
          </AppText>
        ) : null}
        {history.skipped > 0 ? (
          <AppText variant="caption" muted>
            {t('prices.skipped', { count: history.skipped })}
          </AppText>
        ) : null}
      </Card>

      {history.stores.map((s) => {
        const index = firstSeen.indexOf(s.storeId);
        return (
          <Card
            key={s.storeId}
            testID={`store-prices-${s.storeName}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
          >
            <Tile
              name="pin"
              color={index < MAX_CHART_STORES ? storeColor(index, dark) : colors.accent.grey}
              size={36}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="label">{s.storeName}</AppText>
              <AppText variant="caption" muted>
                {t('prices.lowHigh', { low: money(s.lowMinor), high: money(s.highMinor) })}
              </AppText>
              <AppText variant="caption" muted>
                {t('prices.latestOn', { date: formatDate(s.latestAt, tz, locale) })}
              </AppText>
            </View>
            <AppText variant="heading">{money(s.latestMinor)}</AppText>
          </Card>
        );
      })}

      {history.bestDeal ? (
        <Card
          testID="best-deal"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            backgroundColor: colors.tint.gold.bg,
          }}
        >
          <Icon name="trophy" size={24} color={colors.tint.gold.ink} />
          <AppText variant="label" color={colors.tint.gold.ink} style={{ flex: 1 }}>
            {t('prices.bestDeal', {
              store: history.bestDeal.storeName,
              amount: money(history.bestDeal.savesMinor),
            })}
          </AppText>
        </Card>
      ) : null}

      <Card>
        <Field
          testID="product-pack-size"
          label={t('item.packSize')}
          hint={t('item.packSizeHint')}
          placeholder={t('item.packSizePlaceholder')}
          value={sizeValue}
          onChangeText={(v) => {
            setSizeError(null);
            setSizeText(v);
          }}
          onEndEditing={saveSize}
          autoCapitalize="none"
          error={sizeError}
        />
      </Card>
      {product.barcode ? (
        <Banner tone="grey" icon="scan" message={t('prices.barcode', { code: product.barcode })} />
      ) : null}
    </Screen>
  );
}
