-- Test for the challenge lifecycle (draft, published, active, completed, archived). Safe to run
-- on the live database: it ends with an error ON PURPOSE so everything it created is rolled back.
--   "STATUS TEST PASSED ..."  every check held.
--   "STATUS TEST FAILED: ..." the message says which check broke.

do $$
declare
  a uuid := gen_random_uuid();
  chal uuid;  org uuid;  res jsonb;  tok uuid;  n integer;  checks integer := 0;
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'status-test-a@example.invalid');

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'status-test-a@example.invalid')::text, true);
  perform public.ensure_workspace();
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline)
  values ('Quieter offices', 'Open-plan noise hurts focus.', 'Fewer interruptions', 'Everyone', current_date + 30)
  returning id, organization_id into chal, org;

  -- Draft: invisible and closed to visitors.
  reset role;  set local role anon;  perform set_config('request.jwt.claims', '', true);
  if public.get_public_challenge(chal) is not null then raise exception 'STATUS TEST FAILED: a draft is public'; end if;
  if public.submit_idea(chal, 'Vee', 'vee@example.invalid', 'Phone booths', 'Add sound-proof phone booths on every floor.') ->> 'status' <> 'not_found' then
    raise exception 'STATUS TEST FAILED: a draft accepts ideas';
  end if;
  checks := checks + 2;

  -- Only the five known statuses are allowed.
  reset role;  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'status-test-a@example.invalid')::text, true);
  begin
    update public.challenges set status = 'paused' where id = chal;
    raise exception 'STATUS TEST FAILED: an unknown status was accepted';
  exception when check_violation then checks := checks + 1;
  end;

  -- Published: page is live and says so, but ideas aren't open yet.
  update public.challenges set status = 'published' where id = chal;
  reset role;  set local role anon;  perform set_config('request.jwt.claims', '', true);
  res := public.get_public_challenge(chal);
  if res is null or res ->> 'status' <> 'published' then raise exception 'STATUS TEST FAILED: published page missing or unlabelled'; end if;
  if public.submit_idea(chal, 'Vee', 'vee@example.invalid', 'Phone booths', 'Add sound-proof phone booths on every floor.') ->> 'status' <> 'not_open' then
    raise exception 'STATUS TEST FAILED: a published (not yet open) challenge accepts ideas';
  end if;
  checks := checks + 2;

  -- Active: ideas are accepted and the private discussion link works.
  reset role;  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'status-test-a@example.invalid')::text, true);
  update public.challenges set status = 'active' where id = chal;
  reset role;  set local role anon;  perform set_config('request.jwt.claims', '', true);
  res := public.submit_idea(chal, 'Vee', 'vee@example.invalid', 'Phone booths', 'Add sound-proof phone booths on every floor.');
  if res ->> 'status' <> 'ok' then raise exception 'STATUS TEST FAILED: an active challenge refused an idea: %', res; end if;
  tok := (res ->> 'token')::uuid;
  if public.get_discussion(chal, tok) is null then raise exception 'STATUS TEST FAILED: discussion link dead while active'; end if;
  checks := checks + 2;

  -- Completed: page stays, ideas are closed, the discussion carries on.
  reset role;  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'status-test-a@example.invalid')::text, true);
  update public.challenges set status = 'completed' where id = chal;
  reset role;  set local role anon;  perform set_config('request.jwt.claims', '', true);
  if public.get_public_challenge(chal) ->> 'status' is distinct from 'completed' then
    raise exception 'STATUS TEST FAILED: completed page missing';
  end if;
  if public.submit_idea(chal, 'Wes', 'wes@example.invalid', 'Quiet hours', 'Agree two quiet hours every morning for everyone.') ->> 'status' <> 'closed' then
    raise exception 'STATUS TEST FAILED: a completed challenge accepts ideas';
  end if;
  if public.get_discussion(chal, tok) is null then raise exception 'STATUS TEST FAILED: discussion link dead once completed'; end if;
  checks := checks + 3;

  -- Archived: hidden again, links stop working.
  reset role;  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'status-test-a@example.invalid')::text, true);
  update public.challenges set status = 'archived' where id = chal;
  reset role;  set local role anon;  perform set_config('request.jwt.claims', '', true);
  if public.get_public_challenge(chal) is not null then raise exception 'STATUS TEST FAILED: an archived challenge is public'; end if;
  if public.submit_idea(chal, 'Wes', 'wes@example.invalid', 'Quiet hours', 'Agree two quiet hours every morning for everyone.') ->> 'status' <> 'not_found' then
    raise exception 'STATUS TEST FAILED: an archived challenge accepts ideas';
  end if;
  if public.get_discussion(chal, tok) is not null then raise exception 'STATUS TEST FAILED: discussion link works when archived'; end if;
  checks := checks + 3;

  -- Back to draft, then check the activity log told the story in order.
  reset role;  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'status-test-a@example.invalid')::text, true);
  update public.challenges set status = 'draft' where id = chal;
  reset role;
  select count(*) into n from public.activity_logs
  where organization_id = org and action in
    ('challenge.published', 'challenge.opened', 'challenge.completed', 'challenge.archived', 'challenge.unpublished');
  if n <> 5 then raise exception 'STATUS TEST FAILED: expected 5 status entries in the activity log, got %', n; end if;
  if not exists (select 1 from public.activity_logs where organization_id = org and summary = 'Opened "Quieter offices" for ideas') then
    raise exception 'STATUS TEST FAILED: activity wording for opening is missing';
  end if;
  checks := checks + 2;

  -- The one-off relabelling switch keeps the log quiet.
  perform set_config('app.status_backfill', 'on', true);
  update public.challenges set status = 'active' where id = chal;
  perform set_config('app.status_backfill', 'off', true);
  select count(*) into n from public.activity_logs where organization_id = org and action = 'challenge.opened';
  if n <> 1 then raise exception 'STATUS TEST FAILED: the relabelling switch still logged activity'; end if;
  checks := checks + 1;

  raise exception 'STATUS TEST PASSED: all % checks held. Test data was rolled back.', checks;
end;
$$;
