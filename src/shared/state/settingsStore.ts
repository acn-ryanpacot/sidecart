import { create } from 'zustand';

import { DEFAULT_ALERT_THRESHOLDS_BPS } from '../../domain/budget';
import type { WeightUnit } from '../../domain/lineItems';

export type ThemePreference = 'system' | 'light' | 'dark';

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
