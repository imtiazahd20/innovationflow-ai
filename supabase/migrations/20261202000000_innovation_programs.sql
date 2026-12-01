-- InnovationFlow AI, Phase 4: innovation programmes.
--
-- A programme groups several challenges of one workspace under a name, for example
-- "2027 Innovation Week", with optional dates and a public page listing its public challenges.
-- Additive only: one new table and one new, empty column on challenges. No existing data changes.
-- Undo: supabase/rollback/20261202000000_innovation_programs_down.sql

create table public.innovation_programs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 3 and 120),
  description      text check (description is null or char_length(description) <= 2000),
  starts_on        date,
  ends_on          date,
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint innovation_programs_dates_check check (starts_on is null or ends_on is null or ends_on >= starts_on)
);

create index innovation_programs_org_idx on public.innovation_programs (organization_id);

create trigger innovation_programs_set_updated_at
  before update on public.innovation_programs
  for each row execute function public.set_updated_at();

alter table public.innovation_programs enable row level security;

grant select, insert, delete on public.innovation_programs to authenticated;
grant update (name, description, starts_on, ends_on) on public.innovation_programs to authenticated;

-- Same people who manage the workspace's challenges manage its programmes.
create policy "Organisers manage their organisation's programmes"
  on public.innovation_programs for all to authenticated
  using (public.has_org_role(organization_id, array['admin', 'organiser']))
  with check (public.has_org_role(organization_id, array['admin', 'organiser']));

-- New programmes are always recorded as created by the person creating them.
create policy "New programmes are created by the signed-in person"
  on public.innovation_programs as restrictive for insert to authenticated
  with check (created_by = (select auth.uid()));

-- Which programme a challenge belongs to (optional). Deleting a programme keeps its challenges.
alter table public.challenges
  add column program_id uuid references public.innovation_programs (id) on delete set null;

create index challenges_program_idx on public.challenges (program_id);

-- A challenge can only join a programme of its own workspace. If the challenge moves to
-- another workspace, it leaves the programme instead of failing.
create or replace function public.challenges_program_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if new.program_id is null then
    return new;
  end if;
  select p.organization_id into v_org from public.innovation_programs p where p.id = new.program_id;
  if v_org is distinct from new.organization_id then
    if tg_op = 'UPDATE' and new.organization_id is distinct from old.organization_id
       and new.program_id is not distinct from old.program_id then
      new.program_id := null;
    else
      raise exception 'A challenge can only join a programme of its own workspace'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger challenges_program_check
  before insert or update of program_id, organization_id on public.challenges
  for each row execute function public.challenges_program_check();

-- Activity ---------------------------------------------------------------------------------------
create or replace function public.programs_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.organization_id, 'program.created',
      'Created the programme "' || new.name || '"', '/dashboard/programs/' || new.id);
    return new;
  end if;
  if tg_op = 'DELETE' then
    perform public.log_activity(old.organization_id, 'program.deleted',
      'Deleted the programme "' || old.name || '"');
    return old;
  end if;
  if (new.name, new.description, new.starts_on, new.ends_on)
     is distinct from (old.name, old.description, old.starts_on, old.ends_on) then
    perform public.log_activity(new.organization_id, 'program.edited',
      'Edited the programme "' || new.name || '"', '/dashboard/programs/' || new.id);
  end if;
  return new;
end;
$$;

create trigger programs_activity
  after insert or update or delete on public.innovation_programs
  for each row execute function public.programs_activity();

-- Adding or removing a challenge. Not logged when it only happens because the programme was
-- deleted (that is already logged once) or the challenge moved workspace.
create or replace function public.challenges_program_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if new.program_id is not distinct from old.program_id
     or new.organization_id is distinct from old.organization_id then
    return new;
  end if;
  if new.program_id is not null then
    select p.name into v_name from public.innovation_programs p where p.id = new.program_id;
    perform public.log_activity(new.organization_id, 'program.challenge_added',
      'Added "' || new.title || '" to the programme "' || v_name || '"', '/dashboard/programs/' || new.program_id);
  else
    select p.name into v_name from public.innovation_programs p where p.id = old.program_id;
    if v_name is not null then
      perform public.log_activity(new.organization_id, 'program.challenge_removed',
        'Removed "' || new.title || '" from the programme "' || v_name || '"', '/dashboard/programs/' || old.program_id);
    end if;
  end if;
  return new;
end;
$$;

create trigger challenges_program_activity
  after update of program_id on public.challenges
  for each row execute function public.challenges_program_activity();

-- Public programme page --------------------------------------------------------------------------
-- Answers only while the programme has at least one public challenge (published, active or
-- completed), and lists only those. Drafts and archived challenges never appear.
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
    and exists (select 1 from public.challenges c
                where c.program_id = p.id and public.challenge_is_public(c.status));
$$;

revoke all on function public.get_public_program(uuid) from public;
grant execute on function public.get_public_program(uuid) to anon, authenticated;

-- The public challenge page links back to its programme when the programme page is public.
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
  where c.id = p_id and public.challenge_is_public(c.status);
$$;

notify pgrst, 'reload schema';
