import type { SupabaseClient } from '@supabase/supabase-js';

import type { PullCursor, PushRow, RemoteRow, SyncRemote } from './syncRemote';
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

export function supabaseRemote(client: SupabaseClient): SyncRemote {
  return {
    async ensureHousehold() {
      const { data, error } = await client.rpc('ensure_household');
      if (error) throw error;
      return data as string;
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
