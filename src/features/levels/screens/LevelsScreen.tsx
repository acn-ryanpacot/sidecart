import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { useSettings } from '@/shared/state/settingsStore';
import { Coin, LevelShield, type ShieldTone } from '@/shared/ui/icons';
import { AppText, Button, Card, Hero, Pill } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, useTheme } from '@/shared/ui/theme';

import { useEngagement } from '../hooks/useEngagement';
import { LEVELS } from '../levels.config';
import { levelStanding } from '../thresholds';

export default function LevelsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const money = useMoney();
  const { currency, levelScale } = useSettings();
  const { data, error, loading, reload } = useEngagement();

  if (!data) {
    return (
      <Screen>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Card>
            <AppText>{t(`errors.${errorCode(error)}`)}</AppText>
            <Button label={t('common.retry')} onPress={reload} />
          </Card>
        )}
      </Screen>
    );
  }

  const s = levelStanding(data.peakMinor, currency, levelScale, data.recordedLevel);

  return (
    <Screen testID="levels">
      <Hero>
        <AppText variant="label" color={colors.heroMuted}>
          {t('levels.bestTotal')}
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Coin size={32} />
          <AppText
            testID="best-total"
            variant="title"
            color={colors.onHero}
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{ flexShrink: 1 }}
          >
            {money(data.peakMinor)}
          </AppText>
        </View>
        <AppText variant="caption" color={colors.heroMuted}>
          {t('levels.neverLock')}
        </AppText>
      </Hero>
      <AppText variant="heading" accessibilityRole="header">
        {t('levels.questPath')}
      </AppText>
      <View>
        {LEVELS.map((def, i) => {
          const reached = def.level <= s.level;
          const current = def.level === s.level;
          const last = i === LEVELS.length - 1;
          const name = t(`levels.names.${def.nameKey}`);
          const status = current
            ? t('levels.current')
            : reached
              ? t('levels.reached')
              : money(s.thresholdsMinor[def.level - 1] ?? 0);
          const tone: ShieldTone = current ? 'gold' : reached ? 'green' : 'locked';
          return (
            <View key={def.level} style={{ flexDirection: 'row', gap: spacing.md }}>
              {/* Path: shield with a line down to the next level, solid once reached. */}
              <View style={{ width: 44, alignItems: 'center' }}>
                <LevelShield level={def.level} size={44} tone={tone} />
                {!last ? (
                  <View
                    style={{
                      flex: 1,
                      width: 0,
                      minHeight: spacing.md,
                      borderLeftWidth: 4,
                      borderStyle: def.level < s.level ? 'solid' : 'dashed',
                      borderColor: def.level < s.level ? colors.accent.green : colors.borderStrong,
                    }}
                  />
                ) : null}
              </View>
              <View
                testID={`level-row-${def.level}`}
                accessible
                accessibilityLabel={`${t('levels.card', { level: def.level, name })}. ${t(`levels.unlocks.${def.level}`)}. ${status}`}
                style={{
                  flex: 1,
                  marginBottom: last ? 0 : spacing.md,
                  padding: spacing.md,
                  gap: spacing.xs,
                  borderRadius: radius.lg,
                  borderWidth: 2,
                  borderBottomWidth: current ? 5 : 2,
                  borderColor: current ? colors.goldEdge : colors.border,
                  backgroundColor: current
                    ? colors.tint.gold.bg
                    : reached
                      ? colors.surface
                      : colors.surfaceAlt,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <AppText variant="label" style={{ flex: 1 }} muted={!reached}>
                    {current ? t('levels.youAreHere', { name }) : name}
                  </AppText>
                  <Pill
                    label={status}
                    tone={current ? 'gold' : reached ? 'green' : 'grey'}
                    icon={current ? 'crown' : reached ? 'check' : 'lock'}
                  />
                </View>
                <AppText variant="caption" muted>
                  {t(`levels.unlocks.${def.level}`)}
                </AppText>
              </View>
            </View>
          );
        })}
      </View>
      <Button
        testID="levels-badges"
        variant="secondary"
        icon="medal"
        label={t('levels.badgesLink')}
        onPress={() => router.push('/badges')}
      />
    </Screen>
  );
}
