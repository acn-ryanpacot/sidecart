import { eq, isNull, or, type SQL } from 'drizzle-orm';

import { runs } from '../schema';

import { getSyncValue } from './syncStateRepo';

/**
 * Levels, badges, streaks, goals, quests and spending count the runs this person finished
 * (DECISIONS: Phase 4b, decision B). Household runs others finished still show in history.
 * `personId` is the last account signed in on this phone; runs from before any sign-in
 * have no `completedBy` and are this person's.
 */
export async function myRunsOnly(): Promise<SQL | undefined> {
  const me = await getSyncValue('personId');
  return me ? or(isNull(runs.completedBy), eq(runs.completedBy, me)) : undefined;
}
