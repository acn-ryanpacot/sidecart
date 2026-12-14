-- SideCart Phase 4b-1: accounts, households and sync storage.
--
-- The app keeps its own SQLite schema; the server stores each synced row as JSON in
-- one table (sync_rows), so app schema changes don't need server migrations.
-- Access: a person sees their own "user" rows and the rows of households they belong
-- to. Rows are never hard-deleted by the app (soft deletes travel as data).

create table public.households (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Household' check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

create table public.sync_rows (
  scope text not null check (scope in ('household', 'user')),
  scope_id uuid not null,
  table_name text not null check (table_name ~ '^[a-z_]{1,40}$'),
  id text not null check (char_length(id) between 1 and 100),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 32768),
  deleted boolean not null default false,
  updated_by uuid,
  -- Arrival time in microseconds; strictly increases per row. Clients pull by it.
  rev bigint not null default 0,
  primary key (scope_id, table_name, id)
);
create index sync_rows_pull_idx on public.sync_rows (scope_id, rev, table_name, id);

-- Membership check without recursing into household_members' own policy.
create function public.is_household_member(p_household uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household and m.user_id = (select auth.uid())
  );
$$;

create function public.can_access_scope(p_scope text, p_scope_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_scope = 'user' then p_scope_id = (select auth.uid())
    when p_scope = 'household' then public.is_household_member(p_scope_id)
    else false
  end;
$$;

-- The server, not the phone, decides arrival order (DECISIONS: D7).
create function public.sync_rows_stamp()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.rev := (extract(epoch from clock_timestamp()) * 1000000)::bigint;
  if tg_op = 'UPDATE' and new.rev <= old.rev then
    new.rev := old.rev + 1;
  end if;
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger sync_rows_stamp
before insert or update on public.sync_rows
for each row execute function public.sync_rows_stamp();

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.sync_rows enable row level security;

create policy "members read their households" on public.households
  for select to authenticated
  using (public.is_household_member(id));

create policy "members read their household's members" on public.household_members
  for select to authenticated
  using (public.is_household_member(household_id));

create policy "read own and household rows" on public.sync_rows
  for select to authenticated
  using (public.can_access_scope(scope, scope_id));

create policy "insert own and household rows" on public.sync_rows
  for insert to authenticated
  with check (public.can_access_scope(scope, scope_id));

create policy "update own and household rows" on public.sync_rows
  for update to authenticated
  using (public.can_access_scope(scope, scope_id))
  with check (public.can_access_scope(scope, scope_id));
-- No delete policy: only account deletion removes rows.

-- The caller's household, created (with them as owner) on first use.
create function public.ensure_household()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hid uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select m.household_id into hid
  from public.household_members m
  where m.user_id = uid
  order by m.joined_at
  limit 1;
  if hid is null then
    insert into public.households (owner_id) values (uid) returning id into hid;
    insert into public.household_members (household_id, user_id, role) values (hid, uid, 'owner');
  end if;
  return hid;
end;
$$;

-- Upserts a batch. A push overwrites the row but keeps JSON keys it doesn't mention,
-- so an older app version can't erase columns it doesn't know. Runs as the caller, so
-- the row policies above apply.
create function public.push_rows(p_rows jsonb)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  r jsonb;
  n integer := 0;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'push_rows takes an array of at most 500 rows' using errcode = '22023';
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    insert into public.sync_rows as s (scope, scope_id, table_name, id, data, deleted)
    values (
      r ->> 'scope',
      (r ->> 'scope_id')::uuid,
      r ->> 'table_name',
      r ->> 'id',
      r -> 'data',
      coalesce((r ->> 'deleted')::boolean, false)
    )
    on conflict (scope_id, table_name, id)
    do update set data = s.data || excluded.data, deleted = excluded.deleted;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Rows after a (rev, table, id) position, oldest first.
create function public.pull_rows(p_rev bigint, p_table text, p_id text, p_limit integer)
returns table (scope text, table_name text, id text, data jsonb, deleted boolean, rev bigint)
language sql stable security invoker set search_path = ''
as $$
  select s.scope, s.table_name, s.id, s.data, s.deleted, s.rev
  from public.sync_rows s
  where s.scope_id in (
      select (select auth.uid())
      union all
      select m.household_id from public.household_members m where m.user_id = (select auth.uid())
    )
    and (s.rev, s.table_name, s.id) > (p_rev, p_table, p_id)
  order by s.rev, s.table_name, s.id
  limit least(greatest(p_limit, 1), 1000);
$$;

-- Deletes the caller's account and everything stored for it: their own rows, and the
-- households they own with all of those households' rows (Google Play requires in-app
-- account deletion). Phones keep their local copy.
create function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  delete from public.sync_rows
  where (scope = 'user' and scope_id = uid)
     or (scope = 'household' and scope_id in (select h.id from public.households h where h.owner_id = uid));
  delete from public.households where owner_id = uid;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.is_household_member(uuid) from public, anon;
revoke all on function public.can_access_scope(text, uuid) from public, anon;
revoke all on function public.ensure_household() from public, anon;
revoke all on function public.push_rows(jsonb) from public, anon;
revoke all on function public.pull_rows(bigint, text, text, integer) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.can_access_scope(text, uuid) to authenticated;
grant execute on function public.ensure_household() to authenticated;
grant execute on function public.push_rows(jsonb) to authenticated;
grant execute on function public.pull_rows(bigint, text, text, integer) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
