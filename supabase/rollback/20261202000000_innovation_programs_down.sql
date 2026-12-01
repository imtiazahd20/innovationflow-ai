-- Undo 20261202000000_innovation_programs.sql. Removes programmes and each challenge's link to
-- one; the challenges themselves are untouched.

drop trigger if exists challenges_program_activity on public.challenges;
drop trigger if exists challenges_program_check on public.challenges;
drop function if exists public.challenges_program_activity();
drop function if exists public.challenges_program_check();
drop function if exists public.get_public_program(uuid);

-- The public challenge page as it was before (without the programme link).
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

alter table public.challenges drop column if exists program_id;
drop trigger if exists programs_activity on public.innovation_programs;
drop function if exists public.programs_activity();
drop table if exists public.innovation_programs;

notify pgrst, 'reload schema';
