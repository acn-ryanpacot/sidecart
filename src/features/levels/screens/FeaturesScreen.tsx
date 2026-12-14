import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { Icon, LevelShield, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Pill } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { FEATURES, type FeatureEntry } from '../features';
import { featureAccess, useEngagement } from '../hooks/useEngagement';

/** Every tool with its lock status. Locked rows open a preview of what they unlock. */
export default function FeaturesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const money = useMoney();
  const { data, error, loading, reload } = useEngagement();

  if (!data) {
    return (
      <Screen>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Card>
            <AppText>{t(`errors.${errorCode(error)}`)}</AppText>
            <Button label={t('common.retry')} onPress={reload} />
          </Card>
        )}
      </Screen>
    );
  }

  const rows = FEATURES.map((f) => ({ f, access: featureAccess(f.id, data) }));
  const unlocked = rows.filter((r) => r.access.unlocked);
  const locked = rows.filter((r) => !r.access.unlocked);
  const earned = data.badges.filter((b) => b.earned).length;

  const open = (f: FeatureEntry, isUnlocked: boolean) => {
    if (isUnlocked && f.route) router.push(f.route);
    else router.push({ pathname: '/feature/[id]', params: { id: f.id } });
  };

  const renderRow = ({ f, access }: (typeof rows)[number]) => {
    const name = t(`features.names.${f.id}`);
    const sub = access.unlocked
      ? f.route
        ? t(`features.sub.${f.id}`)
        : f.usedAt
          ? t(`features.usedAt.${f.usedAt}`)
          : t('features.comingSoon')
      : t('features.toGo', { amount: money(access.toGoMinor) });
    return (
      <Pressable
        key={f.id}
        testID={`feature-${f.id}`}
        onPress={() => open(f, access.unlocked)}
        accessibilityRole="button"
        accessibilityLabel={
          access.unlocked
            ? `${name}. ${sub}`
            : t('features.a11yLocked', { name, amount: money(access.toGoMinor) })
        }
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          minHeight: TOUCH + 8,
          padding: spacing.md,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderBottomWidth: pressed ? 2 : 4,
          marginTop: pressed ? 2 : 0,
          borderColor: colors.border,
          backgroundColor: access.unlocked ? colors.surface : colors.surfaceAlt,
        })}
      >
        <Tile
          name={access.unlocked ? f.icon : 'lock'}
          color={access.unlocked ? colors.accent[f.color] : colors.borderStrong}
          size={40}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="label" muted={!access.unlocked}>
            {name}
          </AppText>
          <AppText variant="caption" muted>
            {sub}
          </AppText>
        </View>
        {access.unlocked ? (
          <Icon name="chev" size={20} color={colors.textMuted} />
        ) : (
          <Pill label={t('features.levelBadge', { level: access.level })} tone="grey" />
        )}
      </Pressable>
    );
  };

  return (
    <Screen testID="features">
      <Pressable
        testID="feature-levels"
        onPress={() => router.push('/levels')}
        accessibilityRole="button"
        accessibilityLabel={`${t('features.levelsAndBadges')}. ${t('features.levelsAndBadgesSub', {
          level: data.standing.level,
          earned,
          total: data.badges.length,
        })}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          minHeight: TOUCH + 8,
          padding: spacing.md,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderBottomWidth: pressed ? 2 : 5,
          marginTop: pressed ? 3 : 0,
          borderColor: colors.goldEdge,
          backgroundColor: colors.tint.gold.bg,
        })}
      >
        <LevelShield level={data.standing.level} size={40} tone="gold" />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="label">{t('features.levelsAndBadges')}</AppText>
          <AppText variant="caption" muted>
            {t('features.levelsAndBadgesSub', {
              level: data.standing.level,
              earned,
              total: data.badges.length,
            })}
          </AppText>
        </View>
        <Icon name="chev" size={20} color={colors.textMuted} />
      </Pressable>

      {unlocked.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('features.unlocked')}
          </AppText>
          {unlocked.map(renderRow)}
        </View>
      ) : null}
      {locked.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('features.locked')}
          </AppText>
          {locked.map(renderRow)}
        </View>
      ) : null}
    </Screen>
  );
}
