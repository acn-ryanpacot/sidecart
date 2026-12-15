import '@/shared/i18n';

import { Fredoka_600SemiBold, Fredoka_700Bold } from '@expo-google-fonts/fredoka';
import {
  Nunito_600SemiBold,
  Nunito_800ExtraBold,
  Nunito_900Black,
} from '@expo-google-fonts/nunito';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { loadSettings } from '@/features/settings/services/settingsService';
import { evaluateEngagement } from '@/features/levels/services/engagementService';
import { useRunNotification } from '@/features/run/hooks/useRunNotification';
import { useSyncScheduler } from '@/features/sync/hooks/useSyncScheduler';
import { initAppDatabase } from '@/shared/db/expoClient';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import { logger } from '@/shared/lib/logger';
import { AppText, Button } from '@/shared/ui/primitives';
import { fonts, spacing, useTheme } from '@/shared/ui/theme';

export const unstable_settings = { anchor: 'index' };

// Keep the native splash up until the database and fonts are ready, instead of flashing a
// spinner. Called at module scope, as expo-splash-screen asks.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  // One family per weight; names match `fonts` in theme.ts. A font error falls back to system fonts.
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_600SemiBold,
    Fredoka_700Bold,
    Nunito_600SemiBold,
    Nunito_800ExtraBold,
    Nunito_900Black,
  });

  useEffect(() => {
    let alive = true;
    (async () => {
      await initAppDatabase();
      await seedCategories();
      await loadSettings();
      // Records levels and badges earned by data from before this version or a restore.
      await evaluateEngagement();
    })()
      .then(() => {
        if (alive) setReady(true);
      })
      .catch((e: unknown) => {
        logger.error('App init failed', e);
        if (alive) setInitError(e);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const loading = !initError && (!ready || (!fontsLoaded && !fontError));
  useEffect(() => {
    if (!loading) SplashScreen.hide();
  }, [loading]);

  if (initError) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          padding: spacing.xl,
          gap: spacing.lg,
          backgroundColor: colors.background,
        }}
      >
        <AppText variant="heading">{t('errors.dbFailed')}</AppText>
        <Button
          label={t('common.retry')}
          onPress={() => {
            setInitError(null);
            setAttempt((a) => a + 1);
          }}
        />
      </View>
    );
  }

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.background,
        }}
      >
        <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <RunNotificationSync />
      <SyncScheduler />
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerTransparent: false,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.hero },
          headerTintColor: colors.onHero,
          headerTitleStyle: { color: colors.onHero, fontFamily: fonts.display, fontSize: 20 },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: t('app.name') }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="run/new" options={{ title: t('startRun.title') }} />
        <Stack.Screen name="run/[runId]/index" options={{ title: '' }} />
        <Stack.Screen
          name="run/[runId]/item"
          options={{ presentation: 'modal', title: t('item.addTitle') }}
        />
        <Stack.Screen name="run/[runId]/scan" options={{ title: t('scanner.title') }} />
        <Stack.Screen name="run/[runId]/checkout" options={{ title: t('checkout.title') }} />
        <Stack.Screen
          name="run/[runId]/result"
          options={{ title: t('result.title'), headerBackVisible: false, gestureEnabled: false }}
        />
        <Stack.Screen name="history/index" options={{ title: t('history.title') }} />
        <Stack.Screen name="history/[runId]" options={{ title: t('detail.title') }} />
        <Stack.Screen name="levels" options={{ title: t('levels.title') }} />
        <Stack.Screen name="features" options={{ title: t('features.title') }} />
        <Stack.Screen name="feature/[id]" options={{ presentation: 'modal', title: '' }} />
        <Stack.Screen name="badges" options={{ title: t('badges.title') }} />
        <Stack.Screen name="goals" options={{ title: t('goals.title') }} />
        <Stack.Screen name="quests" options={{ title: t('quests.title') }} />
        <Stack.Screen name="lists/index" options={{ title: t('lists.title') }} />
        <Stack.Screen name="lists/[listId]" options={{ title: '' }} />
        <Stack.Screen name="prices/index" options={{ title: t('prices.title') }} />
        <Stack.Screen name="prices/[productId]" options={{ title: '' }} />
        <Stack.Screen name="spending" options={{ title: t('spending.title') }} />
        <Stack.Screen name="monthly" options={{ title: t('monthly.title') }} />
        <Stack.Screen name="appearance" options={{ title: t('appearance.title') }} />
        <Stack.Screen name="account" options={{ title: t('account.title') }} />
        <Stack.Screen name="auth-callback" options={{ title: t('account.title') }} />
        <Stack.Screen name="join" options={{ title: t('household.title') }} />
        <Stack.Screen name="settings/index" options={{ title: t('settings.title') }} />
        <Stack.Screen name="settings/stores" options={{ title: t('settings.stores') }} />
        <Stack.Screen
          name="settings/store"
          options={{ presentation: 'modal', title: t('store.editStore') }}
        />
      </Stack>
    </GestureHandlerRootView>
  );
}

/** Syncs with the account while signed in (renders nothing). */
function SyncScheduler() {
  useSyncScheduler();
  return null;
}

/** Keeps the F8 run notification in step with the data (renders nothing). */
function RunNotificationSync() {
  useRunNotification();
  return null;
}
