import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { useDashboard } from '@/features/dashboard/hooks/useDashboard';
import { useRunDetail } from '@/features/history/hooks/useHistory';
import { LevelUpCelebration } from '@/features/levels/components/LevelUpCelebration';
import { BADGE_LOOK } from '@/features/levels/features';
import { useRunOutcome } from '@/features/levels/hooks/useEngagement';
import { useMoney } from '@/shared/hooks/useMoney';
import { Coin, Medal, Star, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Hero, Pill } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

/** Checkout result. Reads from the database, so it survives a reload. */
export default function ResultScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const detail = useRunDetail(runId);
  const dash = useDashboard();
  const outcome = useRunOutcome(runId).data ?? null;
  const money = useMoney(detail.data?.run.currency);

  if (!detail.data || !dash.data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  const { run } = detail.data;
  const savings = run.savingsMinor ?? 0;
  const credited = run.creditedSavingsMinor ?? 0;
  const under = savings >= 0;
  const lifetime = dash.data.lifetimeMinor;

  return (
    <Screen
      testID="result-screen"
      footer={
        <Button
          testID="result-home"
          variant="go"
          label={t('result.home')}
          onPress={() => router.dismissTo('/')}
        />
      }
    >
      <LevelUpCelebration />
      <Hero style={{ alignItems: 'center', paddingTop: spacing.xl, gap: spacing.md }}>
        <Pill
          label={t('result.questComplete')}
          tone="gold"
          icon="flag"
          style={{ alignSelf: 'center' }}
        />
        {/* Stars for a run under budget; none when over. Decoration only. */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
          <Star size={30} on={under} />
          <Star size={44} on={under} />
          <Star size={30} on={under} />
        </View>
        <AppText variant="label" color={colors.heroMuted}>
          {under ? t('result.saved') : t('result.over')}
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {under ? <Coin size={40} /> : null}
          <AppText
            testID="result-savings"
            variant="display"
            color={under ? colors.onHero : colors.tint.red.bg}
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{ flexShrink: 1 }}
          >
            {under ? '+' : ''}
            {money(Math.abs(savings))}
          </AppText>
        </View>
        <AppText center color={colors.onHero}>
          {under ? t('result.underBudget') : t('result.overBudget')}
        </AppText>
        {credited < savings ? (
          <AppText variant="caption" center color={colors.heroMuted}>
            {t('result.capped', { amount: money(credited) })}
          </AppText>
        ) : null}
      </Hero>
      {outcome ? (
        <Card>
          <View
            testID="result-streak"
            accessible
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
          >
            <Tile
              name="fire"
              color={outcome.streak.current > 0 ? colors.accent.orange : colors.borderStrong}
              size={40}
            />
            <AppText variant="label" style={{ flex: 1 }}>
              {outcome.streak.current > 0
                ? t('result.streak', { count: outcome.streak.current })
                : t('result.streakBroken', { best: outcome.streak.best })}
            </AppText>
          </View>
          {outcome.questId ? (
            <View
              testID="result-quest"
              accessible
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
            >
              <Tile
                name="flag"
                color={outcome.questCompleted ? colors.accent.pink : colors.borderStrong}
                size={40}
              />
              <AppText variant="label" style={{ flex: 1 }}>
                {outcome.questCompleted
                  ? t('result.questDone', { name: t(`quests.names.${outcome.questId}`) })
                  : t('result.questFailed', { name: t(`quests.names.${outcome.questId}`) })}
              </AppText>
              {outcome.questCompleted ? (
                <Pill label={t('result.xp', { xp: outcome.questXp })} tone="gold" icon="sparkle" />
              ) : null}
            </View>
          ) : null}
        </Card>
      ) : null}
      {outcome?.newBadges.map((id) => (
        <Card key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Medal icon={BADGE_LOOK[id].icon} color={colors.accent[BADGE_LOOK[id].color]} size={52} />
          <View testID={`result-badge-${id}`} accessible style={{ flex: 1, gap: 2 }}>
            <AppText variant="caption" muted>
              {t('result.newBadge')}
            </AppText>
            <AppText variant="heading">{t(`badges.names.${id}`)}</AppText>
          </View>
        </Card>
      ))}
      {outcome?.goalReached ? (
        <Card style={{ borderColor: colors.accent.green }}>
          <View
            testID="result-goal"
            accessible
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
          >
            <Tile name="target" color={colors.accent.green} size={40} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="heading">
                {t('result.goalReached', { name: outcome.goalReached.name })}
              </AppText>
              <AppText variant="caption" muted>
                {t('result.goalReachedBody', { amount: money(outcome.goalReached.targetMinor) })}
              </AppText>
            </View>
          </View>
          <Button
            variant="secondary"
            label={t('result.setNextGoal')}
            onPress={() => router.push('/goals')}
          />
        </Card>
      ) : null}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Tile name="coins" color={colors.accent.gold} size={40} />
          <AppText variant="label" muted style={{ flex: 1 }}>
            {t('result.lifetime')}
          </AppText>
        </View>
        <AppText
          testID="result-lifetime"
          variant="title"
          color={lifetime < 0 ? colors.negative : colors.text}
        >
          {money(lifetime)}
        </AppText>
        <AppText variant="caption" muted>
          {t('result.lifetimeChange', { amount: money(lifetime - credited) })}
        </AppText>
      </Card>
    </Screen>
  );
}
