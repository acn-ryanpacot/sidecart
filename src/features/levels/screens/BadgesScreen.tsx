import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { formatDate } from '@/shared/format';
import { deviceTimeZone } from '@/shared/lib/clock';
import { useSettings } from '@/shared/state/settingsStore';
import { Medal } from '@/shared/ui/icons';
import { AppText, Button, Card, Pill, ProgressBar } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, useTheme } from '@/shared/ui/theme';

import { BADGE_LOOK } from '../features';
import { useEngagement } from '../hooks/useEngagement';

/** All badges: earned ones bright with the date, the rest grey with their rule and progress. */
export default function BadgesScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney();
  const { locale } = useSettings();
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

  const earned = data.badges.filter((b) => b.earned).length;
  const century = data.badges.find((b) => b.id === 'centuryClub');

  return (
    <Screen testID="badges">
      <Pill
        testID="badges-count"
        label={t('badges.count', { earned, total: data.badges.length })}
        tone="gold"
        icon="medal"
        style={{ alignSelf: 'center' }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {data.badges.map((b) => {
          const look = BADGE_LOOK[b.id];
          const name = t(`badges.names.${b.id}`);
          const rule = t(`badges.rules.${b.id}`, {
            amount: money(century?.target ?? 0),
          });
          // Money badges show amounts; count badges show plain numbers.
          const isMoney = b.id === 'centuryClub';
          const progress = t('badges.progress', {
            current: isMoney ? money(b.current) : b.current,
            target: isMoney ? money(b.target) : b.target,
          });
          return (
            <View
              key={b.id}
              testID={`badge-${b.id}`}
              accessible
              accessibilityLabel={
                b.earned
                  ? t('badges.a11yEarned', { name, rule })
                  : t('badges.a11yLocked', { name, rule, progress })
              }
              style={{
                flexGrow: 1,
                flexBasis: '30%',
                minWidth: 100,
                alignItems: 'center',
                gap: spacing.xs,
                padding: spacing.sm,
                borderRadius: radius.lg,
                borderWidth: 2,
                borderBottomWidth: b.earned ? 4 : 2,
                borderColor: b.earned ? colors.goldEdge : colors.border,
                backgroundColor: b.earned ? colors.tint.gold.bg : colors.surfaceAlt,
              }}
            >
              <Medal
                icon={look.icon}
                color={colors.accent[look.color]}
                size={56}
                locked={!b.earned}
              />
              <AppText variant="label" style={{ textAlign: 'center' }} muted={!b.earned}>
                {name}
              </AppText>
              <AppText variant="caption" muted style={{ textAlign: 'center' }}>
                {rule}
              </AppText>
              {b.earned ? (
                b.unlockedAt ? (
                  <AppText variant="caption" color={colors.tint.green.ink}>
                    {t('badges.earnedOn', {
                      date: formatDate(b.unlockedAt, deviceTimeZone(), locale),
                    })}
                  </AppText>
                ) : null
              ) : b.target > 1 ? (
                <View style={{ alignSelf: 'stretch', gap: 2 }}>
                  <ProgressBar
                    valueBps={Math.round((b.current / b.target) * 10_000)}
                    color={colors.accent[look.color]}
                    height={8}
                    accessibilityLabel={progress}
                  />
                  <AppText variant="caption" muted style={{ textAlign: 'center' }}>
                    {progress}
                  </AppText>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}
