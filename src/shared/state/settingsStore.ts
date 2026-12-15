import { create } from 'zustand';

import { DEFAULT_ALERT_THRESHOLDS_BPS } from '../../domain/budget';
import type { WeightUnit } from '../../domain/lineItems';

export type ThemePreference = 'system' | 'light' | 'dark';
/** Colour theme (level 5 unlocks the extra ones). 'quest' is Quest blue / Night run. */
export type ColorTheme = 'quest' | 'palengke' | 'mango' | 'ube';
export const COLOR_THEMES: readonly ColorTheme[] = ['quest', 'palengke', 'mango', 'ube'];
export type AppIconName = 'classic' | 'market' | 'night';
export const APP_ICONS: readonly AppIconName[] = ['classic', 'market', 'night'];

export interface AppSettings {
  onboarded: boolean;
  currency: string;
  locale: string;
  theme: ThemePreference;
  alertThresholdsBps: number[];
  hapticsEnabled: boolean;
  weightUnit: WeightUnit;
  /** B4: multiplies level thresholds for currencies without an explicit table. */
  levelScale: number;
  /** Highest level whose celebration has been shown (shown exactly once). */
  celebratedLevel: number;
  colorTheme: ColorTheme;
  appIcon: AppIconName;
  /** F7: monthly grocery budget in minor units; 0 means off. */
  monthlyBudgetMinor: number;
  /** F8: show the remaining budget in an ongoing notification during a run. */
  budgetNotification: boolean;
  /** Keep receipt photos taken at checkout (off: photos are discarded after reading). */
  keepReceiptPhotos: boolean;
  /** E3: notify when a level is reached while the app isn't on screen. */
  levelUpNotification: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  onboarded: false,
  currency: 'PHP',
  locale: 'en-PH',
  theme: 'system',
  alertThresholdsBps: [...DEFAULT_ALERT_THRESHOLDS_BPS],
  hapticsEnabled: true,
  weightUnit: 'kg',
  levelScale: 1,
  celebratedLevel: 1,
  colorTheme: 'quest',
  appIcon: 'classic',
  monthlyBudgetMinor: 0,
  budgetNotification: false,
  keepReceiptPhotos: false,
  levelUpNotification: false,
};

interface SettingsState {
  settings: AppSettings;
  loaded: boolean;
  replace: (s: AppSettings) => void;
}

/** In-memory mirror of the settings table for synchronous UI access. */
export const useSettingsStore = create<SettingsState>((set) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  replace: (settings) => set({ settings, loaded: true }),
}));

export function useSettings(): AppSettings {
  return useSettingsStore((s) => s.settings);
}

export function currentSettings(): AppSettings {
  return useSettingsStore.getState().settings;
}
