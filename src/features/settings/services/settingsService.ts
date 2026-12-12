import { getLocales } from 'expo-localization';

import type { WeightUnit } from '@/domain/lineItems';
import { getAllSettings, setSetting } from '@/shared/db/repositories/settingsRepo';
import { logger } from '@/shared/lib/logger';
import { DEFAULT_SETTINGS, useSettingsStore, type AppSettings } from '@/shared/state/settingsStore';

/** Device-derived defaults (currency, locale, weight unit). */
export function deviceDefaults(): AppSettings {
  let locale = DEFAULT_SETTINGS.locale;
  let currency = DEFAULT_SETTINGS.currency;
  let weightUnit: WeightUnit = DEFAULT_SETTINGS.weightUnit;
  try {
    const first = getLocales()[0];
    if (first) {
      locale = first.languageTag || locale;
      currency = first.currencyCode ?? currency;
      if (first.measurementSystem === 'us') weightUnit = 'lb';
    }
  } catch (error) {
    logger.warn('Could not read device locale', error);
  }
  return { ...DEFAULT_SETTINGS, locale, currency, weightUnit };
}

function parse(raw: Record<string, string>, defaults: AppSettings): AppSettings {
  const out: AppSettings = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof AppSettings)[]) {
    const value = raw[key];
    if (value === undefined) continue;
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed === typeof defaults[key] || Array.isArray(defaults[key])) {
        (out as unknown as Record<string, unknown>)[key] = parsed;
      }
    } catch {
      logger.warn(`Ignoring unreadable setting ${key}`);
    }
  }
  return out;
}

/** Loads settings from the database into the in-memory store. */
export async function loadSettings(): Promise<AppSettings> {
  const settings = parse(await getAllSettings(), deviceDefaults());
  useSettingsStore.getState().replace(settings);
  return settings;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  for (const [key, value] of Object.entries(patch)) {
    await setSetting(key, JSON.stringify(value));
  }
  const next = { ...useSettingsStore.getState().settings, ...patch };
  useSettingsStore.getState().replace(next);
  return next;
}
