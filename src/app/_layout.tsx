import '@/shared/i18n';

import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { loadSettings } from '@/features/settings/services/settingsService';
import { openAppDatabase } from '@/shared/db/expoClient';
import { migrations } from '@/shared/db/migrations';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import { logger } from '@/shared/lib/logger';
import { AppText, Button } from '@/shared/ui/primitives';
import { spacing, useTheme } from '@/shared/ui/theme';

const db = openAppDatabase();

export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  const { t } = useTranslation();
  const { colors, dark } = useTheme();
  const { success, error } = useMigrations(db, migrations);
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!success) return;
    let alive = true;
    (async () => {
      await seedCategories();
      await loadSettings();
    })()
      .then(() => alive && setReady(true))
      .catch((e: unknown) => {
        logger.error('App init failed', e);
        if (alive) setInitError(e);
      });
    return () => {
      alive = false;
    };
  }, [success, attempt]);

  useEffect(() => {
    if (error) logger.error('Migration failed', error);
  }, [error]);

  if (error || initError) {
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

  if (!ready) {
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
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerTransparent: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text },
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
        <Stack.Screen name="run/[runId]/checkout" options={{ title: t('checkout.title') }} />
        <Stack.Screen
          name="run/[runId]/result"
          options={{ title: t('result.title'), headerBackVisible: false, gestureEnabled: false }}
        />
        <Stack.Screen name="history/index" options={{ title: t('history.title') }} />
        <Stack.Screen name="history/[runId]" options={{ title: t('detail.title') }} />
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
