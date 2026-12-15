import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import i18n from '@/shared/i18n';
import { logger } from '@/shared/lib/logger';
import { currentSettings } from '@/shared/state/settingsStore';

import { LEVELS } from '../levels.config';

/**
 * E3: a local notification when a level is reached while SideCart isn't on screen, for example
 * when sync brings in a run finished on another phone. On screen, the level-up celebration
 * covers it instead. Android only for now, like the budget notification; local only.
 */
export const LEVEL_NOTIFICATION_ID = 'sidecart-level-up';
const CHANNEL_ID = 'level-up';
export const LEVEL_UP_DATA = 'levelUp';

export function levelNotificationSupported(): boolean {
  return Platform.OS === 'android';
}

let channelReady = false;

async function ensureChannel(): Promise<void> {
  if (channelReady) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: i18n.t('notify.levelChannel'),
    importance: AndroidImportance.DEFAULT,
    showBadge: false,
  });
  channelReady = true;
}

/** Title and body for reaching `level`. */
export function levelUpText(level: number): { title: string; body: string } {
  const def = LEVELS[level - 1];
  return {
    title: i18n.t('notify.levelTitle', {
      level,
      name: i18n.t(`levels.names.${def?.nameKey ?? 'wanderer'}`),
    }),
    body: i18n.t('notify.levelBody', { unlocks: i18n.t(`levels.unlockPhrase.${level}`) }),
  };
}

/**
 * Sends one notification for the highest of `levels`, if the setting is on, notifications are
 * allowed and the app isn't in front. Never throws: a missed notification isn't worth an error.
 */
export async function notifyLevelUpIfAway(levels: readonly number[]): Promise<boolean> {
  if (levels.length === 0 || !levelNotificationSupported()) return false;
  if (!currentSettings().levelUpNotification) return false;
  if (AppState.currentState === 'active') return false;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return false;
    await ensureChannel();
    const level = Math.max(...levels);
    await Notifications.scheduleNotificationAsync({
      identifier: LEVEL_NOTIFICATION_ID,
      content: { ...levelUpText(level), data: { [LEVEL_UP_DATA]: level } },
      trigger: { channelId: CHANNEL_ID },
    });
    return true;
  } catch (error) {
    logger.warn('Could not send the level-up notification', error);
    return false;
  }
}
