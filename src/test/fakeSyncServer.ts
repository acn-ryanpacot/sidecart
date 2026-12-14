import { compareCursor } from '@/features/sync/services/syncEngine';
import type {
  HouseholdInfo,
  PullCursor,
  PushRow,
  RemoteRow,
  SyncRemote,
} from '@/features/sync/services/syncRemote';

interface StoredRow extends RemoteRow {
  scopeId: string;
}

interface Membership {
  householdId: string;
  role: 'owner' | 'member';
  joinedAt: number;
}

/**
 * In-memory stand-in for the Supabase side, with the same rules as supabase/migrations
 * (checked for real by `npm run test:server`): each user sees their own rows plus their
 * household's, a push overwrites but keeps keys it doesn't mention, `rev` grows with every
 * write, and invites/leaving/removal behave like the SQL functions.
 */
export class FakeSyncServer {
  readonly rows = new Map<string, StoredRow>();
  /** userId → membership. One household per person. */
  readonly members = new Map<string, Membership>();
  readonly invites = new Map<string, { householdId: string; usedBy: string | null }>();
  offline = false;
  pushes = 0;
  private rev = 1_000_000;
  private seq = 0;
  private listeners = new Map<string, Set<() => void>>();

  private householdOf(userId: string): string | undefined {
    return this.members.get(userId)?.householdId;
  }

  private visible(userId: string, row: { scope: string; scopeId: string }): boolean {
    return row.scope === 'user' ? row.scopeId === userId : row.scopeId === this.householdOf(userId);
  }

  private ensure(userId: string): string {
    const existing = this.householdOf(userId);
    if (existing) return existing;
    const id = `household-${userId}-${++this.seq}`;
    this.members.set(userId, { householdId: id, role: 'owner', joinedAt: this.seq });
    return id;
  }

  private notify(householdId: string): void {
    for (const fn of this.listeners.get(householdId) ?? []) fn();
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
        return this.ensure(userId);
      },
      householdInfo: async (): Promise<HouseholdInfo> => {
        check();
        const householdId = this.ensure(userId);
        const members = [...this.members.entries()]
          .filter(([, m]) => m.householdId === householdId)
          .sort((a, b) => a[1].joinedAt - b[1].joinedAt)
          .map(([id, m]) => ({
            userId: id,
            email: `${id}@example.com`,
            role: m.role,
            joinedAt: m.joinedAt,
          }));
        return { householdId, members };
      },
      createInvite: async () => {
        check();
        const m = this.members.get(userId);
        if (m?.role !== 'owner') throw new Error('only the household owner can invite');
        const code = `CODE${String(++this.seq).padStart(4, '2')}`;
        this.invites.set(code, { householdId: m.householdId, usedBy: null });
        return code;
      },
      acceptInvite: async (raw: string) => {
        check();
        const code = raw.trim().toUpperCase();
        const invite = this.invites.get(code);
        if (!invite || invite.usedBy) throw new Error('invite not valid');
        const old = this.members.get(userId);
        if (old?.householdId === invite.householdId) throw new Error('already a member');
        if (old) {
          const others = [...this.members.entries()].some(
            ([id, m]) => id !== userId && m.householdId === old.householdId,
          );
          if (old.role !== 'owner' || others) throw new Error('leave your current household first');
        }
        invite.usedBy = userId;
        this.members.set(userId, {
          householdId: invite.householdId,
          role: 'member',
          joinedAt: ++this.seq,
        });
        if (old) {
          for (const [key, row] of [...this.rows.entries()]) {
            if (row.scope !== 'household' || row.scopeId !== old.householdId) continue;
            this.rows.delete(key);
            this.rev += 1000;
            const moved = { ...row, scopeId: invite.householdId, rev: this.rev };
            this.rows.set(`${moved.scopeId}|${moved.table}|${moved.id}`, moved);
          }
        }
        this.notify(invite.householdId);
        return invite.householdId;
      },
      leaveHousehold: async () => {
        check();
        const m = this.members.get(userId);
        if (m?.role === 'owner') throw new Error('the owner cannot leave');
        this.members.delete(userId);
      },
      removeMember: async (other: string) => {
        check();
        const me = this.members.get(userId);
        const them = this.members.get(other);
        if (me?.role !== 'owner' || other === userId) throw new Error('not allowed');
        if (them?.householdId === me.householdId && them.role === 'member') {
          this.members.delete(other);
        }
      },
      subscribe: (householdId: string, onChange: () => void) => {
        const set = this.listeners.get(householdId) ?? new Set();
        set.add(onChange);
        this.listeners.set(householdId, set);
        return () => set.delete(onChange);
      },
      push: async (rows: PushRow[]) => {
        check();
        await hooks.beforePush?.();
        this.pushes++;
        const touched = new Set<string>();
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
          if (r.scope === 'household') touched.add(r.scopeId);
        }
        for (const h of touched) this.notify(h);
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
