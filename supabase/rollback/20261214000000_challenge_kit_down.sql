-- Undo 20261214000000_challenge_kit.sql. Removes the seven kit columns (their text is lost);
-- everything else is untouched.

-- The public challenge page as it was before (without the kit).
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

alter table public.challenges
  drop column if exists announcement_results,
  drop column if exists announcement_reminder,
  drop column if exists announcement_launch,
  drop column if exists success_metrics,
  drop column if exists submission_requirements,
  drop column if exists team_structure,
  drop column if exists eligibility;

notify pgrst, 'reload schema';
