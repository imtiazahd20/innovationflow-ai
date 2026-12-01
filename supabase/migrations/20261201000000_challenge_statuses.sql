-- InnovationFlow AI, Phase 4: the challenge lifecycle.
--
--   draft      private, being prepared
--   published  public page is live and announces the challenge; ideas are not open yet
--   active     ideas are open until the deadline
--   completed  public page stays up; ideas are closed; discussion and judging carry on
--   archived   hidden again (like a draft) and filed away on the dashboard
--
-- Before this change "published" meant "open for ideas", so every published challenge
-- becomes "active" here and behaves exactly as before (owner's decision, 1 Dec 2026).
-- Nothing else in the data changes. Undo: supabase/rollback/20261201000000_challenge_statuses_down.sql

-- Which statuses mean what, in one place ---------------------------------------------------------
create or replace function public.challenge_is_public(p_status text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_status in ('published', 'active', 'completed') $$;

create or replace function public.challenge_accepts_ideas(p_status text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_status = 'active' $$;

-- The new allowed values ---------------------------------------------------------------------------
alter table public.challenges drop constraint if exists challenges_status_check;
alter table public.challenges add constraint challenges_status_check
  check (status in ('draft', 'published', 'active', 'completed', 'archived'));

-- Activity wording for every move (replaces the published/unpublished-only version) --------------
create or replace function public.challenges_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link text;
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.organization_id, 'challenge.created',
      'Created the challenge "' || new.title || '"', '/dashboard/challenges/' || new.id);
    return new;
  end if;

  if tg_op = 'DELETE' then
    perform public.log_activity(old.organization_id, 'challenge.deleted',
      'Deleted the challenge "' || old.title || '"');
    return old;
  end if;

  v_link := '/dashboard/challenges/' || new.id;
  -- The one-off relabelling below is not something a person did, so it isn't logged.
  if new.status is distinct from old.status
     and coalesce(current_setting('app.status_backfill', true), '') <> 'on' then
    perform public.log_activity(new.organization_id,
      case new.status
        when 'published' then 'challenge.published'
        when 'active'    then 'challenge.opened'
        when 'completed' then 'challenge.completed'
        when 'archived'  then 'challenge.archived'
        else 'challenge.unpublished'
      end,
      case new.status
        when 'published' then 'Published "' || new.title || '"'
        when 'active'    then 'Opened "' || new.title || '" for ideas'
        when 'completed' then 'Marked "' || new.title || '" as completed'
        when 'archived'  then 'Archived "' || new.title || '"'
        else 'Moved "' || new.title || '" back to draft'
      end,
      v_link);
  end if;
  if (new.title, new.business_problem, new.objectives, new.target_participants, new.deadline)
     is distinct from (old.title, old.business_problem, old.objectives, old.target_participants, old.deadline) then
    perform public.log_activity(new.organization_id, 'challenge.edited', 'Edited "' || new.title || '"', v_link);
  end if;
  if new.brief is distinct from old.brief then
    perform public.log_activity(new.organization_id, 'plan.updated',
      'Updated the brief, criteria and timeline of "' || new.title || '"', v_link);
  end if;
  if new.organization_id is distinct from old.organization_id then
    perform public.log_activity(old.organization_id, 'challenge.moved',
      'Moved "' || new.title || '" to another workspace');
    perform public.log_activity(new.organization_id, 'challenge.moved',
      'Moved "' || new.title || '" into this workspace', v_link);
  end if;
  return new;
end;
$$;

-- Keep today's behaviour: "published" used to mean "open for ideas" --------------------------------
select set_config('app.status_backfill', 'on', true);
update public.challenges set status = 'active' where status = 'published';
select set_config('app.status_backfill', 'off', true);

-- Public page: shown for published, active and completed; now also says which ----------------------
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
    'criteria', coalesce((
      select jsonb_agg(jsonb_build_object('name', k.name, 'description', k.description, 'weight', k.weight)
                       order by k.position)
      from public.judging_criteria k where k.challenge_id = c.id
    ), '[]'::jsonb),
    'phases', coalesce((
      select jsonb_agg(jsonb_build_object('name', p.name, 'description', p.description,
                                          'starts_on', p.starts_on, 'ends_on', p.ends_on)
                       order by p.position)
      from public.timeline_phases p where p.challenge_id = c.id
    ), '[]'::jsonb)
  )
  from public.challenges c
  where c.id = p_id and public.challenge_is_public(c.status);
$$;

-- Submitting: only while active. Published says "not open yet", completed says "closed" ------------
create or replace function public.submit_idea(
  p_challenge_id uuid,
  p_name         text,
  p_email        text,
  p_title        text,
  p_description  text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deadline date;
  v_status   text;
  v_token    uuid;
begin
  select c.deadline, c.status into v_deadline, v_status
  from public.challenges c where c.id = p_challenge_id;

  if not found or not public.challenge_is_public(v_status) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_status = 'published' then
    return jsonb_build_object('status', 'not_open');
  end if;
  if not public.challenge_accepts_ideas(v_status) or current_date > v_deadline then
    return jsonb_build_object('status', 'closed');
  end if;
  if (select count(*) from public.ideas i where i.challenge_id = p_challenge_id) >= 500 then
    return jsonb_build_object('status', 'full');
  end if;
  if exists (
    select 1 from public.ideas i
    where i.challenge_id = p_challenge_id
      and lower(i.submitter_email) = lower(btrim(p_email))
      and lower(i.title) = lower(btrim(p_title))
  ) then
    return jsonb_build_object('status', 'duplicate');
  end if;

  insert into public.ideas (challenge_id, submitter_name, submitter_email, title, description)
  values (p_challenge_id, btrim(p_name), btrim(p_email), btrim(p_title), btrim(p_description))
  returning thread_token into v_token;
  return jsonb_build_object('status', 'ok', 'token', v_token);
end;
$$;

-- Submitters' private discussion links work while the challenge is public (incl. completed) -------
create or replace function public.discussion_viewer(p_challenge_id uuid, p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role  text;
  v_idea  record;
  v_email text;
begin
  if p_token is not null then
    select i.id, i.submitter_name into v_idea
    from public.ideas i
    join public.challenges c on c.id = i.challenge_id
    where i.thread_token = p_token and i.challenge_id = p_challenge_id
      and public.challenge_is_public(c.status);
    if found then
      return jsonb_build_object('role', 'submitter', 'name', v_idea.submitter_name, 'idea_id', v_idea.id);
    end if;
    return null;
  end if;

  if auth.uid() is not null then
    v_role := public.judging_role(p_challenge_id);
    if v_role is not null then
      v_email := coalesce(auth.jwt() ->> 'email', 'judge');
      return jsonb_build_object('role', v_role, 'name', left(split_part(v_email, '@', 1), 100), 'idea_id', null);
    end if;
  end if;
  return null;
end;
$$;

notify pgrst, 'reload schema';
