import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { LEVEL_UP_DATA } from '@/features/levels/services/levelNotification';
import { useMoney } from '@/shared/hooks/useMoney';
import { logger } from '@/shared/lib/logger';
import { useDataStore } from '@/shared/state/dataStore';
import { useSettings } from '@/shared/state/settingsStore';

import {
  ACTION_ADD,
  ACTION_SCAN,
  budgetNotificationSupported,
  clearRunNotification,
  setUpRunNotifications,
  showRunNotification,
} from '../services/runNotification';
import { getActiveRun, getRunView } from '../services/runService';

/**
 * F8: keeps the ongoing "₱X left" notification in step with the active run,
 * and opens the run (or Add item / Scan) when it's tapped. Android only.
 */
export function useRunNotification(): void {
  const { t } = useTranslation();
  const router = useRouter();
  const money = useMoney();
  const { budgetNotification } = useSettings();
  const version = useDataStore((s) => s.version);
  const supported = budgetNotificationSupported();

  useEffect(() => {
    if (!supported) return;
    void setUpRunNotifications({
      channelName: t('notify.channel'),
      addItem: t('run.addManually'),
      scan: t('run.scan'),
    });
  }, [supported, t]);

  useEffect(() => {
    if (!supported) return;
    let alive = true;
    (async () => {
      const active = budgetNotification ? await getActiveRun() : undefined;
      if (!alive) return;
      if (!active) {
        await clearRunNotification();
        return;
      }
      const view = await getRunView(active.id);
      if (!alive) return;
      const left = view.remainingMinor;
      await showRunNotification({
        runId: active.id,
        title:
          left >= 0
            ? t('notify.left', { amount: money(left), store: active.storeName })
            : t('notify.over', { amount: money(-left), store: active.storeName }),
        body: t('notify.body', {
          spent: money(view.totals.estimatedTotal),
          budget: money(active.budgetMinor),
          count: view.items.length,
        }),
      });
    })().catch((e: unknown) => logger.warn('Run notification update failed', e));
    return () => {
      alive = false;
    };
  }, [supported, budgetNotification, version, money, t]);

  useEffect(() => {
    if (!supported) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data;
      // E3: a level-up notification opens the dashboard, where the celebration shows.
      if (data?.[LEVEL_UP_DATA] !== undefined) {
        router.navigate('/');
        return;
      }
      const runId = data?.runId;
      if (typeof runId !== 'string') return;
      router.navigate({ pathname: '/run/[runId]', params: { runId } });
      if (response?.actionIdentifier === ACTION_ADD) {
        router.push({ pathname: '/run/[runId]/item', params: { runId } });
      } else if (response?.actionIdentifier === ACTION_SCAN) {
        router.push({ pathname: '/run/[runId]/scan', params: { runId } });
      }
    };
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    // A tap that launched the app from the notification.
    Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        open(r);
        return Notifications.clearLastNotificationResponseAsync();
      })
      .catch(() => undefined);
    return () => sub.remove();
  }, [supported, router]);
}
