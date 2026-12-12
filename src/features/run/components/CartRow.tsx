import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { weightMilliToString } from '@/domain/lineItems';
import { useMoney } from '@/shared/hooks/useMoney';
import { AppText } from '@/shared/ui/primitives';
import { spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import type { RunLine } from '../services/runService';

export function CartRow({
  item,
  displayName,
  currency,
  onPress,
  onRemove,
}: {
  item: RunLine;
  displayName: string;
  currency: string;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney(currency);
  const qty =
    item.pricingMode === 'weight'
      ? t('run.quantityWeight', {
          weight: weightMilliToString(item.weightMilli ?? 0),
          unit: item.weightUnit ?? '',
        })
      : t('run.quantityEach', { qty: item.quantity });
  const discount = item.lineTotalMinor < item.grossMinor;

  return (
    <ReanimatedSwipeable
      friction={2}
      rightThreshold={60}
      overshootRight={false}
      onSwipeableOpen={onRemove}
      renderRightActions={() => (
        <View style={[styles.action, { backgroundColor: colors.negative }]}>
          <AppText variant="label" color="#FFFFFF">
            {t('run.remove')}
          </AppText>
        </View>
      )}
    >
      <Pressable
        testID={`cart-row-${displayName}`}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${displayName}, ${qty}, ${money(item.lineTotalMinor)}`}
        accessibilityActions={[{ name: 'remove', label: t('run.remove') }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'remove' && onRemove()}
        style={[styles.row, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="label">{displayName}</AppText>
          <AppText variant="caption" muted>
            {qty} · {money(item.unitPriceMinor)}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <AppText variant="label">{money(item.lineTotalMinor)}</AppText>
          {discount ? (
            <AppText variant="caption" color={colors.positive}>
              🏷 {t('run.discountTag', { amount: money(item.grossMinor - item.lineTotalMinor) })}
            </AppText>
          ) : null}
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: TOUCH + 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  action: { justifyContent: 'center', paddingHorizontal: spacing.xl },
});
