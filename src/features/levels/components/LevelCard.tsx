import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { useMoney } from '@/shared/hooks/useMoney';
import { useSettings } from '@/shared/state/settingsStore';
import { AppText, ProgressBar } from '@/shared/ui/primitives';
import { radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { levelStanding } from '../thresholds';

export interface LevelCardProps {
  peakMinor: number;
  /** One-line version, used while a run is in progress. */
  compact?: boolean;
  onPress: () => void;
}

/** The user's level on the dashboard. Tapping opens the Levels screen. */
export function LevelCard({ peakMinor, compact, onPress }: LevelCardProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney();
  const { currency, levelScale } = useSettings();
  const s = levelStanding(peakMinor, currency, levelScale);

  const name = t(`levels.names.${s.def.nameKey}`);
  const title = t('levels.card', { level: s.level, name });
  const nextName = s.nextDef ? t(`levels.names.${s.nextDef.nameKey}`) : null;
  const amount = money(s.toNextMinor);

  const detail = nextName
    ? t('levels.toNext', {
        amount,
        unlocks: t(`levels.unlockPhrase.${s.nextDef?.level}`),
      })
    : t('levels.maxed');

  const containerStyle = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: compact ? radius.md : radius.lg,
    minHeight: TOUCH,
  };

  if (compact) {
    const line = nextName
      ? t('levels.compact', { level: s.level, name, amount, next: nextName })
      : t('levels.compactMax', { level: s.level, name });
    return (
      <Pressable
        testID="level-card"
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={line}
        accessibilityHint={t('levels.a11yOpen')}
        style={[
          containerStyle,
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.sm,
          },
        ]}
      >
        <AppText variant="label" style={{ flex: 1 }} numberOfLines={2}>
          {line}
        </AppText>
        <AppText variant="heading" muted>
          ›
        </AppText>
      </Pressable>
    );
  }

  return (
    <Pressable
      testID="level-card"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      accessibilityHint={t('levels.a11yOpen')}
      style={[containerStyle, { padding: spacing.lg, gap: spacing.sm }]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          {title}
        </AppText>
        {nextName ? (
          <AppText variant="caption" muted>
            {t('levels.next', { name: nextName })}
          </AppText>
        ) : null}
        <AppText variant="heading" muted>
          ›
        </AppText>
      </View>
      {nextName ? (
        <ProgressBar
          valueBps={s.progressBps}
          color={colors.primary}
          accessibilityLabel={t('levels.progressA11y', { name: nextName })}
        />
      ) : null}
      <AppText testID="level-detail" variant="caption" muted>
        {detail}
      </AppText>
    </Pressable>
  );
}
