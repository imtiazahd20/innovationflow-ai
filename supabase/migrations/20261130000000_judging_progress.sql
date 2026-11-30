-- InnovationFlow AI, Phase 3: judging progress on the organisation dashboard.
--
-- Scores can't be read directly (idea_scores has no table rights), so this function answers
-- one question for the dashboard: for each challenge I manage, how many of the expected
-- reviews are finished?
--
--   expected reviews = ideas x invited judges
--   a review is done  = an invited judge has scored that idea on EVERY criterion
--
-- Only invited judges count (matched by their account email), so an admin trying the scoring
-- page doesn't inflate the numbers. Nothing is stored; this adds one read-only function.

create or replace function public.judging_progress()
returns table (challenge_id uuid, judges integer, ideas integer, criteria integer, reviews_done integer)
language sql
volatile
security definer
set search_path = ''
as $$
  with mine as (
    select c.id from public.challenges c where public.can_manage_challenge(c.id)
  ),
  criteria_count as (
    select k.challenge_id, count(*)::integer as n
    from public.judging_criteria k join mine on mine.id = k.challenge_id
    group by k.challenge_id
  ),
  -- Per invited judge and idea: how many criteria they have scored.
  per_review as (
    select i.challenge_id, s.idea_id, s.judge_id, count(*)::integer as scored
    from public.idea_scores s
    join public.ideas i on i.id = s.idea_id
    join mine on mine.id = i.challenge_id
    join public.judging_criteria k on k.id = s.criterion_id and k.challenge_id = i.challenge_id
    join auth.users u on u.id = s.judge_id
    join public.challenge_judges j on j.challenge_id = i.challenge_id and j.email = lower(u.email)
    group by i.challenge_id, s.idea_id, s.judge_id
  )
  select
    mine.id,
    (select count(*)::integer from public.challenge_judges j where j.challenge_id = mine.id),
    (select count(*)::integer from public.ideas i where i.challenge_id = mine.id),
    coalesce(cc.n, 0),
    (select count(*)::integer from per_review r
      where r.challenge_id = mine.id and cc.n > 0 and r.scored >= cc.n)
  from mine
  left join criteria_count cc on cc.challenge_id = mine.id;
$$;

revoke all on function public.judging_progress() from public;
grant execute on function public.judging_progress() to authenticated;

notify pgrst, 'reload schema';
