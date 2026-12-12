import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { BudgetLevel } from '@/domain/budget';
import type { RunTotals } from '@/domain/totals';
import { formatBps } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { AppText, ProgressBar } from '@/shared/ui/primitives';
import { spacing, useTheme } from '@/shared/ui/theme';

const ICONS: Record<BudgetLevel, string> = {
  ok: '✓',
  caution: '!',
  warning: '!!',
  limit: '■',
  over: '✕',
};

/** Sticky header: remaining budget, usage bar with icon + text (never colour alone), totals. */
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
  return (
    <View
      style={[styles.root, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}
    >
      <AppText variant="label" muted>
        {over ? t('run.overBudget') : t('run.remaining')}
      </AppText>
      <AppText
        testID="remaining-budget"
        variant="display"
        color={over ? colors.negative : colors.text}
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
      <AppText variant="caption" muted>
        {t('run.budgetLine', { budget: money(budgetMinor) })}
      </AppText>
      <ProgressBar
        valueBps={usageBps}
        color={levelColor}
        accessibilityLabel={`${usedText}, ${t(`level.${level}`)}`}
      />
      <View style={styles.statusRow}>
        <AppText testID="budget-level" variant="label" color={levelColor}>
          {ICONS[level]} {t(`level.${level}`)}
        </AppText>
        <AppText variant="caption" muted>
          {usedText}
        </AppText>
      </View>
      <AppText testID="totals-line" variant="caption" muted>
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
    padding: spacing.lg,
    gap: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
