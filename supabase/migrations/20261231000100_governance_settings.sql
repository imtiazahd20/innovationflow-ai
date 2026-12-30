-- Governance, phase 2: Controls and AI settings.
--
-- Adds organization_settings: one row per workspace, created the first time an admin saves.
-- Until then every workspace uses the defaults below, which match how the app worked before,
-- so nothing changes for anyone until an admin flips a switch.
--
--   public_pages    challenge and programme pages are visible to the public
--   ideas_open      the public can submit new ideas
--   comments_open   idea submitters can comment in the discussion (judges and organisers always can)
--   ai_enabled      AI drafting is available in this workspace
--   ai_model        auto (main model, falling back to the light one), main, or light
--
-- The switches are enforced by the database, not just hidden in the app:
--   public pages off  -> get_public_challenge / get_public_program return nothing (page not found)
--   ideas off         -> a trigger on ideas refuses new rows ('ideas-closed')
--   comments off      -> a trigger on idea_comments refuses submitters' comments ('comments-closed')
-- Admins change settings through update_org_settings(); each change is written to the audit log.

create table public.organization_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  public_pages    boolean not null default true,
  ideas_open      boolean not null default true,
  comments_open   boolean not null default true,
  ai_enabled      boolean not null default true,
  ai_model        text not null default 'auto' check (ai_model in ('auto', 'main', 'light')),
  updated_by      uuid references auth.users (id) on delete set null,
  updated_at      timestamptz not null default now()
);

alter table public.organization_settings enable row level security;
grant select on public.organization_settings to authenticated;

create policy "Members read their workspace's settings"
  on public.organization_settings for select to authenticated
  using (public.is_org_member(organization_id));

-- The settings in force for a workspace: its saved row, or the defaults --------------------------
create or replace function public.org_settings(p_org uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'public_pages',  coalesce(s.public_pages, true),
    'ideas_open',    coalesce(s.ideas_open, true),
    'comments_open', coalesce(s.comments_open, true),
    'ai_enabled',    coalesce(s.ai_enabled, true),
    'ai_model',      coalesce(s.ai_model, 'auto'),
    'updated_at',    s.updated_at)
  from (select 1) one
  left join public.organization_settings s on s.organization_id = p_org;
$$;
revoke all on function public.org_settings(uuid) from public;

create or replace function public.org_flag(p_org uuid, p_flag text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((public.org_settings(p_org) ->> p_flag)::boolean, true) $$;
revoke all on function public.org_flag(uuid, text) from public;

-- Admins save settings. Only the keys given change; unknown keys are ignored. --------------------
create or replace function public.update_org_settings(p_org uuid, p_changes jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after  jsonb;
  v_model  text := p_changes ->> 'ai_model';
  v_labels text[] := array[]::text[];
  k        text;
begin
  if not public.has_org_role(p_org, array['admin']) then
    return 'forbidden';
  end if;
  if v_model is not null and v_model not in ('auto', 'main', 'light') then
    return 'bad-model';
  end if;

  v_before := public.org_settings(p_org);
  insert into public.organization_settings (organization_id, public_pages, ideas_open, comments_open, ai_enabled, ai_model, updated_by, updated_at)
  values (
    p_org,
    coalesce((p_changes ->> 'public_pages')::boolean, (v_before ->> 'public_pages')::boolean),
    coalesce((p_changes ->> 'ideas_open')::boolean, (v_before ->> 'ideas_open')::boolean),
    coalesce((p_changes ->> 'comments_open')::boolean, (v_before ->> 'comments_open')::boolean),
    coalesce((p_changes ->> 'ai_enabled')::boolean, (v_before ->> 'ai_enabled')::boolean),
    coalesce(v_model, v_before ->> 'ai_model'),
    auth.uid(), now())
  on conflict (organization_id) do update set
    public_pages = excluded.public_pages, ideas_open = excluded.ideas_open,
    comments_open = excluded.comments_open, ai_enabled = excluded.ai_enabled,
    ai_model = excluded.ai_model, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  v_after := public.org_settings(p_org);

  foreach k in array array['public_pages', 'ideas_open', 'comments_open', 'ai_enabled', 'ai_model'] loop
    if v_before -> k is distinct from v_after -> k then
      v_labels := v_labels || (case k
        when 'public_pages'  then 'public pages '
        when 'ideas_open'    then 'new ideas '
        when 'comments_open' then 'submitter comments '
        when 'ai_enabled'    then 'AI drafting '
        else 'AI model ' end
        || case when k = 'ai_model' then 'set to ' || (v_after ->> k)
                when (v_after ->> k)::boolean then 'on' else 'off' end);
    end if;
  end loop;
  if array_length(v_labels, 1) > 0 then
    perform public.log_activity(p_org, 'settings.updated',
      'Changed settings: ' || array_to_string(v_labels, ', '), '/dashboard/governance');
  end if;
  return 'ok';
end;
$$;
revoke all on function public.update_org_settings(uuid, jsonb) from public;
grant execute on function public.update_org_settings(uuid, jsonb) to authenticated;

-- Ideas: refused while the workspace isn't accepting them ----------------------------------------
create or replace function public.ideas_respect_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.org_flag((select c.organization_id from public.challenges c where c.id = new.challenge_id), 'ideas_open') then
    raise exception 'ideas-closed' using errcode = 'P0001', hint = 'This workspace is not accepting new ideas right now.';
  end if;
  return new;
end;
$$;

create trigger ideas_respect_settings
  before insert on public.ideas
  for each row execute function public.ideas_respect_settings();

-- Comments: submitters can't comment while comments are closed -------------------------------------
create or replace function public.comments_respect_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.author_role = 'submitter' and not public.org_flag((
       select c.organization_id from public.ideas i join public.challenges c on c.id = i.challenge_id
       where i.id = new.idea_id), 'comments_open') then
    raise exception 'comments-closed' using errcode = 'P0001', hint = 'Comments from participants are switched off right now.';
  end if;
  return new;
end;
$$;

create trigger comments_respect_settings
  before insert on public.idea_comments
  for each row execute function public.comments_respect_settings();

-- Public pages: same as before, plus the workspace's switch -----------------------------------------
create or replace function public.get_public_challenge(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id,
    'title', c.title,
    'status', c.status,
    'business_problem', c.business_problem,
    'objectives', c.objectives,
    'target_participants', c.target_participants,
    'deadline', c.deadline,
    'brief', c.brief,
    'audience', c.audience,
    'delivery', c.delivery,
    'venue', c.venue,
    'online_link', c.online_link,
    'eligibility', c.eligibility,
    'team_structure', c.team_structure,
    'submission_requirements', c.submission_requirements,
    'ideas_open', public.org_flag(c.organization_id, 'ideas_open'),
    'program', (select jsonb_build_object('id', p.id, 'name', p.name)
                from public.innovation_programs p where p.id = c.program_id),
    'criteria', coalesce((
      select jsonb_agg(jsonb_build_object('name', k.name, 'description', k.description, 'weight', k.weight)
                       order by k.position)
      from public.judging_criteria k where k.challenge_id = c.id
    ), '[]'::jsonb),
    'phases', coalesce((
      select jsonb_agg(jsonb_build_object('name', ph.name, 'description', ph.description,
                                          'starts_on', ph.starts_on, 'ends_on', ph.ends_on)
                       order by ph.position)
      from public.timeline_phases ph where ph.challenge_id = c.id
    ), '[]'::jsonb)
  )
  from public.challenges c
  where c.id = p_id and public.challenge_is_public(c.status)
    and public.org_flag(c.organization_id, 'public_pages');
$$;

create or replace function public.get_public_program(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'description', p.description,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'challenges', (
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'status', c.status,
                                          'deadline', c.deadline)
                       order by c.deadline, c.title)
      from public.challenges c
      where c.program_id = p.id and public.challenge_is_public(c.status)
    )
  )
  from public.innovation_programs p
  where p.id = p_id
    and public.org_flag(p.organization_id, 'public_pages')
    and exists (select 1 from public.challenges c
                where c.program_id = p.id and public.challenge_is_public(c.status));
$$;

notify pgrst, 'reload schema';
