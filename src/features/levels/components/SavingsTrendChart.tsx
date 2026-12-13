import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { formatDate } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { deviceTimeZone, now } from '@/shared/lib/clock';
import { useSettings } from '@/shared/state/settingsStore';
import { AppText, Card, Segmented } from '@/shared/ui/primitives';
import { spacing, useTheme } from '@/shared/ui/theme';

import type { SeriesPoint } from '../services/engagementService';

type Range = '90d' | 'all';
const DAY_MS = 86_400_000;
const HEIGHT = 120;
const PAD = 6;

/**
 * Total saved after each finished run, as one line with a soft area under it.
 * One series, so no legend; tapping the plot shows the run nearest the finger.
 */
export function SavingsTrendChart({ series }: { series: SeriesPoint[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney();
  const { locale } = useSettings();
  const [range, setRange] = useState<Range>('90d');
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  const points = useMemo(() => {
    if (range === 'all') return series;
    const since = now() - 90 * DAY_MS;
    return series.filter((p) => p.completedAt >= since);
  }, [series, range]);

  const geo = useMemo(() => {
    if (points.length < 2 || width === 0) return null;
    const values = points.map((p) => p.lifetimeMinor);
    // Zero is always in view, so a dip below it reads as a dip below zero.
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values);
    const span = max - min || 1;
    const t0 = points[0]?.completedAt ?? 0;
    const t1 = points[points.length - 1]?.completedAt ?? 1;
    const tSpan = t1 - t0 || 1;
    const x = (ms: number) => PAD + ((ms - t0) / tSpan) * (width - PAD * 2);
    const y = (v: number) => PAD + (1 - (v - min) / span) * (HEIGHT - PAD * 2);
    const xy = points.map((p) => [x(p.completedAt), y(p.lifetimeMinor)] as const);
    const line = xy.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px},${py}`).join(' ');
    const zeroY = y(0);
    const first = xy[0];
    const last = xy[xy.length - 1];
    const area = first && last ? `${line} L${last[0]},${zeroY} L${first[0]},${zeroY} Z` : '';
    return { xy, line, area, zeroY };
  }, [points, width]);

  const onPress = (e: GestureResponderEvent) => {
    if (!geo) return;
    const fx = e.nativeEvent.locationX;
    let best = 0;
    geo.xy.forEach(([px], i) => {
      if (Math.abs(px - fx) < Math.abs((geo.xy[best]?.[0] ?? 0) - fx)) best = i;
    });
    setSelected(best);
  };

  const shown = selected !== null ? points[selected] : points[points.length - 1];
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const summary =
    firstPoint && lastPoint
      ? t('trend.a11y', {
          count: points.length,
          from: money(firstPoint.lifetimeMinor),
          to: money(lastPoint.lifetimeMinor),
        })
      : t('trend.notEnough');

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <AppText variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
          {t('trend.title')}
        </AppText>
      </View>
      <Segmented
        options={[
          { value: '90d', label: t('trend.days90') },
          { value: 'all', label: t('trend.all') },
        ]}
        value={range}
        onChange={(r) => {
          setRange(r);
          setSelected(null);
        }}
        accessibilityLabel={t('trend.range')}
      />
      {shown ? (
        <AppText testID="trend-readout" variant="caption" muted>
          {t('trend.readout', {
            date: formatDate(shown.completedAt, deviceTimeZone(), locale),
            amount: money(shown.lifetimeMinor),
          })}
        </AppText>
      ) : null}
      <Pressable
        testID="trend-chart"
        onPress={onPress}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityLabel={summary}
        accessibilityHint={t('trend.hint')}
        style={{ height: HEIGHT }}
      >
        {geo ? (
          <Svg width={width} height={HEIGHT} pointerEvents="none">
            <Line
              x1={0}
              x2={width}
              y1={geo.zeroY}
              y2={geo.zeroY}
              stroke={colors.borderStrong}
              strokeWidth={1}
            />
            <Path d={geo.area} fill={colors.accent.green} fillOpacity={0.15} />
            <Path
              d={geo.line}
              stroke={colors.accent.green}
              strokeWidth={2}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {selected !== null && geo.xy[selected] ? (
              <>
                <Line
                  x1={geo.xy[selected][0]}
                  x2={geo.xy[selected][0]}
                  y1={0}
                  y2={HEIGHT}
                  stroke={colors.textMuted}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <Circle
                  cx={geo.xy[selected][0]}
                  cy={geo.xy[selected][1]}
                  r={5}
                  fill={colors.accent.green}
                  stroke={colors.surface}
                  strokeWidth={2}
                />
              </>
            ) : null}
          </Svg>
        ) : (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <AppText variant="caption" muted center>
              {t('trend.notEnough')}
            </AppText>
          </View>
        )}
      </Pressable>
    </Card>
  );
}
