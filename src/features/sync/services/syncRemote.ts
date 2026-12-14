import type { SyncScope } from './syncTables';

/** A row as sent to the server. `data` is the local row object (camelCase keys). */
export interface PushRow {
  table: string;
  id: string;
  scope: SyncScope;
  scopeId: string;
  data: Record<string, unknown>;
  deleted: boolean;
}

/** A row as stored on the server. `rev` is the server's arrival time in microseconds. */
export interface RemoteRow {
  table: string;
  id: string;
  scope: SyncScope;
  data: Record<string, unknown>;
  deleted: boolean;
  rev: number;
}

/** Position after the last row pulled; rows are ordered by (rev, table, id). */
export interface PullCursor {
  rev: number;
  table: string;
  id: string;
}

export const START_CURSOR: PullCursor = { rev: 0, table: '', id: '' };

/**
 * The server, as the sync engine sees it. Supabase implements it in the app; tests use
 * an in-memory fake with the same rules. Pushing a row overwrites the server copy
 * (later arrival wins, DECISIONS: D7) but keeps keys the push doesn't mention, so an
 * older app version can't erase columns it doesn't know about.
 */
export interface HouseholdMember {
  userId: string;
  email: string | null;
  role: 'owner' | 'member';
  joinedAt: number;
}

export interface HouseholdInfo {
  householdId: string;
  members: HouseholdMember[];
}

export interface SyncRemote {
  /** The account's household, created on first use. */
  ensureHousehold(): Promise<string>;
  /** The household (created if the person has none) and its members, oldest first. */
  householdInfo(): Promise<HouseholdInfo>;
  /** A one-time code for joining the caller's household. Owner only. */
  createInvite(): Promise<string>;
  /** Joins the household behind the code; the caller's shared rows move with them. */
  acceptInvite(code: string): Promise<string>;
  /** A member leaves; they get a household of their own on the next sync. */
  leaveHousehold(): Promise<void>;
  /** The owner removes a member. */
  removeMember(userId: string): Promise<void>;
  /**
   * Calls `onChange` when the household's rows change on the server (live runs).
   * Returns an unsubscribe function. Optional: the fake server has none.
   */
  subscribe?(householdId: string, onChange: () => void): () => void;
  push(rows: PushRow[]): Promise<void>;
  pull(after: PullCursor, limit: number): Promise<RemoteRow[]>;
}
