-- Undo 20261205000000_event_formats.sql. Removes the four format columns (their values are lost);
-- everything else is untouched.

-- The public challenge page as it was before (without the format).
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

alter table public.challenges
  drop column if exists online_link,
  drop column if exists venue,
  drop column if exists delivery,
  drop column if exists audience;

notify pgrst, 'reload schema';
