import type { HouseholdMemberView } from './state/syncStore';

/** A short name for a household member: the part of their email before the @. */
export function memberName(member: Pick<HouseholdMemberView, 'email'> | undefined): string | null {
  const local = member?.email?.split('@')[0]?.trim();
  return local ? local : null;
}

export function findMember(
  members: readonly HouseholdMemberView[],
  userId: string | null | undefined,
): HouseholdMemberView | undefined {
  return userId ? members.find((m) => m.userId === userId) : undefined;
}
