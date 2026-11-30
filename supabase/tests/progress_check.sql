-- Test for judging_progress(). Safe to run on the live database: it ends with an error ON
-- PURPOSE so everything it created is rolled back.
--   "PROGRESS TEST PASSED ..."  every check held.
--   "PROGRESS TEST FAILED: ..." the message says which check broke.
--
-- Cast: A admin, J1 and J2 invited judges, O admin of a different workspace.

do $$
declare
  a uuid := gen_random_uuid();   j1 uuid := gen_random_uuid();
  j2 uuid := gen_random_uuid();  o uuid := gen_random_uuid();
  chal uuid;  idea1 uuid;  idea2 uuid;  k1 uuid;  k2 uuid;
  r record;  n integer;  checks integer := 0;
begin
  insert into auth.users (id, aud, role, email) values
    (a,  'authenticated', 'authenticated', 'prog-test-a@example.invalid'),
    (j1, 'authenticated', 'authenticated', 'prog-test-j1@example.invalid'),
    (j2, 'authenticated', 'authenticated', 'prog-test-j2@example.invalid'),
    (o,  'authenticated', 'authenticated', 'prog-test-o@example.invalid');

  set local role authenticated;

  -- A sets up a challenge with exactly two criteria and invites two judges.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'prog-test-a@example.invalid')::text, true);
  perform public.ensure_workspace();
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline)
  values ('Faster onboarding', 'New staff wait a week for laptops.', 'Day-one ready', 'IT and HR', current_date + 30)
  returning id into chal;
  delete from public.judging_criteria where challenge_id = chal;
  insert into public.judging_criteria (challenge_id, name, weight, position) values (chal, 'Impact', 60, 0) returning id into k1;
  insert into public.judging_criteria (challenge_id, name, weight, position) values (chal, 'Effort', 40, 1) returning id into k2;
  insert into public.challenge_judges (challenge_id, email) values
    (chal, 'prog-test-j1@example.invalid'), (chal, 'prog-test-j2@example.invalid');
  update public.challenges set status = 'published' where id = chal;

  -- Two ideas arrive from visitors.
  reset role;
  perform set_config('request.jwt.claims', '', true);
  insert into public.ideas (challenge_id, submitter_name, submitter_email, title, description)
  values (chal, 'Vee', 'vee@example.invalid', 'Pre-imaged laptops', 'Keep a shelf of ready laptops.') returning id into idea1;
  insert into public.ideas (challenge_id, submitter_name, submitter_email, title, description)
  values (chal, 'Wes', 'wes@example.invalid', 'Self-service portal', 'Order kit before day one.') returning id into idea2;
  set local role authenticated;

  -- Nothing scored yet.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'prog-test-a@example.invalid')::text, true);
  select * into r from public.judging_progress() p where p.challenge_id = chal;
  if r is null or r.judges <> 2 or r.ideas <> 2 or r.criteria <> 2 or r.reviews_done <> 0 then
    raise exception 'PROGRESS TEST FAILED: starting numbers wrong: %', r;
  end if;
  checks := checks + 1;

  -- J1 finishes idea 1 and half of idea 2. The admin also scores idea 1 (not an invited judge).
  perform set_config('request.jwt.claims', json_build_object('sub', j1, 'email', 'prog-test-j1@example.invalid')::text, true);
  if public.save_scores(idea1, jsonb_build_object(k1::text, 7, k2::text, 5)) <> 'ok' then
    raise exception 'PROGRESS TEST FAILED: judge J1 could not score';
  end if;
  perform public.save_scores(idea2, jsonb_build_object(k1::text, 4));
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'prog-test-a@example.invalid')::text, true);
  perform public.save_scores(idea1, jsonb_build_object(k1::text, 9, k2::text, 9));

  select * into r from public.judging_progress() p where p.challenge_id = chal;
  if r.reviews_done <> 1 then
    raise exception 'PROGRESS TEST FAILED: expected 1 finished review (partial and admin scores ignored), got %', r.reviews_done;
  end if;
  checks := checks + 1;

  -- Judges, outsiders and visitors get nothing.
  perform set_config('request.jwt.claims', json_build_object('sub', j1, 'email', 'prog-test-j1@example.invalid')::text, true);
  select count(*) into n from public.judging_progress() p where p.challenge_id = chal;
  if n <> 0 then raise exception 'PROGRESS TEST FAILED: a judge can see the progress overview'; end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', o, 'email', 'prog-test-o@example.invalid')::text, true);
  perform public.ensure_workspace();
  select count(*) into n from public.judging_progress() p where p.challenge_id = chal;
  if n <> 0 then raise exception 'PROGRESS TEST FAILED: another workspace can see this challenge''s progress'; end if;
  checks := checks + 1;

  reset role;
  set local role anon;
  perform set_config('request.jwt.claims', '', true);
  begin
    perform * from public.judging_progress();
    raise exception 'PROGRESS TEST FAILED: visitors can call judging_progress';
  exception when insufficient_privilege then checks := checks + 1;
  end;
  reset role;
  set local role authenticated;

  -- Everyone finishes: 2 ideas x 2 judges = 4 reviews.
  perform set_config('request.jwt.claims', json_build_object('sub', j1, 'email', 'prog-test-j1@example.invalid')::text, true);
  perform public.save_scores(idea2, jsonb_build_object(k2::text, 6));
  perform set_config('request.jwt.claims', json_build_object('sub', j2, 'email', 'prog-test-j2@example.invalid')::text, true);
  perform public.save_scores(idea1, jsonb_build_object(k1::text, 3, k2::text, 3));
  perform public.save_scores(idea2, jsonb_build_object(k1::text, 8, k2::text, 2));
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'prog-test-a@example.invalid')::text, true);
  select * into r from public.judging_progress() p where p.challenge_id = chal;
  if r.reviews_done <> 4 then
    raise exception 'PROGRESS TEST FAILED: expected all 4 reviews done, got %', r.reviews_done;
  end if;
  checks := checks + 1;

  -- Removing a judge drops their reviews from the count.
  delete from public.challenge_judges where challenge_id = chal and email = 'prog-test-j2@example.invalid';
  select * into r from public.judging_progress() p where p.challenge_id = chal;
  if r.judges <> 1 or r.reviews_done <> 2 then
    raise exception 'PROGRESS TEST FAILED: after removing J2 expected 1 judge and 2 reviews, got % and %', r.judges, r.reviews_done;
  end if;
  checks := checks + 1;

  raise exception 'PROGRESS TEST PASSED: all % checks held. Test data was rolled back.', checks;
end;
$$;
