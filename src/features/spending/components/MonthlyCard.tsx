import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { useMoney } from '@/shared/hooks/useMoney';
import { Icon, Tile } from '@/shared/ui/icons';
import { AppText, ProgressBar } from '@/shared/ui/primitives';
import { radius, spacing, useTheme } from '@/shared/ui/theme';

import { useMonthlyBudget } from '../hooks/useSpending';

/** F7 on the dashboard: "₱6,200 of ₱8,000 this month". Hidden when no monthly budget is set. */
export function MonthlyCard() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const money = useMoney();
  const status = useMonthlyBudget().data?.status;
  if (!status) return null;
  const over = status.remainingMinor < 0;
  const color = over
    ? colors.level.over
    : status.usageBps >= 9000
      ? colors.level.warning
      : colors.level.ok;
  const label = t('monthly.spentOf', {
    spent: money(status.spentMinor),
    cap: money(status.capMinor),
  });
  return (
    <Pressable
      testID="monthly-card"
      onPress={() => router.push('/monthly')}
      accessibilityRole="button"
      accessibilityLabel={`${t('monthly.title')}. ${label}`}
      style={{
        gap: spacing.sm,
        padding: spacing.lg,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderBottomWidth: 5,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Tile name="calendar" color={colors.accent.blue} size={40} />
        <View style={{ flex: 1 }}>
          <AppText variant="caption" muted>
            {t('monthly.thisMonth')}
          </AppText>
          <AppText variant="heading" color={over ? colors.negative : colors.text}>
            {over
              ? t('monthly.over', { amount: money(-status.remainingMinor) })
              : t('monthly.left', { amount: money(status.remainingMinor) })}
          </AppText>
        </View>
        <Icon name="chev" size={20} color={colors.textMuted} />
      </View>
      <ProgressBar
        valueBps={Math.min(status.usageBps, 10_000)}
        color={color}
        height={14}
        accessibilityLabel={label}
      />
      <AppText variant="caption" muted>
        {label}
      </AppText>
    </Pressable>
  );
}
