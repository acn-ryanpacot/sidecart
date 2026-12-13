import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { useMoney } from '@/shared/hooks/useMoney';
import { LevelShield } from '@/shared/ui/icons';
import { AppText, Button, Card } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { useFeatureAccess } from '../hooks/useEngagement';
import type { FeatureId } from '../levels.config';

/**
 * Renders a level-gated screen only once its feature is unlocked. Opening one early
 * (an old link, a restored backup) shows what it takes instead of the screen.
 */
export function FeatureGate({ feature, children }: { feature: FeatureId; children: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const money = useMoney();
  const access = useFeatureAccess(feature);

  if (!access) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  if (access.unlocked) return <>{children}</>;
  return (
    <Screen testID="feature-locked">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <LevelShield level={access.level} size={44} tone="locked" />
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('errors.featureLocked')}
          </AppText>
        </View>
        <AppText muted>{t('features.toGo', { amount: money(access.toGoMinor) })}</AppText>
        <Button
          variant="secondary"
          label={t('features.title')}
          onPress={() => router.replace('/features')}
        />
      </Card>
    </Screen>
  );
}
