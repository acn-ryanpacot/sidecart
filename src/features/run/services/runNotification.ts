import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { logger } from '@/shared/lib/logger';

/**
 * F8: the remaining budget in an ongoing Android notification while a run is
 * active. Local only; nothing is sent anywhere. iOS gets a Live Activity later.
 */
export const RUN_NOTIFICATION_ID = 'sidecart-active-run';
const CHANNEL_ID = 'active-run';
export const RUN_CATEGORY_ID = 'active-run';
export const ACTION_ADD = 'add-item';
export const ACTION_SCAN = 'scan';

export function budgetNotificationSupported(): boolean {
  return Platform.OS === 'android';
}

export interface RunNotificationTexts {
  channelName: string;
  addItem: string;
  scan: string;
}

let setUp = false;

/** Channel (quiet, no sound or pop-up) and the Add item / Scan buttons. */
export async function setUpRunNotifications(texts: RunNotificationTexts): Promise<void> {
  if (!budgetNotificationSupported() || setUp) return;
  setUp = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: () =>
        Promise.resolve({
          shouldShowBanner: false,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
    });
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: texts.channelName,
      importance: AndroidImportance.LOW,
      sound: null,
      vibrationPattern: null,
      enableVibrate: false,
      showBadge: false,
    });
    await Notifications.setNotificationCategoryAsync(RUN_CATEGORY_ID, [
      {
        identifier: ACTION_ADD,
        buttonTitle: texts.addItem,
        options: { opensAppToForeground: true },
      },
      { identifier: ACTION_SCAN, buttonTitle: texts.scan, options: { opensAppToForeground: true } },
    ]);
  } catch (error) {
    setUp = false;
    logger.warn('Could not set up run notifications', error);
  }
}

/** Asks for notification permission (Android 13+). True when allowed. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!budgetNotificationSupported()) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export interface RunNotificationContent {
  runId: string;
  title: string;
  body: string;
}

/** Shows the notification, or updates it in place (same id, no new alert). */
export async function showRunNotification(content: RunNotificationContent): Promise<void> {
  if (!budgetNotificationSupported()) return;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return;
    await Notifications.scheduleNotificationAsync({
      identifier: RUN_NOTIFICATION_ID,
      content: {
        title: content.title,
        body: content.body,
        data: { runId: content.runId },
        sticky: true,
        autoDismiss: false,
        categoryIdentifier: RUN_CATEGORY_ID,
        priority: Notifications.AndroidNotificationPriority.LOW,
      },
      trigger: { channelId: CHANNEL_ID },
    });
  } catch (error) {
    logger.warn('Could not show the run notification', error);
  }
}

export async function clearRunNotification(): Promise<void> {
  if (!budgetNotificationSupported()) return;
  try {
    await Notifications.dismissNotificationAsync(RUN_NOTIFICATION_ID);
  } catch (error) {
    logger.warn('Could not clear the run notification', error);
  }
}
