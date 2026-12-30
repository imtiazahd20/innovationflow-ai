-- Security test for Governance (team, controls, AI settings, usage). Run it in the Supabase SQL
-- editor after applying the three 20261231 migrations. It creates pretend people and data, checks
-- who can see and do what, then ENDS WITH AN ERROR ON PURPOSE so everything is rolled back.
--
--   "GOVERNANCE TEST PASSED ..."  every check held.
--   "GOVERNANCE TEST FAILED: ..." the message says which check broke.
--
-- The cast:  A admin of workspace A   C organiser in A   D mentor in A

do $$
declare
  a uuid := gen_random_uuid();  c uuid := gen_random_uuid();  d uuid := gen_random_uuid();
  org_a uuid;  chal uuid;  idea uuid;
  n integer;  t text;  j jsonb;  checks integer := 0;
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'gov-test-a@example.invalid'),
    (c, 'authenticated', 'authenticated', 'gov-test-c@example.invalid'),
    (d, 'authenticated', 'authenticated', 'gov-test-d@example.invalid');

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'email', 'gov-test-a@example.invalid')::text, true);
  org_a := public.ensure_workspace();
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline, status)
  values ('Gov test challenge', 'A business problem to solve.', 'Objectives here', 'Everyone', current_date + 30, 'published')
  returning id into chal;
  insert into public.organization_invites (organization_id, email, role) values
    (org_a, 'gov-test-c@example.invalid', 'organiser'), (org_a, 'gov-test-d@example.invalid', 'mentor');

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated', 'email', 'gov-test-c@example.invalid')::text, true);
  perform public.accept_org_invites();
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated', 'email', 'gov-test-d@example.invalid')::text, true);
  perform public.accept_org_invites();

  -- ---- Team & roles ----------------------------------------------------------------------------
  -- Only admins pause people.
  if public.set_member_paused(org_a, c, true) <> 'forbidden' then raise exception 'GOVERNANCE TEST FAILED: a mentor could pause someone'; end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'email', 'gov-test-a@example.invalid')::text, true);
  if public.set_member_paused(org_a, a, true) <> 'self' then raise exception 'GOVERNANCE TEST FAILED: an admin could pause themselves'; end if;
  if public.set_member_paused(org_a, c, true) <> 'ok' then raise exception 'GOVERNANCE TEST FAILED: admin could not pause organiser C'; end if;
  checks := checks + 2;

  -- Paused C is locked out of everything in the workspace.
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated', 'email', 'gov-test-c@example.invalid')::text, true);
  select count(*) into n from public.challenges where organization_id = org_a;
  if n <> 0 then raise exception 'GOVERNANCE TEST FAILED: paused C still sees % challenges', n; end if;
  select count(*) into n from public.organizations where id = org_a;
  if n <> 0 then raise exception 'GOVERNANCE TEST FAILED: paused C still sees the workspace'; end if;
  update public.challenges set title = 'Hacked' where id = chal;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'GOVERNANCE TEST FAILED: paused C could edit a challenge'; end if;
  if public.ensure_workspace() <> org_a then raise exception 'GOVERNANCE TEST FAILED: paused C was given a new workspace'; end if;
  select count(*) into n from public.my_paused_workspaces();
  if n <> 1 then raise exception 'GOVERNANCE TEST FAILED: paused C cannot see that they are paused'; end if;
  checks := checks + 5;

  -- Resumed: access is back.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'email', 'gov-test-a@example.invalid')::text, true);
  if public.set_member_paused(org_a, c, false) <> 'ok' then raise exception 'GOVERNANCE TEST FAILED: could not resume C'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated', 'email', 'gov-test-c@example.invalid')::text, true);
  select count(*) into n from public.challenges where organization_id = org_a;
  if n <> 1 then raise exception 'GOVERNANCE TEST FAILED: resumed C sees % challenges, expected 1', n; end if;
  checks := checks + 1;

  -- Roles: only admins add roles; the last active admin is protected.
  if public.add_member_role(org_a, d, 'judge') <> 'forbidden' then raise exception 'GOVERNANCE TEST FAILED: an organiser could add roles'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'email', 'gov-test-a@example.invalid')::text, true);
  if public.add_member_role(org_a, d, 'judge') <> 'ok' then raise exception 'GOVERNANCE TEST FAILED: admin could not give D the judge role'; end if;
  if public.add_member_role(org_a, d, 'judge') <> 'exists' then raise exception 'GOVERNANCE TEST FAILED: adding the same role twice was not caught'; end if;
  if public.remove_org_member(org_a, a, 'admin') <> 'last-admin' then raise exception 'GOVERNANCE TEST FAILED: the last admin could lose the role'; end if;
  if public.remove_org_person(org_a, a) <> 'self' then raise exception 'GOVERNANCE TEST FAILED: an admin could remove themselves'; end if;
  checks := checks + 5;

  -- A second admin who is paused doesn't count as "another admin".
  if public.add_member_role(org_a, c, 'admin') <> 'ok' then raise exception 'GOVERNANCE TEST FAILED: could not make C an admin'; end if;
  if public.set_member_paused(org_a, c, true) <> 'ok' then raise exception 'GOVERNANCE TEST FAILED: could not pause admin C'; end if;
  if public.remove_org_member(org_a, a, 'admin') <> 'last-admin' then raise exception 'GOVERNANCE TEST FAILED: a paused admin counted as active'; end if;
  perform public.set_member_paused(org_a, c, false);
  checks := checks + 2;

  if public.remove_org_person(org_a, d) <> 'ok' then raise exception 'GOVERNANCE TEST FAILED: could not remove D'; end if;
  select count(*) into n from public.organization_members where organization_id = org_a and user_id = d;
  if n <> 0 then raise exception 'GOVERNANCE TEST FAILED: D still has % roles after removal', n; end if;
  checks := checks + 1;

  -- ---- Controls and AI settings -------------------------------------------------------------
  -- C goes back to being only an organiser.
  if public.remove_org_member(org_a, c, 'admin') <> 'ok' then raise exception 'GOVERNANCE TEST FAILED: could not remove C''s admin role'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated', 'email', 'gov-test-c@example.invalid')::text, true);
  if public.update_org_settings(org_a, '{"ideas_open": false}') <> 'forbidden' then
    raise exception 'GOVERNANCE TEST FAILED: an organiser could change settings';
  end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'email', 'gov-test-a@example.invalid')::text, true);
  if public.update_org_settings(org_a, '{"ai_model": "huge"}') <> 'bad-model' then raise exception 'GOVERNANCE TEST FAILED: an unknown model was accepted'; end if;
  if public.update_org_settings(org_a, '{"ideas_open": false, "comments_open": false, "public_pages": false}') <> 'ok' then
    raise exception 'GOVERNANCE TEST FAILED: admin could not save settings';
  end if;
  select count(*) into n from public.activity_logs where organization_id = org_a and action = 'settings.updated';
  if n <> 1 then raise exception 'GOVERNANCE TEST FAILED: the settings change was not logged'; end if;
  checks := checks + 3;

  -- Closed ideas and comments are refused by the database, whoever asks.
  reset role;
  begin
    insert into public.ideas (challenge_id, submitter_name, submitter_email, title, description)
    values (chal, 'Sam', 'sam@example.invalid', 'An idea', 'Described well enough to pass the checks.');
    raise exception 'GOVERNANCE TEST FAILED: an idea was accepted while ideas are closed';
  exception when raise_exception then
    if sqlerrm <> 'ideas-closed' then raise; end if;
    checks := checks + 1;
  end;
  set local role authenticated;
  perform public.update_org_settings(org_a, '{"ideas_open": true}');
  reset role;
  insert into public.ideas (challenge_id, submitter_name, submitter_email, title, description)
  values (chal, 'Sam', 'sam@example.invalid', 'An idea', 'Described well enough to pass the checks.')
  returning id into idea;
  begin
    insert into public.idea_comments (idea_id, author_role, author_name, body) values (idea, 'submitter', 'Sam', 'Hello');
    raise exception 'GOVERNANCE TEST FAILED: a submitter commented while comments are closed';
  exception when raise_exception then
    if sqlerrm <> 'comments-closed' then raise; end if;
    checks := checks + 1;
  end;
  insert into public.idea_comments (idea_id, author_role, author_name, body) values (idea, 'owner', 'A', 'Thanks!');
  checks := checks + 1;

  -- Public pages off: the public page answers nothing.
  set local role anon;
  perform set_config('request.jwt.claims', '', true);
  if public.get_public_challenge(chal) is not null then raise exception 'GOVERNANCE TEST FAILED: public page visible while public pages are off'; end if;
  checks := checks + 1;

  -- ---- AI: switched off, then over the daily limit -----------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'email', 'gov-test-a@example.invalid')::text, true);
  perform public.update_org_settings(org_a, '{"ai_enabled": false}');
  j := public.ai_preflight(org_a);
  if (j ->> 'allowed')::boolean or j ->> 'reason' <> 'disabled' then raise exception 'GOVERNANCE TEST FAILED: AI allowed while switched off: %', j; end if;
  perform public.update_org_settings(org_a, '{"ai_enabled": true, "ai_daily_limit": 2}');
  perform public.record_ai_use(org_a, 'plan', 'gemini-test', 'ok', 1200);
  perform public.record_ai_use(org_a, 'kit', 'gemini-test', 'quota', 300);
  perform public.record_ai_use(org_a, 'kit', null, 'disabled', null);  -- refusals don't count
  j := public.ai_preflight(org_a);
  if (j ->> 'allowed')::boolean or j ->> 'reason' <> 'limit' or (j ->> 'used_today')::int <> 2 then
    raise exception 'GOVERNANCE TEST FAILED: daily limit not enforced: %', j;
  end if;
  checks := checks + 2;

  -- Mentors can't use AI or read usage.
  insert into public.organization_invites (organization_id, email, role) values (org_a, 'gov-test-d@example.invalid', 'mentor');
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated', 'email', 'gov-test-d@example.invalid')::text, true);
  perform public.accept_org_invites();
  if public.ai_preflight(org_a) ->> 'reason' <> 'forbidden' then raise exception 'GOVERNANCE TEST FAILED: a mentor passed the AI check'; end if;
  select count(*) into n from public.ai_usage;
  if n <> 0 then raise exception 'GOVERNANCE TEST FAILED: a mentor can read AI usage'; end if;
  checks := checks + 2;

  raise exception 'GOVERNANCE TEST PASSED: all % checks held. Test data was rolled back.', checks;
end;
$$;
