import { useRouter } from 'expo-router';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { bpsToPercentString } from '@/domain/money';
import { Icon, storeColorKey, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Divider, Pill } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { useStores } from '../hooks/useSettingsActions';

export default function StoresScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { data } = useStores();

  return (
    <Screen
      footer={
        <Button
          icon="plus"
          label={t('store.addStore')}
          onPress={() => router.push('/settings/store')}
        />
      }
    >
      <Card>
        {(data ?? []).map((s, i) => (
          <Fragment key={s.id}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              onPress={() =>
                router.push({ pathname: '/settings/store', params: { storeId: s.id } })
              }
              accessibilityRole="button"
              accessibilityLabel={`${s.name}, ${bpsToPercentString(s.taxRateBps)}%`}
              style={{
                minHeight: TOUCH + 8,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
              }}
            >
              <Tile name="pin" color={colors.accent[storeColorKey(s.name)]} size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <AppText variant="label" style={{ flexShrink: 1 }}>
                    {s.name}
                  </AppText>
                  {s.isDefault ? (
                    <Pill label={t('store.default')} tone="gold" icon="crown" />
                  ) : null}
                </View>
                <AppText variant="caption" color={colors.textMuted}>
                  {bpsToPercentString(s.taxRateBps)}% ·{' '}
                  {s.taxIncluded ? t('store.taxIncluded') : t('item.taxable')}
                </AppText>
              </View>
              <Icon name="chev" size={20} color={colors.textMuted} />
            </Pressable>
          </Fragment>
        ))}
      </Card>
    </Screen>
  );
}
