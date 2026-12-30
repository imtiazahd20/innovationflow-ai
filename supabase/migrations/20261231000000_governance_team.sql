-- Governance, phase 1: Team & roles.
--
-- Adds (nothing is deleted or rewritten):
--   organization_member_pauses   a row here means "this person's access to this workspace is
--                                paused". Paused people keep their roles but can't see or do
--                                anything in the workspace until an admin resumes them.
--   set_member_paused()          admins pause or resume someone (never themselves, never the
--                                last active admin)
--   add_member_role()            admins give an existing member another role
--   remove_org_person()          admins remove someone from the workspace entirely
--   log_sign_in()                the app records a sign-in in the audit log (at most every 10 min)
--   my_paused_workspaces()       lets a paused person see which workspace paused them
--
-- Changes:
--   has_org_role() and is_org_member() ignore paused people, so every existing security rule
--   locks them out without being rewritten.
--   remove_org_member() counts only active admins when protecting the last admin.
--   members_activity() describes role changes and removals clearly in the audit log.
--   ensure_workspace() no longer creates a new workspace for someone who is only paused.

create table public.organization_member_pauses (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  paused_by       uuid references auth.users (id) on delete set null default auth.uid(),
  paused_at       timestamptz not null default now(),
  primary key (organization_id, user_id)
);

alter table public.organization_member_pauses enable row level security;
grant select on public.organization_member_pauses to authenticated;

-- Written only through set_member_paused(); active members see who is paused.
create policy "Members see who is paused in their organisations"
  on public.organization_member_pauses for select to authenticated
  using (public.is_org_member(organization_id));

create or replace function public.is_paused(p_org uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.organization_member_pauses p
                 where p.organization_id = p_org and p.user_id = p_user);
$$;
revoke all on function public.is_paused(uuid, uuid) from public;

-- Permission helpers: same as before, but a paused person has no access ----------------------
create or replace function public.has_org_role(p_org uuid, p_roles text[])
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = auth.uid() and m.role = any (p_roles))
    and not public.is_paused(p_org, auth.uid());
$$;

create or replace function public.is_org_member(p_org uuid)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = auth.uid())
    and not public.is_paused(p_org, auth.uid());
$$;

-- Active admins of a workspace, optionally leaving one person out.
create or replace function public.active_admin_count(p_org uuid, p_except uuid default null)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct m.user_id)::integer
  from public.organization_members m
  where m.organization_id = p_org and m.role = 'admin'
    and m.user_id is distinct from p_except
    and not public.is_paused(p_org, m.user_id);
$$;
revoke all on function public.active_admin_count(uuid, uuid) from public;

-- Removing one role: the last ACTIVE admin can't lose the admin role ---------------------------
create or replace function public.remove_org_member(p_org uuid, p_user uuid, p_role text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_org_role(p_org, array['admin']) then
    return 'forbidden';
  end if;
  if p_role = 'admin' and public.active_admin_count(p_org, p_user) < 1 then
    return 'last-admin';
  end if;
  delete from public.organization_members m
  where m.organization_id = p_org and m.user_id = p_user and m.role = p_role;
  return case when found then 'ok' else 'not-found' end;
end;
$$;

-- Pause or resume a person ---------------------------------------------------------------------
create or replace function public.set_member_paused(p_org uuid, p_user uuid, p_paused boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if not public.has_org_role(p_org, array['admin']) then
    return 'forbidden';
  end if;
  if p_user = auth.uid() then
    return 'self';
  end if;
  select max(m.email) into v_email from public.organization_members m
  where m.organization_id = p_org and m.user_id = p_user;
  if v_email is null then
    return 'not-member';
  end if;

  if p_paused then
    if exists (select 1 from public.organization_members m
               where m.organization_id = p_org and m.user_id = p_user and m.role = 'admin')
       and public.active_admin_count(p_org, p_user) < 1 then
      return 'last-admin';
    end if;
    insert into public.organization_member_pauses (organization_id, user_id)
    values (p_org, p_user)
    on conflict do nothing;
    if found then
      perform public.log_activity(p_org, 'member.paused',
        'Paused access for ' || coalesce(nullif(v_email, ''), 'a member'), '/dashboard/governance/team');
    end if;
  else
    delete from public.organization_member_pauses p
    where p.organization_id = p_org and p.user_id = p_user;
    if found then
      perform public.log_activity(p_org, 'member.resumed',
        'Resumed access for ' || coalesce(nullif(v_email, ''), 'a member'), '/dashboard/governance/team');
    end if;
  end if;
  return 'ok';
end;
$$;
revoke all on function public.set_member_paused(uuid, uuid, boolean) from public;
grant execute on function public.set_member_paused(uuid, uuid, boolean) to authenticated;

-- Give an existing member another role ---------------------------------------------------------
create or replace function public.add_member_role(p_org uuid, p_user uuid, p_role text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_added integer;
begin
  if not public.has_org_role(p_org, array['admin']) then
    return 'forbidden';
  end if;
  if not (p_role = any (public.org_roles())) then
    return 'bad-role';
  end if;
  select max(m.email) into v_email from public.organization_members m
  where m.organization_id = p_org and m.user_id = p_user;
  if v_email is null then
    return 'not-member';
  end if;
  perform set_config('app.role_change', 'on', true);
  insert into public.organization_members (organization_id, user_id, role, email)
  values (p_org, p_user, p_role, v_email)
  on conflict do nothing;
  get diagnostics v_added = row_count;
  perform set_config('app.role_change', '', true);
  return case when v_added > 0 then 'ok' else 'exists' end;
end;
$$;
revoke all on function public.add_member_role(uuid, uuid, text) from public;
grant execute on function public.add_member_role(uuid, uuid, text) to authenticated;

-- Remove a person from the workspace entirely --------------------------------------------------
create or replace function public.remove_org_person(p_org uuid, p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if not public.has_org_role(p_org, array['admin']) then
    return 'forbidden';
  end if;
  if p_user = auth.uid() then
    return 'self';
  end if;
  select max(m.email) into v_email from public.organization_members m
  where m.organization_id = p_org and m.user_id = p_user;
  if v_email is null then
    return 'not-member';
  end if;
  if exists (select 1 from public.organization_members m
             where m.organization_id = p_org and m.user_id = p_user and m.role = 'admin')
     and public.active_admin_count(p_org, p_user) < 1 then
    return 'last-admin';
  end if;

  perform set_config('app.removing_person', 'on', true);
  delete from public.organization_members m where m.organization_id = p_org and m.user_id = p_user;
  delete from public.organization_member_pauses p where p.organization_id = p_org and p.user_id = p_user;
  perform set_config('app.removing_person', '', true);
  perform public.log_activity(p_org, 'member.removed',
    'Removed ' || coalesce(nullif(v_email, ''), 'a member') || ' from the workspace', '/dashboard/governance/team');
  return 'ok';
end;
$$;
revoke all on function public.remove_org_person(uuid, uuid) from public;
grant execute on function public.remove_org_person(uuid, uuid) to authenticated;

-- Clearer audit entries for role changes -------------------------------------------------------
create or replace function public.members_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text;
begin
  if tg_op = 'INSERT' then
    v_who := coalesce(nullif(new.email, ''), 'Someone');
    if coalesce(current_setting('app.role_change', true), '') = 'on' then
      perform public.log_activity(new.organization_id, 'member.role_added',
        'Gave ' || v_who || ' the ' || public.org_roles_label(new.role) || ' role', '/dashboard/governance/team');
      return new;
    end if;
    perform public.log_activity(new.organization_id, 'member.joined',
      v_who || ' joined as ' || public.org_roles_label(new.role), '/dashboard/governance/team');
    perform public.notify_roles(new.organization_id, array['admin'], 'member.joined',
      v_who || ' joined your workspace as ' || public.org_roles_label(new.role), '/dashboard/governance/team');
    return new;
  end if;

  -- remove_org_person() writes one entry for the whole person instead of one per role.
  if coalesce(current_setting('app.removing_person', true), '') = 'on' then
    return old;
  end if;
  perform public.log_activity(old.organization_id, 'member.role_removed',
    'Removed the ' || public.org_roles_label(old.role) || ' role from ' || coalesce(nullif(old.email, ''), 'a member'),
    '/dashboard/governance/team');
  return old;
end;
$$;

-- Sign-ins appear in the audit log of each workspace the person can use -----------------------
create or replace function public.log_sign_in()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  r       record;
begin
  if v_user is null then
    return;
  end if;
  for r in
    select distinct m.organization_id from public.organization_members m
    where m.user_id = v_user and not public.is_paused(m.organization_id, v_user)
  loop
    -- At most one sign-in entry per person per workspace every 10 minutes.
    if not exists (select 1 from public.activity_logs a
                   where a.organization_id = r.organization_id and a.actor_id = v_user
                     and a.action = 'auth.sign_in' and a.created_at > now() - interval '10 minutes') then
      perform public.log_activity(r.organization_id, 'auth.sign_in', 'Signed in as ' || v_email);
    end if;
  end loop;
end;
$$;
revoke all on function public.log_sign_in() from public;
grant execute on function public.log_sign_in() to authenticated;

-- A paused person can see which workspaces paused them (and nothing else about them) -----------
create or replace function public.my_paused_workspaces()
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.name
  from public.organization_member_pauses p
  join public.organizations o on o.id = p.organization_id
  where p.user_id = auth.uid()
  order by o.name;
$$;
revoke all on function public.my_paused_workspaces() from public;
grant execute on function public.my_paused_workspaces() to authenticated;

-- Don't create a fresh workspace for someone who is a member but paused ------------------------
create or replace function public.ensure_workspace()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_org   uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select m.organization_id into v_org
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = v_user and m.role = 'admin'
  order by o.created_at
  limit 1;
  if v_org is null then
    select m.organization_id into v_org from public.organization_members m where m.user_id = v_user limit 1;
  end if;
  if v_org is null then
    insert into public.organizations (name, created_by)
    values (coalesce(nullif(split_part(v_email, '@', 1), ''), 'My') || '''s workspace', v_user)
    returning id into v_org;
    insert into public.organization_members (organization_id, user_id, role, email)
    values (v_org, v_user, 'admin', v_email);
  end if;
  return v_org;
end;
$$;

notify pgrst, 'reload schema';
