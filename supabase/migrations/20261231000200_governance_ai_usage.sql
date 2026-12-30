-- Governance, phase 3: Usage & cost.
--
-- Adds:
--   ai_usage                       one row per AI request: workspace, person, feature, model,
--                                  outcome and how long it took (never the text sent or received)
--   organization_settings.ai_daily_limit
--                                  AI requests a workspace may make per day (UTC); default 100,
--                                  well inside Gemini's free tier
--   ai_preflight()                 the app asks before each AI request: allowed? which model?
--   record_ai_use()                the app records the result afterwards
-- org_settings() and update_org_settings() learn the new limit. Nothing existing is removed.

alter table public.organization_settings
  add column ai_daily_limit integer not null default 100 check (ai_daily_limit between 0 and 10000);

create table public.ai_usage (
  id              bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete set null default auth.uid(),
  feature         text not null check (feature ~ '^[a-z_]{1,40}$'),
  model           text check (model is null or char_length(model) <= 80),
  outcome         text not null check (outcome in
                    ('ok', 'quota', 'unavailable', 'blocked', 'bad-response', 'bad-key', 'not-configured', 'disabled', 'limit')),
  duration_ms     integer check (duration_ms is null or duration_ms between 0 and 600000),
  created_at      timestamptz not null default now()
);
create index ai_usage_org_idx on public.ai_usage (organization_id, created_at desc);

alter table public.ai_usage enable row level security;
grant select on public.ai_usage to authenticated;

create policy "Admins and organisers read their workspace's AI usage"
  on public.ai_usage for select to authenticated
  using (public.has_org_role(organization_id, array['admin', 'organiser']));

-- Settings now include the daily limit --------------------------------------------------------------
create or replace function public.org_settings(p_org uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'public_pages',   coalesce(s.public_pages, true),
    'ideas_open',     coalesce(s.ideas_open, true),
    'comments_open',  coalesce(s.comments_open, true),
    'ai_enabled',     coalesce(s.ai_enabled, true),
    'ai_model',       coalesce(s.ai_model, 'auto'),
    'ai_daily_limit', coalesce(s.ai_daily_limit, 100),
    'updated_at',     s.updated_at)
  from (select 1) one
  left join public.organization_settings s on s.organization_id = p_org;
$$;

create or replace function public.update_org_settings(p_org uuid, p_changes jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after  jsonb;
  v_model  text := p_changes ->> 'ai_model';
  v_limit  integer;
  v_labels text[] := array[]::text[];
  k        text;
begin
  if not public.has_org_role(p_org, array['admin']) then
    return 'forbidden';
  end if;
  if v_model is not null and v_model not in ('auto', 'main', 'light') then
    return 'bad-model';
  end if;
  if p_changes ? 'ai_daily_limit' then
    begin
      v_limit := (p_changes ->> 'ai_daily_limit')::integer;
    exception when others then
      return 'bad-limit';
    end;
    if v_limit is null or v_limit < 0 or v_limit > 10000 then
      return 'bad-limit';
    end if;
  end if;

  v_before := public.org_settings(p_org);
  insert into public.organization_settings
    (organization_id, public_pages, ideas_open, comments_open, ai_enabled, ai_model, ai_daily_limit, updated_by, updated_at)
  values (
    p_org,
    coalesce((p_changes ->> 'public_pages')::boolean, (v_before ->> 'public_pages')::boolean),
    coalesce((p_changes ->> 'ideas_open')::boolean, (v_before ->> 'ideas_open')::boolean),
    coalesce((p_changes ->> 'comments_open')::boolean, (v_before ->> 'comments_open')::boolean),
    coalesce((p_changes ->> 'ai_enabled')::boolean, (v_before ->> 'ai_enabled')::boolean),
    coalesce(v_model, v_before ->> 'ai_model'),
    coalesce(v_limit, (v_before ->> 'ai_daily_limit')::integer),
    auth.uid(), now())
  on conflict (organization_id) do update set
    public_pages = excluded.public_pages, ideas_open = excluded.ideas_open,
    comments_open = excluded.comments_open, ai_enabled = excluded.ai_enabled,
    ai_model = excluded.ai_model, ai_daily_limit = excluded.ai_daily_limit,
    updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  v_after := public.org_settings(p_org);

  foreach k in array array['public_pages', 'ideas_open', 'comments_open', 'ai_enabled', 'ai_model', 'ai_daily_limit'] loop
    if v_before -> k is distinct from v_after -> k then
      v_labels := v_labels || (case k
        when 'public_pages'   then 'public pages '
        when 'ideas_open'     then 'new ideas '
        when 'comments_open'  then 'submitter comments '
        when 'ai_enabled'     then 'AI drafting '
        when 'ai_model'       then 'AI model '
        else 'daily AI limit ' end
        || case when k in ('ai_model', 'ai_daily_limit') then 'set to ' || (v_after ->> k)
                when (v_after ->> k)::boolean then 'on' else 'off' end);
    end if;
  end loop;
  if array_length(v_labels, 1) > 0 then
    perform public.log_activity(p_org, 'settings.updated',
      'Changed settings: ' || array_to_string(v_labels, ', '), '/dashboard/governance');
  end if;
  return 'ok';
end;
$$;

-- Asked before every AI request ---------------------------------------------------------------------
-- Only admins and organisers may use AI in a workspace. Requests that reached Google count towards
-- the day's limit; ones stopped here (turned off, over the limit) don't.
create or replace function public.ai_preflight(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_settings jsonb;
  v_used     integer;
  v_limit    integer;
begin
  if not public.has_org_role(p_org, array['admin', 'organiser']) then
    return jsonb_build_object('allowed', false, 'reason', 'forbidden');
  end if;
  v_settings := public.org_settings(p_org);
  v_limit := (v_settings ->> 'ai_daily_limit')::integer;
  select count(*)::integer into v_used from public.ai_usage u
  where u.organization_id = p_org
    and u.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
    and u.outcome not in ('disabled', 'limit', 'not-configured');
  return jsonb_build_object(
    'allowed', (v_settings ->> 'ai_enabled')::boolean and v_used < v_limit,
    'reason', case when not (v_settings ->> 'ai_enabled')::boolean then 'disabled'
                   when v_used >= v_limit then 'limit' else null end,
    'model', v_settings ->> 'ai_model',
    'used_today', v_used,
    'limit', v_limit);
end;
$$;
revoke all on function public.ai_preflight(uuid) from public;
grant execute on function public.ai_preflight(uuid) to authenticated;

-- Recorded after every AI request (or refusal) ------------------------------------------------------
create or replace function public.record_ai_use(
  p_org uuid, p_feature text, p_model text, p_outcome text, p_duration_ms integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_org_role(p_org, array['admin', 'organiser']) then
    return;
  end if;
  insert into public.ai_usage (organization_id, user_id, feature, model, outcome, duration_ms)
  values (p_org, auth.uid(), p_feature, left(p_model, 80), p_outcome,
          case when p_duration_ms between 0 and 600000 then p_duration_ms end);
end;
$$;
revoke all on function public.record_ai_use(uuid, text, text, text, integer) from public;
grant execute on function public.record_ai_use(uuid, text, text, text, integer) to authenticated;

notify pgrst, 'reload schema';
