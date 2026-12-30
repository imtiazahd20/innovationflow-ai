-- Undo 20261231000100_governance_settings.sql. Every workspace goes back to: public pages on,
-- ideas and comments open, AI on with automatic model choice. Saved settings are dropped.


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


drop trigger if exists ideas_respect_settings on public.ideas;
drop trigger if exists comments_respect_settings on public.idea_comments;
drop function if exists public.ideas_respect_settings();
drop function if exists public.comments_respect_settings();
drop function if exists public.update_org_settings(uuid, jsonb);
drop function if exists public.org_flag(uuid, text);
drop function if exists public.org_settings(uuid);
drop table if exists public.organization_settings;

notify pgrst, 'reload schema';
