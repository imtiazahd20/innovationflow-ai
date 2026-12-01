-- Undo 20261201000000_challenge_statuses.sql.
--
-- The old model only knew draft and published (= open for ideas), so statuses collapse:
-- published and active -> published, completed -> published (its deadline still closes it),
-- archived -> draft. Every other piece of data is untouched.

-- Data first, while the newer activity trigger still knows to skip this relabelling.
select set_config('app.status_backfill', 'on', true);
update public.challenges set status = 'published' where status in ('active', 'completed');
update public.challenges set status = 'draft' where status = 'archived';
select set_config('app.status_backfill', 'off', true);

-- Then the old functions, the old constraint, and the helpers go.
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
  if new.status is distinct from old.status then
    perform public.log_activity(new.organization_id,
      case when new.status = 'published' then 'challenge.published' else 'challenge.unpublished' end,
      case when new.status = 'published' then 'Published "' else 'Unpublished "' end || new.title || '"',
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
  where c.id = p_id and c.status = 'published';
$$;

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

  if not found or v_status <> 'published' then
    return jsonb_build_object('status', 'not_found');
  end if;
  if current_date > v_deadline then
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
    where i.thread_token = p_token and i.challenge_id = p_challenge_id and c.status = 'published';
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


alter table public.challenges drop constraint if exists challenges_status_check;
alter table public.challenges add constraint challenges_status_check check (status in ('draft', 'published'));

drop function if exists public.challenge_accepts_ideas(text);
drop function if exists public.challenge_is_public(text);

notify pgrst, 'reload schema';
