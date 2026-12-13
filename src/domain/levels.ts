import type { Minor } from './money';

export interface LevelProgress {
  /** Current level, 1-based. */
  level: number;
  /** Next level number, or null at the top level. */
  nextLevel: number | null;
  /** Peak savings still needed for the next level; 0 at the top level. */
  toNextMinor: Minor;
  /** Progress from the current level's threshold to the next, 0–10000 bps (floored). */
  progressBps: number;
}

/**
 * Where a user stands on the level ladder. Levels follow peak lifetime savings, so
 * an over-budget run lowers the total but never takes a level away.
 *
 * `thresholdsMinor` must be ascending and start at 0 (level 1).
 */
export function levelProgress(peakMinor: Minor, thresholdsMinor: readonly Minor[]): LevelProgress {
  if (thresholdsMinor.length === 0 || thresholdsMinor[0] !== 0) {
    throw new Error('levelProgress expects thresholds starting at 0');
  }
  const peak = Math.max(0, peakMinor);
  let index = 0;
  for (let i = 1; i < thresholdsMinor.length; i++) {
    if (peak >= (thresholdsMinor[i] ?? Infinity)) index = i;
  }
  const current = thresholdsMinor[index] ?? 0;
  const next = thresholdsMinor[index + 1];
  if (next === undefined) {
    return { level: index + 1, nextLevel: null, toNextMinor: 0, progressBps: 10_000 };
  }
  return {
    level: index + 1,
    nextLevel: index + 2,
    toNextMinor: next - peak,
    progressBps: Math.floor(((peak - current) * 10_000) / (next - current)),
  };
}

/**
 * Level ratchet (DECISIONS B3): the level is the higher of the one earned by the
 * current peak and the highest level ever recorded, so editing an old run can
 * lower the total but never takes a level away.
 */
export function ratchetedProgress(
  peakMinor: Minor,
  thresholdsMinor: readonly Minor[],
  recordedLevel: number,
): LevelProgress {
  const floorIdx = Math.min(Math.max(recordedLevel, 1), thresholdsMinor.length) - 1;
  const floor = thresholdsMinor[floorIdx] ?? 0;
  const progress = levelProgress(Math.max(peakMinor, floor), thresholdsMinor);
  if (progress.nextLevel === null) return progress;
  // The amount still needed is always measured from the real peak.
  const next = thresholdsMinor[progress.nextLevel - 1] ?? 0;
  return { ...progress, toNextMinor: next - Math.max(0, peakMinor) };
}
