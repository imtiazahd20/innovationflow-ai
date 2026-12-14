-- InnovationFlow AI, Phase 4: the challenge kit (full AI Challenge Generator).
--
-- Seven optional text fields on each challenge, written by the organiser or drafted by AI
-- and reviewed before saving:
--   shown on the public page: eligibility, team_structure, submission_requirements
--   organiser only:           success_metrics, announcement_launch / _reminder / _results
-- Additive only: seven new, empty columns. No existing data changes.
-- Undo: supabase/rollback/20261214000000_challenge_kit_down.sql

alter table public.challenges
  add column eligibility text check (eligibility is null or char_length(eligibility) between 1 and 3000),
  add column team_structure text check (team_structure is null or char_length(team_structure) between 1 and 3000),
  add column submission_requirements text check (submission_requirements is null or char_length(submission_requirements) between 1 and 3000),
  add column success_metrics text check (success_metrics is null or char_length(success_metrics) between 1 and 3000),
  add column announcement_launch text check (announcement_launch is null or char_length(announcement_launch) between 1 and 2000),
  add column announcement_reminder text check (announcement_reminder is null or char_length(announcement_reminder) between 1 and 2000),
  add column announcement_results text check (announcement_results is null or char_length(announcement_results) between 1 and 2000);

-- The public page shows the three participant-facing parts (never the organiser-only ones).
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

notify pgrst, 'reload schema';
