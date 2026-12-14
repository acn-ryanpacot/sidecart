-- SideCart Phase 4b-2: household invites, membership changes and live updates.
--
-- One household per person. The owner (who needs level 6 in the app) invites people with a
-- one-time code that expires after 7 days. Joining moves the joiner's shared rows into the
-- new household. Members can leave; the owner can remove members. Anyone who ends up
-- without a household gets a new one of their own from ensure_household().

create table public.household_invites (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz
);
create index household_invites_household_idx on public.household_invites (household_id);

alter table public.household_invites enable row level security;
-- Invites are only read and written through the functions below.

-- The caller's household id and role, or nothing.
create function public.my_membership()
returns table (household_id uuid, role text)
language sql stable security definer set search_path = ''
as $$
  select m.household_id, m.role
  from public.household_members m
  where m.user_id = (select auth.uid())
  order by m.joined_at
  limit 1;
$$;

-- Members of the caller's household, with their emails, for the household screen.
create function public.household_info()
returns table (household_id uuid, user_id uuid, email text, role text, joined_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.household_id, m.user_id, u.email::text, m.role, m.joined_at
  from public.household_members m
  join auth.users u on u.id = m.user_id
  where m.household_id = (select h.household_id from public.my_membership() h)
  order by m.joined_at;
$$;

-- A new one-time invite code for the caller's household. Owner only.
create function public.create_invite()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hid uuid;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  new_code text;
  i integer;
begin
  select m.household_id into hid
  from public.household_members m
  where m.user_id = uid and m.role = 'owner';
  if hid is null then
    raise exception 'only the household owner can invite' using errcode = '42501';
  end if;
  if (select count(*) from public.household_invites v
      where v.household_id = hid and v.used_by is null and v.expires_at > now()) >= 10 then
    raise exception 'too many open invites' using errcode = '54000';
  end if;
  loop
    new_code := '';
    for i in 1..8 loop
      new_code := new_code || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
    end loop;
    begin
      insert into public.household_invites (code, household_id, created_by)
      values (new_code, hid, uid);
      return new_code;
    exception when unique_violation then
      -- try another code
    end;
  end loop;
end;
$$;

-- Joins the household behind `p_code`. The caller's own shared rows move with them, and
-- their old household (theirs alone) is removed. Returns the new household id.
create function public.accept_invite(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  inv public.household_invites%rowtype;
  old_hid uuid;
  old_role text;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select * into inv from public.household_invites v
  where v.code = upper(trim(p_code))
  for update;
  if not found or inv.used_by is not null or inv.expires_at <= now() then
    raise exception 'invite not valid' using errcode = 'P0002';
  end if;
  select m.household_id, m.role into old_hid, old_role
  from public.household_members m where m.user_id = uid;
  if old_hid = inv.household_id then
    raise exception 'already a member' using errcode = '23505';
  end if;
  if old_hid is not null and (
    old_role <> 'owner'
    or exists (select 1 from public.household_members m
               where m.household_id = old_hid and m.user_id <> uid)
  ) then
    raise exception 'leave your current household first' using errcode = '55000';
  end if;

  update public.household_invites set used_by = uid, used_at = now() where code = inv.code;
  insert into public.household_members (household_id, user_id, role)
  values (inv.household_id, uid, 'member');
  if old_hid is not null then
    -- Moving bumps rev, so the household's other phones pull the newcomer's rows.
    update public.sync_rows set scope_id = inv.household_id
    where scope = 'household' and scope_id = old_hid;
    delete from public.households where id = old_hid;
  end if;
  return inv.household_id;
end;
$$;

-- A member leaves. Their contributions stay with the household; they get a new household
-- of their own on their next sync. The owner can't leave (they remove members instead).
create function public.leave_household()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if exists (select 1 from public.household_members m where m.user_id = uid and m.role = 'owner') then
    raise exception 'the owner cannot leave' using errcode = '42501';
  end if;
  delete from public.household_members where user_id = uid;
end;
$$;

-- The owner removes a member.
create function public.remove_member(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hid uuid;
begin
  select m.household_id into hid
  from public.household_members m where m.user_id = uid and m.role = 'owner';
  if hid is null or p_user = uid then
    raise exception 'only the owner can remove other members' using errcode = '42501';
  end if;
  delete from public.household_members
  where household_id = hid and user_id = p_user and role = 'member';
end;
$$;

revoke all on function public.my_membership() from public, anon;
revoke all on function public.household_info() from public, anon;
revoke all on function public.create_invite() from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.leave_household() from public, anon;
revoke all on function public.remove_member(uuid) from public, anon;
grant execute on function public.my_membership() to authenticated;
grant execute on function public.household_info() to authenticated;
grant execute on function public.create_invite() to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.leave_household() to authenticated;
grant execute on function public.remove_member(uuid) to authenticated;

-- Live updates for shared runs: phones subscribe to their household's sync_rows changes
-- (row-level security decides who receives what). Skipped where the publication doesn't
-- exist, such as the in-memory test database.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.sync_rows;
  end if;
end;
$$;
