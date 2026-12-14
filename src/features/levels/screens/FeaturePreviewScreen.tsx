import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { useMoney } from '@/shared/hooks/useMoney';
import { LevelShield, Tile } from '@/shared/ui/icons';
import { AppText, Banner, Button, Card, ProgressBar } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, useTheme } from '@/shared/ui/theme';

import { FEATURES } from '../features';
import { featureAccess, useEngagement } from '../hooks/useEngagement';
import { LEVELS } from '../levels.config';

/** What a feature does and how far away it is. Shown for locked and not-yet-built features. */
export default function FeaturePreviewScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const money = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useEngagement();
  const feature = FEATURES.find((f) => f.id === id);

  if (!feature) {
    return (
      <Screen>
        <Banner tone="red" icon="info" message={t('errors.unknown')} />
      </Screen>
    );
  }
  if (!data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  const access = featureAccess(feature.id, data);
  const name = t(`features.names.${feature.id}`);
  const levelName = t(`levels.names.${LEVELS[access.level - 1]?.nameKey ?? 'wanderer'}`);
  const progressBps =
    access.thresholdMinor > 0
      ? Math.min(10_000, Math.round((data.peakMinor / access.thresholdMinor) * 10_000))
      : 10_000;

  return (
    <Screen
      testID="feature-preview"
      footer={
        <Button testID="feature-got-it" label={t('features.gotIt')} onPress={() => router.back()} />
      }
    >
      <Stack.Screen options={{ title: name }} />
      <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md }}>
        <Tile
          name={access.unlocked ? feature.icon : 'lock'}
          color={access.unlocked ? colors.accent[feature.color] : colors.borderStrong}
          size={72}
        />
        <AppText variant="title" style={{ textAlign: 'center' }}>
          {name}
        </AppText>
      </View>
      <AppText>{t(`features.desc.${feature.id}`)}</AppText>
      <View
        accessible
        accessibilityLabel={`${t('features.sample')}: ${t(`features.sampleText.${feature.id}`)}`}
        style={{
          padding: spacing.md,
          gap: spacing.xs,
          borderRadius: radius.md,
          borderWidth: 2,
          borderStyle: 'dashed',
          borderColor: colors.borderStrong,
          backgroundColor: colors.surfaceAlt,
        }}
      >
        <AppText variant="caption" muted>
          {t('features.sample')}
        </AppText>
        <AppText variant="label">{t(`features.sampleText.${feature.id}`)}</AppText>
      </View>
      {access.unlocked ? (
        <Banner
          tone="green"
          icon="check"
          message={
            feature.usedAt ? t(`features.usedAt.${feature.usedAt}`) : t('features.comingSoon')
          }
        />
      ) : (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <LevelShield level={access.level} size={40} tone="locked" />
            <AppText variant="label" style={{ flex: 1 }}>
              {t('features.unlocksAt', { level: access.level, name: levelName })}
            </AppText>
          </View>
          <ProgressBar
            valueBps={progressBps}
            color={colors.gold}
            height={14}
            accessibilityLabel={t('features.progress', {
              amount: money(data.peakMinor),
              target: money(access.thresholdMinor),
            })}
          />
          <AppText testID="feature-to-go" variant="caption" muted>
            {t('features.toGo', { amount: money(access.toGoMinor) })}
          </AppText>
        </Card>
      )}
    </Screen>
  );
}
