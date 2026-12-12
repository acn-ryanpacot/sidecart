import { useRouter } from 'expo-router';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { bpsToPercentString } from '@/domain/money';
import { AppText, Button, Card, Divider } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { TOUCH, useTheme } from '@/shared/ui/theme';

import { useStores } from '../hooks/useSettingsActions';

export default function StoresScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { data } = useStores();

  return (
    <Screen
      footer={<Button label={t('store.addStore')} onPress={() => router.push('/settings/store')} />}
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
              style={{ minHeight: TOUCH + 8, justifyContent: 'center' }}
            >
              <View>
                <AppText variant="label">
                  {s.name}
                  {s.isDefault ? `  · ${t('store.default')}` : ''}
                </AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  {bpsToPercentString(s.taxRateBps)}% ·{' '}
                  {s.taxIncluded ? t('store.taxIncluded') : t('item.taxable')}
                </AppText>
              </View>
            </Pressable>
          </Fragment>
        ))}
      </Card>
    </Screen>
  );
}
