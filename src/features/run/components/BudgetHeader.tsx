import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { BudgetLevel } from '@/domain/budget';
import type { RunTotals } from '@/domain/totals';
import { formatBps } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { type IconName, Tile } from '@/shared/ui/icons';
import { AppText, Pill, ProgressBar } from '@/shared/ui/primitives';
import { radius, spacing, type Tone, useTheme } from '@/shared/ui/theme';

/** Status shown with an icon and words as well as colour, never colour alone. */
const LOOK: Record<BudgetLevel, { tone: Tone; icon: IconName }> = {
  ok: { tone: 'green', icon: 'check' },
  caution: { tone: 'gold', icon: 'info' },
  warning: { tone: 'orange', icon: 'bolt' },
  limit: { tone: 'red', icon: 'flag' },
  over: { tone: 'red', icon: 'x' },
};

/** Sticky blue header: remaining budget as a health bar, status with icon + text, totals. */
export function BudgetHeader({
  budgetMinor,
  remainingMinor,
  usageBps,
  level,
  totals,
  taxIncluded,
  currency,
}: {
  budgetMinor: number;
  remainingMinor: number;
  usageBps: number;
  level: BudgetLevel;
  totals: RunTotals;
  taxIncluded: boolean;
  currency: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney(currency);
  const over = remainingMinor < 0;
  const levelColor = colors.level[level];
  const usedText = t('run.usedLabel', { pct: formatBps(Math.min(usageBps, 99_999)) });
  const look = LOOK[level];
  return (
    <View style={[styles.root, { backgroundColor: colors.hero }]}>
      <View style={styles.topRow}>
        <Tile
          name={over ? 'heartBroken' : 'heart'}
          color={over ? colors.accent.red : levelColor}
          size={48}
        />
        <View style={{ flex: 1 }}>
          <AppText variant="label" color={colors.heroMuted}>
            {over ? t('run.overBudget') : t('run.budgetLeft')}
          </AppText>
          <AppText
            testID="remaining-budget"
            variant="display"
            color={over ? colors.tint.red.bg : colors.onHero}
            adjustsFontSizeToFit
            numberOfLines={1}
            accessibilityLabel={
              over
                ? t('run.announceOver', { amount: money(-remainingMinor) })
                : t('run.announceRemaining', { amount: money(remainingMinor) })
            }
          >
            {money(remainingMinor)}
          </AppText>
        </View>
      </View>
      <ProgressBar
        valueBps={over ? 10_000 : Math.max(0, 10_000 - usageBps)}
        color={over ? colors.accent.red : levelColor}
        height={18}
        trackColor="rgba(255,255,255,0.22)"
        accessibilityLabel={`${usedText}, ${t(`level.${level}`)}`}
      />
      <View style={styles.statusRow}>
        <View testID="budget-level">
          <Pill label={t(`level.${level}`)} tone={look.tone} icon={look.icon} />
        </View>
        <AppText variant="caption" color={colors.heroMuted}>
          {usedText} · {t('run.budgetLine', { budget: money(budgetMinor) })}
        </AppText>
      </View>
      <AppText testID="totals-line" variant="caption" color={colors.heroMuted}>
        {[
          t('run.subtotal', { amount: money(totals.subtotal) }),
          totals.couponApplied > 0
            ? t('run.coupon', { amount: money(totals.couponApplied) })
            : null,
          taxIncluded
            ? t('run.taxIncluded', { amount: money(totals.tax) })
            : t('run.taxAdded', { amount: money(totals.tax) }),
          t('run.estimated', { amount: money(totals.estimatedTotal) }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
    borderBottomLeftRadius: radius.lg + 6,
    borderBottomRightRadius: radius.lg + 6,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
});
