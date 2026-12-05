-- InnovationFlow AI, Phase 4: event formats.
--
-- Two optional choices per challenge (owner's decision, 5 Dec 2026):
--   audience  who it is for:      internal, external, university, developer
--   delivery  where it happens:   in_person, virtual, hybrid
-- plus a venue (in person / hybrid) and an online link (virtual / hybrid), both shown on the
-- public page. Additive only: four new, empty columns. Existing challenges simply show "not set".
-- Undo: supabase/rollback/20261205000000_event_formats_down.sql

alter table public.challenges
  add column audience text check (audience in ('internal', 'external', 'university', 'developer')),
  add column delivery text check (delivery in ('in_person', 'virtual', 'hybrid')),
  add column venue text check (venue is null or char_length(venue) between 1 and 200),
  add column online_link text check (
    online_link is null or (char_length(online_link) <= 500 and online_link ~ '^https://[^[:space:]]+$')
  );

-- The public page shows the format, venue and link.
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

notify pgrst, 'reload schema';
