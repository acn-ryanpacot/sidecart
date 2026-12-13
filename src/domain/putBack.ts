/**
 * Put-back suggestions (F2): when the cart is over budget, which lines to remove
 * to get back under. `savesMinor` is how much the estimated total drops if the
 * line is removed (tax included), computed by the caller.
 */
export interface PutBackCandidate {
  id: string;
  savesMinor: number;
}

export const MAX_PUT_BACK = 3;

export function putBackSuggestions(
  lines: readonly PutBackCandidate[],
  overMinor: number,
): string[] {
  if (overMinor <= 0) return [];
  const usable = lines.filter((l) => l.savesMinor > 0);
  // Best: the one cheapest line that alone gets back under budget.
  const single = usable
    .filter((l) => l.savesMinor >= overMinor)
    .sort((a, b) => a.savesMinor - b.savesMinor)[0];
  if (single) return [single.id];
  // Otherwise the fewest lines, biggest first, up to MAX_PUT_BACK.
  const picks: string[] = [];
  let covered = 0;
  for (const l of [...usable].sort((a, b) => b.savesMinor - a.savesMinor)) {
    if (picks.length >= MAX_PUT_BACK) break;
    picks.push(l.id);
    covered += l.savesMinor;
    if (covered >= overMinor) return picks;
  }
  return [];
}
