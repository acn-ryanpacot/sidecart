import type { SupabaseClient } from '@supabase/supabase-js';

import type { HouseholdInfo, PullCursor, PushRow, RemoteRow, SyncRemote } from './syncRemote';
import type { SyncScope } from './syncTables';

/** SyncRemote over the RPC functions in supabase/migrations. */

const PUSH_CHUNK = 500;

interface PulledRow {
  scope: SyncScope;
  table_name: string;
  id: string;
  data: Record<string, unknown>;
  deleted: boolean;
  rev: number | string;
}

interface MemberRow {
  household_id: string;
  user_id: string;
  email: string | null;
  role: 'owner' | 'member';
  joined_at: string;
}

export function supabaseRemote(client: SupabaseClient): SyncRemote {
  const call = async <T>(fn: string, args?: Record<string, unknown>): Promise<T> => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw error;
    return data as T;
  };
  return {
    ensureHousehold: () => call<string>('ensure_household'),
    async householdInfo(): Promise<HouseholdInfo> {
      const householdId = await call<string>('ensure_household');
      const rows = (await call<MemberRow[] | null>('household_info')) ?? [];
      return {
        householdId,
        members: rows.map((r) => ({
          userId: r.user_id,
          email: r.email,
          role: r.role,
          joinedAt: Date.parse(r.joined_at),
        })),
      };
    },
    createInvite: () => call<string>('create_invite'),
    acceptInvite: (code: string) => call<string>('accept_invite', { p_code: code }),
    leaveHousehold: () => call<void>('leave_household'),
    removeMember: (userId: string) => call<void>('remove_member', { p_user: userId }),
    subscribe(householdId: string, onChange: () => void) {
      const channel = client
        .channel(`household-${householdId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'sync_rows',
            filter: `scope_id=eq.${householdId}`,
          },
          () => onChange(),
        )
        .subscribe();
      return () => {
        void client.removeChannel(channel);
      };
    },
    async push(rows: PushRow[]) {
      for (let i = 0; i < rows.length; i += PUSH_CHUNK) {
        const chunk = rows.slice(i, i + PUSH_CHUNK).map((r) => ({
          scope: r.scope,
          scope_id: r.scopeId,
          table_name: r.table,
          id: r.id,
          data: r.data,
          deleted: r.deleted,
        }));
        const { error } = await client.rpc('push_rows', { p_rows: chunk });
        if (error) throw error;
      }
    },
    async pull(after: PullCursor, limit: number): Promise<RemoteRow[]> {
      const { data, error } = await client.rpc('pull_rows', {
        p_rev: after.rev,
        p_table: after.table,
        p_id: after.id,
        p_limit: limit,
      });
      if (error) throw error;
      return ((data ?? []) as PulledRow[]).map((r) => ({
        table: r.table_name,
        id: r.id,
        scope: r.scope,
        data: r.data,
        deleted: r.deleted,
        rev: Number(r.rev),
      }));
    },
  };
}
