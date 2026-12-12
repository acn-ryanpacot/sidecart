import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { useSettings } from '@/shared/state/settingsStore';
import { AppText, Button, Card } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { useLevelStats } from '../hooks/useLevelStats';
import { LEVELS } from '../levels.config';
import { levelStanding } from '../thresholds';

export default function LevelsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney();
  const { currency, levelScale } = useSettings();
  const { data, error, loading, reload } = useLevelStats();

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

  const s = levelStanding(data.peakMinor, currency, levelScale);

  return (
    <Screen testID="levels">
      <Card>
        <AppText variant="label" muted>
          {t('levels.bestTotal')}
        </AppText>
        <AppText testID="best-total" variant="title">
          {money(data.peakMinor)}
        </AppText>
        <AppText variant="caption" muted>
          {t('levels.neverLock')}
        </AppText>
      </Card>
      {LEVELS.map((def) => {
        const reached = def.level <= s.level;
        const current = def.level === s.level;
        const name = t(`levels.names.${def.nameKey}`);
        const status = current
          ? t('levels.current')
          : reached
            ? t('levels.reached')
            : money(s.thresholdsMinor[def.level - 1] ?? 0);
        return (
          <View
            key={def.level}
            testID={`level-row-${def.level}`}
            accessible
            accessibilityLabel={`${t('levels.card', { level: def.level, name })}. ${t(`levels.unlocks.${def.level}`)}. ${status}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              padding: spacing.lg,
              borderRadius: 16,
              borderWidth: current ? 2 : 1,
              borderColor: current ? colors.primary : colors.border,
              backgroundColor: reached ? colors.surface : colors.surfaceAlt,
            }}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: current
                  ? colors.primary
                  : reached
                    ? colors.positive
                    : colors.border,
              }}
            >
              <AppText variant="label" color={reached ? colors.onPrimary : colors.text}>
                {def.level}
              </AppText>
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="label">{current ? t('levels.youAreHere', { name }) : name}</AppText>
              <AppText variant="caption" muted>
                {t(`levels.unlocks.${def.level}`)}
              </AppText>
            </View>
            <AppText variant="caption" muted>
              {status}
            </AppText>
          </View>
        );
      })}
    </Screen>
  );
}
