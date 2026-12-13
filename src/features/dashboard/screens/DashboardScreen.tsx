import { Redirect, Stack, useRouter } from 'expo-router';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { RunRow } from '@/features/history/components/RunRow';
import { LevelCard } from '@/features/levels/components/LevelCard';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { useSettings } from '@/shared/state/settingsStore';
import { Coin, Icon, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Divider, Hero, Pill, ProgressBar } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { useDashboard } from '../hooks/useDashboard';

export default function DashboardScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const settings = useSettings();
  const money = useMoney();
  const { data, error, loading, reload } = useDashboard();

  if (!settings.onboarded) return <Redirect href="/onboarding" />;

  const header = (
    <Stack.Screen
      options={{
        headerRight: () => (
          <Pressable
            testID="open-settings"
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel={t('dashboard.settings')}
            style={{
              minWidth: TOUCH,
              minHeight: TOUCH,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="gear" size={26} color={colors.onHero} />
          </Pressable>
        ),
      }}
    />
  );

  if (!data) {
    return (
      <Screen>
        {header}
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

  const { activeRun, lifetimeMinor, peakMinor, recentRuns, completedCount } = data;
  const firstLaunch = completedCount === 0 && !activeRun;
  const negative = lifetimeMinor < 0;

  return (
    <Screen
      testID="dashboard"
      footer={
        activeRun ? (
          <Button
            testID="resume-run"
            icon="cart"
            label={t('dashboard.resumeRunA11y', { store: activeRun.storeName })}
            onPress={() =>
              router.push({ pathname: '/run/[runId]', params: { runId: activeRun.id } })
            }
          />
        ) : (
          <Button
            testID="start-run"
            variant="go"
            icon="flag"
            label={firstLaunch ? t('dashboard.startFirst') : t('dashboard.startRun')}
            onPress={() => router.push('/run/new')}
          />
        )
      }
    >
      {header}
      <Hero>
        <View
          accessible
          accessibilityLabel={`${t('dashboard.totalSaved')} ${money(lifetimeMinor)}`}
          style={{ gap: spacing.xs }}
        >
          <AppText variant="label" color={colors.heroMuted}>
            {t('dashboard.totalSaved')}
          </AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Coin size={38} />
            <AppText
              testID="total-saved"
              variant="display"
              color={negative ? colors.tint.red.bg : colors.onHero}
              adjustsFontSizeToFit
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {money(lifetimeMinor)}
            </AppText>
          </View>
          <AppText variant="caption" color={colors.heroMuted}>
            {t('app.tagline')}
          </AppText>
        </View>
      </Hero>

      {activeRun ? (
        <Pressable
          testID="active-run-banner"
          onPress={() => router.push({ pathname: '/run/[runId]', params: { runId: activeRun.id } })}
          accessibilityRole="button"
          accessibilityLabel={t('dashboard.resumeRunA11y', { store: activeRun.storeName })}
          style={({ pressed }) => ({
            backgroundColor: colors.surface,
            borderColor: colors.button,
            borderWidth: 2,
            borderBottomWidth: pressed ? 2 : 5,
            marginTop: pressed ? 3 : 0,
            borderRadius: radius.lg,
            padding: spacing.lg,
            gap: spacing.sm,
            minHeight: TOUCH,
          })}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Tile name="heart" color={colors.accent.green} size={40} />
            <View style={{ flex: 1 }}>
              <AppText variant="label" numberOfLines={1}>
                {t('dashboard.runInProgress', { store: activeRun.storeName })}
              </AppText>
              <AppText variant="caption" muted>
                {t('dashboard.left', {
                  amount: money(activeRun.budgetMinor - activeRun.estimatedTotalMinor),
                })}
              </AppText>
            </View>
            <Pill label={t('dashboard.resume')} tone="blue" icon="chev" />
          </View>
          <ProgressBar
            valueBps={
              activeRun.budgetMinor > 0
                ? Math.round((activeRun.estimatedTotalMinor / activeRun.budgetMinor) * 10_000)
                : 0
            }
            color={colors.accent.green}
            height={12}
            accessibilityLabel={t('dashboard.resumeRun', {
              store: activeRun.storeName,
              remaining: money(activeRun.budgetMinor - activeRun.estimatedTotalMinor),
            })}
          />
        </Pressable>
      ) : null}

      {/* The level shows from the first finished run; compact while a run is in progress. */}
      {completedCount > 0 ? (
        <LevelCard
          peakMinor={peakMinor}
          compact={!!activeRun}
          onPress={() => router.push('/levels')}
        />
      ) : null}

      {firstLaunch ? (
        <Card>
          <AppText variant="heading">{t('dashboard.welcomeTitle')}</AppText>
          <AppText muted>{t('dashboard.welcomeBody')}</AppText>
          {(
            [
              ['target', colors.accent.blue, 'dashboard.questStep1'],
              ['cart', colors.accent.orange, 'dashboard.questStep2'],
              ['coins', colors.accent.gold, 'dashboard.questStep3'],
            ] as const
          ).map(([icon, color, key]) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <Tile name={icon} color={color} size={36} />
              <AppText variant="label" style={{ flex: 1 }}>
                {t(key)}
              </AppText>
            </View>
          ))}
        </Card>
      ) : (
        <Card>
          <AppText variant="heading" accessibilityRole="header">
            {t('dashboard.recentRuns')}
          </AppText>
          {recentRuns.map((run, i) => (
            <Fragment key={run.id}>
              {i > 0 ? <Divider /> : null}
              <RunRow
                run={run}
                onPress={() =>
                  router.push({ pathname: '/history/[runId]', params: { runId: run.id } })
                }
              />
            </Fragment>
          ))}
          <Button
            testID="view-all-runs"
            variant="ghost"
            label={t('dashboard.viewAll')}
            onPress={() => router.push('/history')}
          />
        </Card>
      )}
    </Screen>
  );
}
