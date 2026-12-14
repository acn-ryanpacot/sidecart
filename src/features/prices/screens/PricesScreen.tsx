import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { FeatureGate } from '@/features/levels/components/FeatureGate';
import { formatDate } from '@/shared/format';
import { deviceTimeZone } from '@/shared/lib/clock';
import { useSettings } from '@/shared/state/settingsStore';
import { Icon } from '@/shared/ui/icons';
import { AppText, Field } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { usePricedProducts } from '../hooks/usePrices';

export default function PricesScreen() {
  return (
    <FeatureGate feature="priceHistory">
      <Prices />
    </FeatureGate>
  );
}

/** Level 3: find a product you've bought to see its price history. */
function Prices() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { locale } = useSettings();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQuery(text), 200);
    return () => clearTimeout(id);
  }, [text]);
  const products = usePricedProducts(query);
  const tz = deviceTimeZone();

  return (
    <Screen testID="prices-screen">
      <AppText muted>{t('prices.intro')}</AppText>
      <Field
        testID="prices-search"
        label={t('prices.search')}
        value={text}
        onChangeText={setText}
        autoCapitalize="none"
      />
      {!products.data ? (
        <ActivityIndicator color={colors.primary} />
      ) : products.data.length === 0 ? (
        <AppText muted>{query ? t('prices.noMatch') : t('prices.empty')}</AppText>
      ) : (
        products.data.map((p) => (
          <Pressable
            key={p.id}
            testID={`priced-${p.name}`}
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/prices/[productId]', params: { productId: p.id } })
            }
            style={{
              minHeight: TOUCH + 8,
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              padding: spacing.md,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderWidth: 2,
              borderBottomWidth: 4,
              borderRadius: radius.lg,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="label">{p.name}</AppText>
              <AppText variant="caption" muted>
                {t('prices.seen', { count: p.count, date: formatDate(p.lastSeen, tz, locale) })}
              </AppText>
            </View>
            <Icon name="chev" size={20} color={colors.textMuted} />
          </Pressable>
        ))
      )}
    </Screen>
  );
}
