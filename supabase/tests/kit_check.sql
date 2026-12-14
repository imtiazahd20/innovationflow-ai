-- Test for the challenge kit. Safe to run on the live database: it ends with an error ON
-- PURPOSE so everything it created is rolled back.
--   "KIT TEST PASSED ..."  every check held.
--   "KIT TEST FAILED: ..." the message says which check broke.

do $$
declare
  a uuid := gen_random_uuid();  o uuid := gen_random_uuid();
  chal uuid;  res jsonb;  n integer;  checks integer := 0;
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'kit-test-a@example.invalid'),
    (o, 'authenticated', 'authenticated', 'kit-test-o@example.invalid');

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'kit-test-a@example.invalid')::text, true);
  perform public.ensure_workspace();
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline)
  values ('Quieter offices', 'Open-plan noise hurts focus.', 'Fewer interruptions', 'Everyone', current_date + 30)
  returning id into chal;

  -- The organiser fills the kit.
  update public.challenges set
    eligibility = 'All permanent staff.',
    team_structure = 'Teams of 2 to 4.',
    submission_requirements = '- A one-page summary',
    success_metrics = '- 50 ideas submitted',
    announcement_launch = 'Join us: [challenge link]',
    announcement_reminder = 'Three days left!',
    announcement_results = 'Congratulations to [Winner name].',
    status = 'active'
  where id = chal;
  checks := checks + 1;

  -- Length rules.
  begin
    update public.challenges set eligibility = repeat('x', 3001) where id = chal;
    raise exception 'KIT TEST FAILED: 3001-character eligibility accepted';
  exception when check_violation then checks := checks + 1;
  end;
  begin
    update public.challenges set announcement_launch = repeat('x', 2001) where id = chal;
    raise exception 'KIT TEST FAILED: 2001-character announcement accepted';
  exception when check_violation then checks := checks + 1;
  end;
  begin
    update public.challenges set team_structure = '' where id = chal;
    raise exception 'KIT TEST FAILED: empty text accepted (should be null)';
  exception when check_violation then checks := checks + 1;
  end;

  -- Another workspace can't read the organiser-only parts.
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'email', 'kit-test-o@example.invalid')::text, true);
  perform public.ensure_workspace();
  select count(*) into n from public.challenges where id = chal;
  if n <> 0 then raise exception 'KIT TEST FAILED: another workspace can read the challenge row'; end if;
  checks := checks + 1;

  -- Visitors see the three participant parts and nothing organiser-only.
  reset role;
  set local role anon;
  perform set_config('request.jwt.claims', '', true);
  res := public.get_public_challenge(chal);
  if res ->> 'eligibility' <> 'All permanent staff.' or res ->> 'team_structure' <> 'Teams of 2 to 4.'
     or res ->> 'submission_requirements' <> '- A one-page summary' then
    raise exception 'KIT TEST FAILED: public page lacks the participant parts: %', res;
  end if;
  if res ? 'success_metrics' or res ? 'announcement_launch' or res ? 'announcement_reminder' or res ? 'announcement_results' then
    raise exception 'KIT TEST FAILED: public page shows organiser-only parts';
  end if;
  checks := checks + 2;

  raise exception 'KIT TEST PASSED: all % checks held. Test data was rolled back.', checks;
end;
$$;
