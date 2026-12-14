import { requireOptionalNativeModule } from 'expo';

import { requireFeature } from '@/features/levels/services/engagementService';
import { updateSettings } from '@/features/settings/services/settingsService';
import { AppError } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import type { AppIconName, ColorTheme } from '@/shared/state/settingsStore';

/**
 * Level 5 rewards: colour themes and alternate app icons (D6). The icon module
 * is looked up optionally because Expo Go and the web don't include it.
 */
interface AlternateIcons {
  supportsAlternateIcons: boolean;
  setAlternateAppIcon(name: string | null): Promise<string | null>;
  getAppIconName(): string | null;
}

let iconModule: AlternateIcons | null | undefined;

function icons(): AlternateIcons | null {
  if (iconModule === undefined) {
    try {
      iconModule = requireOptionalNativeModule<AlternateIcons>('ExpoAlternateAppIcons');
    } catch {
      iconModule = null;
    }
  }
  return iconModule;
}

/** Native icon names, as declared in app.config.ts (PascalCase). */
const NATIVE_ICON: Record<AppIconName, string | null> = {
  classic: null,
  market: 'Market',
  night: 'Night',
};

export function appIconsSupported(): boolean {
  return icons()?.supportsAlternateIcons === true;
}

export async function setColorTheme(colorTheme: ColorTheme): Promise<void> {
  if (colorTheme !== 'quest') await requireFeature('themes');
  await updateSettings({ colorTheme });
}

export async function setAppIcon(appIcon: AppIconName): Promise<void> {
  if (appIcon !== 'classic') await requireFeature('themes');
  const mod = icons();
  if (!mod?.supportsAlternateIcons) throw new AppError('needsInstalledApp');
  try {
    await mod.setAlternateAppIcon(NATIVE_ICON[appIcon]);
  } catch (error) {
    logger.error('Could not change the app icon', error);
    throw new AppError('unknown');
  }
  await updateSettings({ appIcon });
}
