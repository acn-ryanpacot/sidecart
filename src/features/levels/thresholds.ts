import { ratchetedProgress, type LevelProgress } from '@/domain/levels';
import { majorToMinor, type Minor } from '@/domain/money';

import { CURRENCY_THRESHOLDS, LEVELS, type LevelDef } from './levels.config';

/**
 * Level thresholds in minor units for a currency. Currencies with an explicit table
 * (PHP) use it; others scale the reference amounts by the user's level scale (B4).
 */
export function levelThresholdsMinor(currency: string, levelScale: number): Minor[] {
  const majors = CURRENCY_THRESHOLDS[currency] ?? LEVELS.map((l) => l.thresholdMajor * levelScale);
  return majors.map((m) => majorToMinor(m, currency));
}

export interface LevelStanding extends LevelProgress {
  def: LevelDef;
  nextDef: LevelDef | null;
  thresholdsMinor: Minor[];
}

/** `recordedLevel` is the highest level ever reached (the ratchet); levels never go down. */
export function levelStanding(
  peakMinor: Minor,
  currency: string,
  levelScale: number,
  recordedLevel = 1,
): LevelStanding {
  const thresholdsMinor = levelThresholdsMinor(currency, levelScale);
  const progress = ratchetedProgress(peakMinor, thresholdsMinor, recordedLevel);
  const def = LEVELS[progress.level - 1] ?? LEVELS[0]!;
  const nextDef = progress.nextLevel ? (LEVELS[progress.nextLevel - 1] ?? null) : null;
  return { ...progress, def, nextDef, thresholdsMinor };
}
