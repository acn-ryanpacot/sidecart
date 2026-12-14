import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { weightMilliToString } from '@/domain/lineItems';
import type { CheaperHint } from '@/domain/priceHistory';
import type { UnitPrice } from '@/domain/unitPrice';
import { useUnitPriceLabel } from '@/features/prices/hooks/usePrices';
import { formatDate } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { deviceTimeZone } from '@/shared/lib/clock';
import { useSettings } from '@/shared/state/settingsStore';
import { CATEGORY_LOOK, Icon, Tile } from '@/shared/ui/icons';
import { AppText, Pill } from '@/shared/ui/primitives';
import { radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import type { RunLine } from '../services/runService';

const FALLBACK_LOOK = { icon: 'cart', color: 'grey' } as const;

export function CartRow({
  item,
  displayName,
  categorySlug,
  currency,
  unitPrice = null,
  hint = null,
  onPress,
  onRemove,
}: {
  item: RunLine;
  displayName: string;
  /** Slug of the item's category, for its icon tile; null when uncategorised. */
  categorySlug: string | null;
  currency: string;
  /** Level 3: price per 100 g / per piece, when known. */
  unitPrice?: UnitPrice | null;
  /** Level 3: paid less at another store in the last 60 days. */
  hint?: CheaperHint | null;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney(currency);
  const unitLabel = useUnitPriceLabel(currency);
  const { locale } = useSettings();
  const hintText = hint
    ? t('prices.hint', {
        price: money(hint.priceMinor),
        store: hint.storeName,
        date: formatDate(hint.observedAt, deviceTimeZone(), locale),
      })
    : null;
  const qty =
    item.pricingMode === 'weight'
      ? t('run.quantityWeight', {
          weight: weightMilliToString(item.weightMilli ?? 0),
          unit: item.weightUnit ?? '',
        })
      : t('run.quantityEach', { qty: item.quantity });
  const discount = item.lineTotalMinor < item.grossMinor;
  const look = (categorySlug ? CATEGORY_LOOK[categorySlug] : undefined) ?? FALLBACK_LOOK;

  return (
    <ReanimatedSwipeable
      friction={2}
      rightThreshold={60}
      overshootRight={false}
      onSwipeableOpen={onRemove}
      renderRightActions={() => (
        <View style={[styles.action, { backgroundColor: colors.danger }]}>
          <Icon name="trash" size={22} color="#FFFFFF" />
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
        accessibilityLabel={[displayName, qty, money(item.lineTotalMinor), hintText]
          .filter(Boolean)
          .join(', ')}
        accessibilityActions={[{ name: 'remove', label: t('run.remove') }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'remove' && onRemove()}
        style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <Tile name={look.icon} color={colors.accent[look.color]} size={42} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="label">{displayName}</AppText>
          <AppText variant="caption" muted>
            {qty} · {money(item.unitPriceMinor)}
            {unitPrice ? ` · ${unitLabel(unitPrice)}` : ''}
          </AppText>
          {hintText ? (
            <View
              testID={`cheaper-hint-${displayName}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Icon name="tag" size={14} color={colors.tint.green.ink} />
              <AppText variant="caption" color={colors.tint.green.ink} style={{ flexShrink: 1 }}>
                {hintText}
              </AppText>
            </View>
          ) : null}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <AppText variant="heading">{money(item.lineTotalMinor)}</AppText>
          {discount ? (
            <Pill
              tone="green"
              icon="tag"
              label={t('run.discountTag', { amount: money(item.grossMinor - item.lineTotalMinor) })}
            />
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
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.md,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderRadius: radius.lg,
  },
  action: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.lg,
    marginLeft: spacing.sm,
  },
});
