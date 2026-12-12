import * as Haptics from 'expo-haptics';

import { currentSettings } from '../state/settingsStore';

import { logger } from './logger';

function enabled(): boolean {
  return currentSettings().hapticsEnabled;
}

export const haptics = {
  light(): void {
    if (enabled()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(logger.debug);
  },
  warning(): void {
    if (enabled())
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(logger.debug);
  },
  success(): void {
    if (enabled())
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logger.debug);
  },
};
