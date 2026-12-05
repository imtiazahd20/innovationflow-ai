-- Test for event formats (audience, location, venue, online link). Safe to run on the live
-- database: it ends with an error ON PURPOSE so everything it created is rolled back.
--   "FORMAT TEST PASSED ..."  every check held.
--   "FORMAT TEST FAILED: ..." the message says which check broke.

do $$
declare
  a uuid := gen_random_uuid();
  chal uuid;  res jsonb;  checks integer := 0;
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'format-test-a@example.invalid');

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'format-test-a@example.invalid')::text, true);
  perform public.ensure_workspace();

  -- Older-style challenge with no format still works.
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline)
  values ('Campus recycling', 'Too much waste on campus.', 'Recycle more', 'Students', current_date + 30)
  returning id into chal;
  checks := checks + 1;

  -- Every rule refuses what it should.
  begin
    update public.challenges set audience = 'everyone' where id = chal;
    raise exception 'FORMAT TEST FAILED: unknown audience accepted';
  exception when check_violation then checks := checks + 1;
  end;
  begin
    update public.challenges set delivery = 'moon' where id = chal;
    raise exception 'FORMAT TEST FAILED: unknown location accepted';
  exception when check_violation then checks := checks + 1;
  end;
  begin
    update public.challenges set online_link = 'http://meet.example.com/abc' where id = chal;
    raise exception 'FORMAT TEST FAILED: a non-https link was accepted';
  exception when check_violation then checks := checks + 1;
  end;
  begin
    update public.challenges set online_link = 'javascript:alert(1)' where id = chal;
    raise exception 'FORMAT TEST FAILED: a javascript: link was accepted';
  exception when check_violation then checks := checks + 1;
  end;
  begin
    update public.challenges set venue = repeat('x', 201) where id = chal;
    raise exception 'FORMAT TEST FAILED: a 201-character venue was accepted';
  exception when check_violation then checks := checks + 1;
  end;

  -- A full hybrid university challenge, open for ideas, shows its format publicly.
  update public.challenges
  set audience = 'university', delivery = 'hybrid', venue = 'Main hall, North campus',
      online_link = 'https://meet.example.com/campus', status = 'active'
  where id = chal;

  reset role;
  set local role anon;
  perform set_config('request.jwt.claims', '', true);
  res := public.get_public_challenge(chal);
  if res ->> 'audience' <> 'university' or res ->> 'delivery' <> 'hybrid'
     or res ->> 'venue' <> 'Main hall, North campus' or res ->> 'online_link' <> 'https://meet.example.com/campus' then
    raise exception 'FORMAT TEST FAILED: public page lacks the format: %', res;
  end if;
  checks := checks + 1;

  -- Visitors still can't read or change challenges directly.
  begin
    update public.challenges set venue = 'Hijacked' where id = chal;
  exception when insufficient_privilege then null;
  end;
  reset role;
  if (select venue from public.challenges where id = chal) <> 'Main hall, North campus' then
    raise exception 'FORMAT TEST FAILED: a visitor changed the venue';
  end if;
  checks := checks + 1;

  raise exception 'FORMAT TEST PASSED: all % checks held. Test data was rolled back.', checks;
end;
$$;
