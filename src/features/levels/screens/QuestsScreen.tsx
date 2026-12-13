import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { QUESTS } from '@/domain/quests';
import { Tile } from '@/shared/ui/icons';
import { AppText, Card, Hero, Pill } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { FeatureGate } from '../components/FeatureGate';
import { useEngagement } from '../hooks/useEngagement';

export default function QuestsScreen() {
  return (
    <FeatureGate feature="sideQuests">
      <Quests />
    </FeatureGate>
  );
}

function Quests() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { data } = useEngagement();

  if (!data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  return (
    <Screen testID="quests">
      <Hero style={{ alignItems: 'center', gap: spacing.sm }}>
        <Tile name="sparkle" color={colors.accent.pink} size={56} />
        <AppText testID="quests-xp" variant="title" color={colors.onHero}>
          {t('quests.totalXp', { xp: data.questXp })}
        </AppText>
        <AppText variant="caption" color={colors.heroMuted}>
          {t('quests.completed', { count: data.questsCompleted })}
        </AppText>
      </Hero>
      <AppText muted>{t('quests.intro')}</AppText>
      {QUESTS.map((q) => (
        <Card key={q.id}>
          <View
            testID={`quest-${q.id}`}
            accessible
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
          >
            <Tile name="flag" color={colors.accent.pink} size={40} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="label">{t(`quests.names.${q.id}`)}</AppText>
              <AppText variant="caption" muted>
                {t(`quests.rules.${q.id}`)}
              </AppText>
            </View>
            <Pill tone="gold" icon="sparkle" label={t('quests.xp', { xp: q.xp })} />
          </View>
        </Card>
      ))}
    </Screen>
  );
}
