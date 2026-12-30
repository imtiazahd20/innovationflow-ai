-- Undo 20261231000000_governance_team.sql. Paused people get their access back (the pause
-- list is dropped); roles are untouched. Audit entries already written stay.


create or replace function public.has_org_role(p_org uuid, p_roles text[])
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = auth.uid() and m.role = any (p_roles));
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
    where m.organization_id = p_org and m.user_id = auth.uid());
$$;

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
  if p_role = 'admin' and (
       select count(*) from public.organization_members m
       where m.organization_id = p_org and m.role = 'admin') <= 1 then
    return 'last-admin';
  end if;
  delete from public.organization_members m
  where m.organization_id = p_org and m.user_id = p_user and m.role = p_role;
  return case when found then 'ok' else 'not-found' end;
end;
$$;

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
    insert into public.organizations (name, created_by)
    values (coalesce(nullif(split_part(v_email, '@', 1), ''), 'My') || '''s workspace', v_user)
    returning id into v_org;
    insert into public.organization_members (organization_id, user_id, role, email)
    values (v_org, v_user, 'admin', v_email);
  end if;
  return v_org;
end;
$$;

create or replace function public.members_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.organization_id, 'member.joined',
      coalesce(nullif(new.email, ''), 'Someone') || ' joined as ' || public.org_roles_label(new.role),
      '/dashboard/organizations/' || new.organization_id);
    perform public.notify_roles(new.organization_id, array['admin'], 'member.joined',
      coalesce(nullif(new.email, ''), 'Someone') || ' joined your workspace as ' || public.org_roles_label(new.role),
      '/dashboard/organizations/' || new.organization_id);
    return new;
  end if;

  perform public.log_activity(old.organization_id, 'member.removed',
    'Removed the ' || public.org_roles_label(old.role) || ' role from ' || coalesce(nullif(old.email, ''), 'a member'),
    '/dashboard/organizations/' || old.organization_id);
  return old;
end;
$$;


drop function if exists public.set_member_paused(uuid, uuid, boolean);
drop function if exists public.add_member_role(uuid, uuid, text);
drop function if exists public.remove_org_person(uuid, uuid);
drop function if exists public.log_sign_in();
drop function if exists public.my_paused_workspaces();
drop function if exists public.active_admin_count(uuid, uuid);
drop table if exists public.organization_member_pauses;
drop function if exists public.is_paused(uuid, uuid);

notify pgrst, 'reload schema';
