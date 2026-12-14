import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import type { PricePoint } from '@/domain/priceHistory';
import { formatDate } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { deviceTimeZone } from '@/shared/lib/clock';
import { useSettings } from '@/shared/state/settingsStore';
import { AppText } from '@/shared/ui/primitives';
import { spacing, useTheme } from '@/shared/ui/theme';

const HEIGHT = 140;
const PAD = 8;
/** At most this many store lines; the store list below the chart has every store. */
export const MAX_CHART_STORES = 4;

/**
 * Store line colours in fixed order (validated for colour-blind separation in
 * light and dark). Colour follows the store, never its rank.
 */
const STORE_COLORS = {
  light: ['#3550E6', '#10A5B3', '#FF7A21', '#D63C8C'],
  dark: ['#6B7FF0', '#10A5B3', '#EE6F1A', '#D63C8C'],
} as const;

export function storeColor(index: number, dark: boolean): string {
  const set = dark ? STORE_COLORS.dark : STORE_COLORS.light;
  return set[index % set.length] ?? set[0];
}

/**
 * Price over time, one line per store (2px, ≥8px markers). A legend names
 * the stores; tapping the plot reads out the nearest price.
 */
export function PriceChart({
  points,
  storeOrder,
  storeNames,
}: {
  points: PricePoint[];
  /** Store ids in colour order (first seen first). */
  storeOrder: string[];
  storeNames: Record<string, string>;
}) {
  const { t } = useTranslation();
  const { colors, dark } = useTheme();
  const money = useMoney();
  const { locale } = useSettings();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const charted = storeOrder.slice(0, MAX_CHART_STORES);
  const shown = useMemo(() => points.filter((p) => charted.includes(p.storeId)), [points, charted]);

  const geo = useMemo(() => {
    if (shown.length === 0 || width === 0) return null;
    const values = shown.map((p) => p.priceMinor);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = Math.max(1, Math.round((max - min) * 0.15)) || 1;
    const lo = Math.max(0, min - pad);
    const span = max + pad - lo || 1;
    const t0 = shown[0]?.observedAt ?? 0;
    const t1 = shown[shown.length - 1]?.observedAt ?? 1;
    const tSpan = t1 - t0 || 1;
    const x = (ms: number) =>
      t1 === t0 ? width / 2 : PAD + ((ms - t0) / tSpan) * (width - PAD * 2);
    const y = (v: number) => PAD + (1 - (v - lo) / span) * (HEIGHT - PAD * 2);
    const xy = shown.map((p) => ({ p, x: x(p.observedAt), y: y(p.priceMinor) }));
    const lines = charted.map((storeId) => {
      const own = xy.filter((q) => q.p.storeId === storeId);
      return {
        storeId,
        d: own.map((q, i) => `${i === 0 ? 'M' : 'L'}${q.x},${q.y}`).join(' '),
      };
    });
    return { xy, lines, gridY: [y(min), y(max)] };
  }, [shown, width, charted]);

  const onPress = (e: GestureResponderEvent) => {
    if (!geo) return;
    const fx = e.nativeEvent.locationX;
    let best = 0;
    geo.xy.forEach((q, i) => {
      if (Math.abs(q.x - fx) < Math.abs((geo.xy[best]?.x ?? 0) - fx)) best = i;
    });
    setSelected(best);
  };

  const pick = selected !== null ? shown[selected] : shown[shown.length - 1];
  const tz = deviceTimeZone();
  const first = shown[0];
  const last = shown[shown.length - 1];
  const summary =
    first && last
      ? t('prices.chartA11y', {
          count: shown.length,
          from: money(first.priceMinor),
          to: money(last.priceMinor),
        })
      : '';

  return (
    <View style={{ gap: spacing.sm }}>
      {pick ? (
        <AppText testID="price-readout" variant="caption" muted accessibilityLiveRegion="polite">
          {t('prices.readout', {
            price: money(pick.priceMinor),
            store: storeNames[pick.storeId] ?? '',
            date: formatDate(pick.observedAt, tz, locale),
          })}
        </AppText>
      ) : null}
      <Pressable
        testID="price-chart"
        onPress={onPress}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityRole="image"
        accessibilityLabel={summary}
        style={{ height: HEIGHT }}
      >
        {geo ? (
          <Svg width={width} height={HEIGHT}>
            {geo.gridY.map((gy, i) => (
              <Line
                key={i}
                x1={0}
                x2={width}
                y1={gy}
                y2={gy}
                stroke={colors.border}
                strokeWidth={1}
                strokeDasharray="4 4"
              />
            ))}
            {geo.lines.map((l, i) =>
              l.d.includes('L') ? (
                <Path
                  key={l.storeId}
                  d={l.d}
                  stroke={storeColor(i, dark)}
                  strokeWidth={2}
                  fill="none"
                  strokeLinejoin="round"
                />
              ) : null,
            )}
            {geo.xy.map((q, i) => (
              <Circle
                key={i}
                cx={q.x}
                cy={q.y}
                r={i === selected ? 6 : 4}
                fill={storeColor(charted.indexOf(q.p.storeId), dark)}
                stroke={colors.surface}
                strokeWidth={2}
              />
            ))}
          </Svg>
        ) : null}
      </Pressable>
      {charted.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {charted.map((id, i) => (
            <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  backgroundColor: storeColor(i, dark),
                }}
              />
              <AppText variant="caption">{storeNames[id] ?? ''}</AppText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
