/**
 * Budget alert thresholds. Each threshold fires once per run and re-arms only
 * after usage drops back below it. State is a bitmask so it can live on the run row
 * and survive the app being killed.
 */

export interface AlertEvaluation {
  /** Thresholds (bps) crossed by this change, ascending. */
  newlyCrossed: number[];
  /** Bitmask to persist: bit i set = thresholds[i] has fired and not re-armed. */
  firedMask: number;
}

export const MAX_THRESHOLDS = 8;

export function normalizeThresholds(thresholdsBps: readonly number[]): number[] {
  return [...new Set(thresholdsBps.filter((t) => Number.isInteger(t) && t > 0))]
    .sort((a, b) => a - b)
    .slice(0, MAX_THRESHOLDS);
}

/**
 * @param usageBps current budget usage after the change
 * @param firedMask mask persisted before the change
 * @param thresholdsBps thresholds in bps (sorted ascending by normalizeThresholds)
 */
export function evaluateAlerts(
  usageBps: number,
  firedMask: number,
  thresholdsBps: readonly number[],
): AlertEvaluation {
  const thresholds = normalizeThresholds(thresholdsBps);
  let mask = firedMask;
  const newlyCrossed: number[] = [];
  thresholds.forEach((t, i) => {
    const bit = 1 << i;
    if (usageBps >= t) {
      if ((mask & bit) === 0) {
        newlyCrossed.push(t);
        mask |= bit;
      }
    } else {
      mask &= ~bit;
    }
  });
  return { newlyCrossed, firedMask: mask };
}
