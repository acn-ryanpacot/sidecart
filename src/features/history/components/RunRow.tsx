import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useHousehold } from '@/features/sync/hooks/useAccount';
import { findMember, memberName } from '@/features/sync/members';
import { formatDate } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { useSettings } from '@/shared/state/settingsStore';
import { Tile, storeColorKey } from '@/shared/ui/icons';
import { AppText, Pill } from '@/shared/ui/primitives';
import { spacing, TOUCH, useTheme } from '@/shared/ui/theme';

export interface RunRowData {
  id: string;
  storeName: string;
  status: 'active' | 'completed' | 'abandoned';
  startedAt: number;
  timeZone: string;
  currency: string;
  budgetMinor: number;
  actualTotalMinor: number | null;
  savingsMinor: number | null;
  /** Account that finished it; another member's runs say whose they are. */
  completedBy?: string | null;
}

export function RunRow({ run, onPress }: { run: RunRowData; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { locale } = useSettings();
  const money = useMoney(run.currency);
  const household = useHousehold();
  const byOther =
    household.shared && run.completedBy && run.completedBy !== household.me?.userId
      ? (memberName(findMember(household.members, run.completedBy)) ?? t('household.someone'))
      : null;
  const date = formatDate(run.startedAt, run.timeZone, locale);
  const savings = run.savingsMinor ?? 0;
  const abandoned = run.status === 'abandoned';
  const resultText = abandoned
    ? t('runRow.abandoned')
    : savings >= 0
      ? t('runRow.saved', { amount: money(savings) })
      : t('runRow.over', { amount: money(-savings) });
  const resultTone = abandoned ? 'grey' : savings >= 0 ? 'green' : 'red';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('runRow.a11y', {
        store: run.storeName,
        date,
        budget: money(run.budgetMinor),
        spent: money(run.actualTotalMinor ?? 0),
        result: resultText,
      })}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Tile
        name={abandoned ? 'x' : 'pin'}
        color={abandoned ? colors.accent.grey : colors.accent[storeColorKey(run.storeName)]}
        size={40}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label">{run.storeName}</AppText>
        {byOther ? (
          <AppText testID={`run-by-${run.id}`} variant="caption" muted>
            {t('runRow.by', { name: byOther })}
          </AppText>
        ) : null}
        <AppText variant="caption" muted>
          {date} · {t('runRow.budget', { amount: money(run.budgetMinor) })}
        </AppText>
        {!abandoned ? (
          <AppText variant="caption" muted>
            {t('runRow.spent', { amount: money(run.actualTotalMinor ?? 0) })}
          </AppText>
        ) : null}
      </View>
      <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>
        <Pill
          label={resultText}
          tone={resultTone}
          icon={abandoned ? undefined : savings >= 0 ? 'coins' : 'trend'}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: TOUCH + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
});
