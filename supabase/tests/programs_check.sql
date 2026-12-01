-- Test for innovation programmes. Safe to run on the live database: it ends with an error ON
-- PURPOSE so everything it created is rolled back.
--   "PROGRAM TEST PASSED ..."  every check held.
--   "PROGRAM TEST FAILED: ..." the message says which check broke.
--
-- Cast: A admin of workspace 1, M mentor in workspace 1, O admin of workspace 2.

do $$
declare
  a uuid := gen_random_uuid();  m uuid := gen_random_uuid();  o uuid := gen_random_uuid();
  org1 uuid;  org2 uuid;  prog uuid;  ch1 uuid;  ch2 uuid;  ch3 uuid;  och uuid;
  res jsonb;  n integer;  checks integer := 0;
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'prog2-test-a@example.invalid'),
    (m, 'authenticated', 'authenticated', 'prog2-test-m@example.invalid'),
    (o, 'authenticated', 'authenticated', 'prog2-test-o@example.invalid');

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'email', 'prog2-test-o@example.invalid')::text, true);
  org2 := public.ensure_workspace();
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline)
  values ('Other workspace idea', 'Something in another workspace.', 'Whatever', 'Them', current_date + 10)
  returning id into och;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'prog2-test-a@example.invalid')::text, true);
  org1 := public.ensure_workspace();
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline)
  values ('Greener offices', 'Energy bills keep rising.', 'Cut energy use', 'Everyone', current_date + 20) returning id into ch1;
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline)
  values ('Smarter meetings', 'Too many long meetings.', 'Shorter meetings', 'Managers', current_date + 25) returning id into ch2;
  insert into public.challenges (title, business_problem, objectives, target_participants, deadline)
  values ('Old idea box', 'An old challenge from last year.', 'Archive it', 'Nobody', current_date + 5) returning id into ch3;

  reset role;
  insert into public.organization_members (organization_id, user_id, role, email)
  values (org1, m, 'mentor', 'prog2-test-m@example.invalid');
  set local role authenticated;

  -- An admin creates a programme; it's recorded as theirs and logged.
  insert into public.innovation_programs (organization_id, name, description, starts_on, ends_on)
  values (org1, 'Innovation Week 2027', 'Five days of ideas.', current_date + 10, current_date + 15)
  returning id into prog;
  if (select created_by from public.innovation_programs where id = prog) <> a then
    raise exception 'PROGRAM TEST FAILED: creator not recorded';
  end if;
  checks := checks + 1;

  -- Nobody can be recorded as another person's programme.
  begin
    insert into public.innovation_programs (organization_id, name, created_by) values (org1, 'Forged programme', o);
    raise exception 'PROGRAM TEST FAILED: a programme was created in someone else''s name';
  exception when insufficient_privilege then checks := checks + 1;
  end;

  -- The rules on names and dates.
  begin
    insert into public.innovation_programs (organization_id, name) values (org1, 'ab');
    raise exception 'PROGRAM TEST FAILED: a two-letter name was accepted';
  exception when check_violation then checks := checks + 1;
  end;
  begin
    insert into public.innovation_programs (organization_id, name, starts_on, ends_on)
    values (org1, 'Backwards week', current_date + 5, current_date + 1);
    raise exception 'PROGRAM TEST FAILED: an end date before the start was accepted';
  exception when check_violation then checks := checks + 1;
  end;

  -- Challenges join the programme; that's logged too.
  update public.challenges set program_id = prog where id in (ch1, ch2, ch3);
  select count(*) into n from public.challenges where program_id = prog;
  if n <> 3 then raise exception 'PROGRAM TEST FAILED: challenges did not join (got %)', n; end if;
  checks := checks + 1;

  -- A mentor can't see or change programmes; another workspace can't either.
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'email', 'prog2-test-m@example.invalid')::text, true);
  select count(*) into n from public.innovation_programs where id = prog;
  if n <> 0 then raise exception 'PROGRAM TEST FAILED: a mentor can see programmes'; end if;
  checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', o, 'email', 'prog2-test-o@example.invalid')::text, true);
  select count(*) into n from public.innovation_programs where id = prog;
  if n <> 0 then raise exception 'PROGRAM TEST FAILED: another workspace can see the programme'; end if;
  update public.innovation_programs set name = 'Hijacked' where id = prog;
  begin
    insert into public.innovation_programs (organization_id, name, created_by) values (org1, 'Sneaky programme', o);
    raise exception 'PROGRAM TEST FAILED: another workspace created a programme here';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.challenges set program_id = prog where id = och;
    raise exception 'PROGRAM TEST FAILED: a challenge joined another workspace''s programme';
  exception when check_violation then null;
  end;
  checks := checks + 3;

  -- Public page: hidden while none of its challenges are public; then lists only public ones.
  reset role;
  if (select name from public.innovation_programs where id = prog) <> 'Innovation Week 2027' then
    raise exception 'PROGRAM TEST FAILED: another workspace renamed the programme';
  end if;
  set local role anon;
  perform set_config('request.jwt.claims', '', true);
  if public.get_public_program(prog) is not null then
    raise exception 'PROGRAM TEST FAILED: programme page public with only drafts';
  end if;
  begin
    perform 1 from public.innovation_programs;
    raise exception 'PROGRAM TEST FAILED: visitors can read the programmes table';
  exception when insufficient_privilege then null;
  end;
  checks := checks + 3;

  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'prog2-test-a@example.invalid')::text, true);
  update public.challenges set status = 'active' where id = ch1;
  update public.challenges set status = 'archived' where id = ch3;

  reset role;
  set local role anon;
  perform set_config('request.jwt.claims', '', true);
  res := public.get_public_program(prog);
  if res is null or jsonb_array_length(res -> 'challenges') <> 1 or res -> 'challenges' -> 0 ->> 'id' <> ch1::text then
    raise exception 'PROGRAM TEST FAILED: public programme page should list only the active challenge: %', res;
  end if;
  if public.get_public_challenge(ch1) -> 'program' ->> 'name' <> 'Innovation Week 2027' then
    raise exception 'PROGRAM TEST FAILED: public challenge page lacks its programme';
  end if;
  checks := checks + 2;

  -- Deleting the programme keeps the challenges and logs once.
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'email', 'prog2-test-a@example.invalid')::text, true);
  delete from public.innovation_programs where id = prog;
  select count(*) into n from public.challenges where id in (ch1, ch2, ch3) and program_id is null;
  if n <> 3 then raise exception 'PROGRAM TEST FAILED: challenges lost or still linked after deleting the programme'; end if;
  reset role;
  select count(*) into n from public.activity_logs where organization_id = org1 and action like 'program.%';
  -- created + 3 added + deleted = 5; no "removed" entries for the deletion.
  if n <> 5 then raise exception 'PROGRAM TEST FAILED: expected 5 programme entries in the activity log, got %', n; end if;
  checks := checks + 2;

  -- Moving a challenge to another workspace takes it out of its programme.
  insert into public.innovation_programs (organization_id, name, created_by) values (org1, 'Second programme', a) returning id into prog;
  update public.challenges set program_id = prog where id = ch2;
  update public.challenges set organization_id = org2 where id = ch2;
  if (select program_id from public.challenges where id = ch2) is not null then
    raise exception 'PROGRAM TEST FAILED: a moved challenge kept a programme from its old workspace';
  end if;
  checks := checks + 1;

  raise exception 'PROGRAM TEST PASSED: all % checks held. Test data was rolled back.', checks;
end;
$$;
