import type {
  PullCursor,
  PushRow,
  RemoteRow,
  SyncRemote,
} from '@/features/sync/services/syncRemote';
import { compareCursor } from '@/features/sync/services/syncEngine';

interface StoredRow extends RemoteRow {
  scopeId: string;
}

/**
 * In-memory stand-in for the Supabase sync tables, with the same rules as
 * supabase/migrations: each user sees their own rows plus their household's, a push
 * overwrites but keeps keys it doesn't mention, and `rev` grows with every write.
 */
export class FakeSyncServer {
  readonly rows = new Map<string, StoredRow>();
  readonly households = new Map<string, string>();
  offline = false;
  pushes = 0;
  private rev = 1_000_000;

  private visible(userId: string, row: { scope: string; scopeId: string }): boolean {
    return row.scope === 'user'
      ? row.scopeId === userId
      : row.scopeId === this.households.get(userId);
  }

  live(table: string): StoredRow[] {
    return [...this.rows.values()].filter((r) => r.table === table && !r.deleted);
  }

  client(userId: string, hooks: { beforePush?: () => Promise<void> } = {}): SyncRemote {
    const check = () => {
      if (this.offline) throw new Error('offline');
    };
    return {
      ensureHousehold: async () => {
        check();
        let id = this.households.get(userId);
        if (!id) {
          id = `household-${userId}`;
          this.households.set(userId, id);
        }
        return id;
      },
      push: async (rows: PushRow[]) => {
        check();
        await hooks.beforePush?.();
        this.pushes++;
        for (const r of rows) {
          if (!this.visible(userId, r)) throw new Error(`not allowed: ${r.table}/${r.id}`);
          const key = `${r.scopeId}|${r.table}|${r.id}`;
          const old = this.rows.get(key);
          this.rev += 1000;
          this.rows.set(key, {
            table: r.table,
            id: r.id,
            scope: r.scope,
            scopeId: r.scopeId,
            data: { ...(old?.data ?? {}), ...JSON.parse(JSON.stringify(r.data)) },
            deleted: r.deleted,
            rev: this.rev,
          });
        }
      },
      pull: async (after: PullCursor, limit: number) => {
        check();
        return [...this.rows.values()]
          .filter((r) => this.visible(userId, r))
          .filter((r) => compareCursor({ rev: r.rev, table: r.table, id: r.id }, after) > 0)
          .sort((a, b) => compareCursor(a, b))
          .slice(0, limit)
          .map(({ scopeId: _s, ...r }) => ({ ...r, data: { ...r.data } }));
      },
    };
  }
}
