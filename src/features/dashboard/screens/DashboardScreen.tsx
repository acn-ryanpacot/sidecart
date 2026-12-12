import { Redirect, Stack, useRouter } from 'expo-router';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { RunRow } from '@/features/history/components/RunRow';
import { LevelCard } from '@/features/levels/components/LevelCard';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { useSettings } from '@/shared/state/settingsStore';
import { AppText, Button, Card, Divider } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, TOUCH, useTheme } from '@/shared/ui/theme';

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
            <AppText variant="heading" color={colors.primary}>
              ⚙
            </AppText>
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
            label={t('dashboard.resumeRunA11y', { store: activeRun.storeName })}
            onPress={() =>
              router.push({ pathname: '/run/[runId]', params: { runId: activeRun.id } })
            }
          />
        ) : (
          <Button
            testID="start-run"
            label={firstLaunch ? t('dashboard.startFirst') : t('dashboard.startRun')}
            onPress={() => router.push('/run/new')}
          />
        )
      }
    >
      {header}
      {activeRun ? (
        <Pressable
          testID="active-run-banner"
          onPress={() => router.push({ pathname: '/run/[runId]', params: { runId: activeRun.id } })}
          accessibilityRole="button"
          accessibilityLabel={t('dashboard.resumeRunA11y', { store: activeRun.storeName })}
          style={{
            backgroundColor: colors.primary,
            borderRadius: 12,
            padding: spacing.lg,
            minHeight: TOUCH,
          }}
        >
          <AppText variant="label" color={colors.onPrimary}>
            ▶{'  '}
            {t('dashboard.resumeRun', {
              store: activeRun.storeName,
              remaining: money(activeRun.budgetMinor - activeRun.estimatedTotalMinor),
            })}
          </AppText>
        </Pressable>
      ) : null}

      <View accessible accessibilityLabel={`${t('dashboard.totalSaved')} ${money(lifetimeMinor)}`}>
        <AppText variant="label" muted>
          {t('dashboard.totalSaved')}
        </AppText>
        <AppText
          testID="total-saved"
          variant="display"
          color={negative ? colors.negative : colors.text}
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {money(lifetimeMinor)}
        </AppText>
        <AppText variant="caption" muted>
          {t('app.tagline')}
        </AppText>
      </View>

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
