/**
 * Side quests (F1): one optional challenge per run. They earn XP and the Quest
 * Master badge, never savings.
 */
export const QUEST_IDS = ['noSnacks', 'beatLastTime', 'couponHunter', 'stickToList'] as const;
export type QuestId = (typeof QUEST_IDS)[number];

export interface QuestDef {
  id: QuestId;
  xp: number;
  /** What the quest needs to make sense for a run. */
  needs: 'nothing' | 'previousRun' | 'list';
}

export const QUESTS: readonly QuestDef[] = [
  { id: 'noSnacks', xp: 50, needs: 'nothing' },
  { id: 'beatLastTime', xp: 50, needs: 'previousRun' },
  { id: 'couponHunter', xp: 30, needs: 'nothing' },
  { id: 'stickToList', xp: 40, needs: 'list' },
];

export const COUPON_HUNTER_COUNT = 2;

export function isQuestId(id: string | null | undefined): id is QuestId {
  return !!id && (QUEST_IDS as readonly string[]).includes(id);
}

export function questDef(id: QuestId): QuestDef {
  return QUESTS.find((q) => q.id === id) ?? QUESTS[0]!;
}

/** Quests that can be picked for a new run. */
export function availableQuests(ctx: { hasPreviousRun: boolean; hasList: boolean }): QuestDef[] {
  return QUESTS.filter(
    (q) =>
      q.needs === 'nothing' ||
      (q.needs === 'previousRun' && ctx.hasPreviousRun) ||
      (q.needs === 'list' && ctx.hasList),
  );
}

export interface QuestFacts {
  /** Category slug of each line in the cart (null when uncategorised). */
  lineCategorySlugs: readonly (string | null)[];
  /** Lines with an item discount. */
  discountedLines: number;
  couponApplied: boolean;
  actualTotalMinor: number;
  /** Actual total of the previous completed run at the same store, if any. */
  previousActualMinor: number | null;
  hasList: boolean;
  /** Lines that came from the run's shopping list. */
  linesFromList: number;
}

export function isQuestCompleted(id: QuestId, f: QuestFacts): boolean {
  const lines = f.lineCategorySlugs.length;
  switch (id) {
    case 'noSnacks':
      return lines > 0 && !f.lineCategorySlugs.includes('snacks');
    case 'beatLastTime':
      return f.previousActualMinor !== null && f.actualTotalMinor < f.previousActualMinor;
    case 'couponHunter':
      return f.discountedLines + (f.couponApplied ? 1 : 0) >= COUPON_HUNTER_COUNT;
    case 'stickToList':
      return f.hasList && lines > 0 && f.linesFromList === lines;
  }
}

/** Total XP from completed quests. */
export function questXp(completed: readonly QuestId[]): number {
  return completed.reduce((sum, id) => sum + questDef(id).xp, 0);
}
