-- Undo 20261231000200_governance_ai_usage.sql. The AI usage history and daily limits are
-- dropped; settings go back to the phase 2 version.


create or replace function public.org_settings(p_org uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'public_pages',  coalesce(s.public_pages, true),
    'ideas_open',    coalesce(s.ideas_open, true),
    'comments_open', coalesce(s.comments_open, true),
    'ai_enabled',    coalesce(s.ai_enabled, true),
    'ai_model',      coalesce(s.ai_model, 'auto'),
    'updated_at',    s.updated_at)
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
  v_labels text[] := array[]::text[];
  k        text;
begin
  if not public.has_org_role(p_org, array['admin']) then
    return 'forbidden';
  end if;
  if v_model is not null and v_model not in ('auto', 'main', 'light') then
    return 'bad-model';
  end if;

  v_before := public.org_settings(p_org);
  insert into public.organization_settings (organization_id, public_pages, ideas_open, comments_open, ai_enabled, ai_model, updated_by, updated_at)
  values (
    p_org,
    coalesce((p_changes ->> 'public_pages')::boolean, (v_before ->> 'public_pages')::boolean),
    coalesce((p_changes ->> 'ideas_open')::boolean, (v_before ->> 'ideas_open')::boolean),
    coalesce((p_changes ->> 'comments_open')::boolean, (v_before ->> 'comments_open')::boolean),
    coalesce((p_changes ->> 'ai_enabled')::boolean, (v_before ->> 'ai_enabled')::boolean),
    coalesce(v_model, v_before ->> 'ai_model'),
    auth.uid(), now())
  on conflict (organization_id) do update set
    public_pages = excluded.public_pages, ideas_open = excluded.ideas_open,
    comments_open = excluded.comments_open, ai_enabled = excluded.ai_enabled,
    ai_model = excluded.ai_model, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  v_after := public.org_settings(p_org);

  foreach k in array array['public_pages', 'ideas_open', 'comments_open', 'ai_enabled', 'ai_model'] loop
    if v_before -> k is distinct from v_after -> k then
      v_labels := v_labels || (case k
        when 'public_pages'  then 'public pages '
        when 'ideas_open'    then 'new ideas '
        when 'comments_open' then 'submitter comments '
        when 'ai_enabled'    then 'AI drafting '
        else 'AI model ' end
        || case when k = 'ai_model' then 'set to ' || (v_after ->> k)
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


drop function if exists public.ai_preflight(uuid);
drop function if exists public.record_ai_use(uuid, text, text, text, integer);
drop table if exists public.ai_usage;
alter table public.organization_settings drop column if exists ai_daily_limit;

notify pgrst, 'reload schema';
