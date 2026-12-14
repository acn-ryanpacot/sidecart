import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import type { SpendingPeriod } from '@/domain/spending';
import { FeatureGate } from '@/features/levels/components/FeatureGate';
import { useCategories } from '@/features/run/hooks/useCategories';
import { formatMonth } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { useSettings } from '@/shared/state/settingsStore';
import { CATEGORY_LOOK, Icon, Tile } from '@/shared/ui/icons';
import { AppText, Card, Pill, Segmented } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, useTheme } from '@/shared/ui/theme';

import { useCategorySpending } from '../hooks/useSpending';

export default function SpendingScreen() {
  return (
    <FeatureGate feature="categorySpending">
      <Spending />
    </FeatureGate>
  );
}

/**
 * Level 4: where the money went. Horizontal bars (one hue; the category name
 * and icon carry identity) are easier to compare than a donut's slices.
 */
function Spending() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney();
  const { locale } = useSettings();
  const categories = useCategories();
  const [period, setPeriod] = useState<SpendingPeriod>('month');
  const { data } = useCategorySpending(period);

  const categoryFor = (id: string | null) => {
    const c = id ? categories.data?.find((x) => x.id === id) : undefined;
    const slug = c?.slug ?? 'other';
    return {
      name: c ? (c.slug ? t(`categories.${c.slug}`) : c.name) : t('spending.other'),
      look: CATEGORY_LOOK[slug] ??
        CATEGORY_LOOK.other ?? { icon: 'pkg' as const, color: 'grey' as const },
    };
  };

  const heading =
    !data || data.period === 'all'
      ? t('spending.allTime')
      : data.period === 'month' && data.from
        ? formatMonth(data.from.slice(0, 7), locale)
        : t('spending.last3');
  // "Other" is listed last even when it's the largest, so scale bars to the biggest row.
  const top = Math.max(0, ...(data?.current.rows.map((r) => r.totalMinor) ?? []));

  return (
    <Screen testID="spending-screen">
      <Segmented<SpendingPeriod>
        accessibilityLabel={t('spending.period')}
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'month', label: t('spending.month') },
          { value: 'quarter', label: t('spending.quarter') },
          { value: 'all', label: t('spending.all') },
        ]}
      />
      {!data ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          <Card>
            <AppText variant="caption" muted>
              {heading}
            </AppText>
            <AppText testID="spending-total" variant="title">
              {money(data.current.totalMinor)}
            </AppText>
            {data.changeBps !== null ? (
              <Pill
                testID="spending-change"
                tone={data.changeBps > 0 ? 'orange' : 'green'}
                icon="trend"
                label={t(data.changeBps > 0 ? 'spending.up' : 'spending.down', {
                  pct: `${Math.round(Math.abs(data.changeBps) / 100)}%`,
                })}
              />
            ) : data.period !== 'all' ? (
              <AppText variant="caption" muted>
                {t('spending.noPrevious')}
              </AppText>
            ) : null}
          </Card>

          {data.current.rows.length === 0 ? (
            <AppText muted>{t('spending.empty')}</AppText>
          ) : (
            <Card style={{ gap: spacing.md }}>
              {data.current.rows.map((row) => {
                const c = categoryFor(row.categoryId);
                const pct =
                  row.shareBps > 0 && row.shareBps < 50
                    ? '<1%'
                    : `${Math.round(row.shareBps / 100)}%`;
                return (
                  <View
                    key={row.categoryId ?? 'other'}
                    testID={`spending-row-${row.categoryId ?? 'other'}`}
                    accessible
                    accessibilityLabel={t('spending.rowA11y', {
                      name: c.name,
                      amount: money(row.totalMinor),
                      pct,
                    })}
                    style={{ gap: 4 }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                      <Tile name={c.look.icon} color={colors.accent[c.look.color]} size={28} />
                      <AppText variant="label" style={{ flex: 1 }}>
                        {c.name}
                      </AppText>
                      <AppText variant="label">{money(row.totalMinor)}</AppText>
                      <AppText variant="caption" muted style={{ width: 44, textAlign: 'right' }}>
                        {pct}
                      </AppText>
                    </View>
                    <View
                      style={{
                        height: 10,
                        borderRadius: radius.pill,
                        backgroundColor: colors.track,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          width: `${top > 0 ? Math.max(2, (row.totalMinor / top) * 100) : 0}%`,
                          height: '100%',
                          borderRadius: radius.pill,
                          backgroundColor: colors.primary,
                        }}
                      />
                    </View>
                  </View>
                );
              })}
              {data.current.couponsMinor > 0 ? (
                <View
                  testID="spending-coupons"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
                >
                  <Icon name="ticket" size={22} color={colors.positive} />
                  <AppText variant="label" style={{ flex: 1 }}>
                    {t('spending.coupons')}
                  </AppText>
                  <AppText variant="label" color={colors.positive}>
                    −{money(data.current.couponsMinor)}
                  </AppText>
                </View>
              ) : null}
            </Card>
          )}
          <AppText variant="caption" muted>
            {t('spending.note')}
          </AppText>
        </>
      )}
    </Screen>
  );
}
