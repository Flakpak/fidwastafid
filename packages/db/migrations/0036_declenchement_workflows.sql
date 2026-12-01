-- 0036 — Déclenchement des workflows à heure fixe par pg_cron (lot CRON-1, 01/12/2026).
--
-- Les crons GitHub partent avec 6 h 30 à 13 h de retard (relevé de novembre
-- 2026). pg_cron déclenche la sauvegarde à 03:07 UTC et le pipeline à 05:07 UTC
-- par l'API workflow_dispatch, puis contrôle à 06:00 UTC et alerte sur Discord.
--
-- Secrets lus dans Vault, jamais ici : github_dispatch_token,
-- discord_alerte_webhook. Absents : exception.
--
-- Exige pg_cron, pg_net et Vault : ne s'applique pas à un Postgres nu
-- (CONTRAT-V1 §7, vingt-neuvième amendement).

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table public.declenchements (
  id bigserial primary key,
  workflow text not null,
  request_id bigint,
  demande_le timestamptz not null default now()
);

alter table public.declenchements enable row level security;

create function public.declencher_workflow(p_workflow text) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  jeton text;
  v_request_id bigint;
begin
  if p_workflow is null or p_workflow not in ('db-backup.yml', 'pipeline-quotidien.yml', 'ci.yml') then
    raise exception 'declencher_workflow : workflow non autorisé (%)', p_workflow;
  end if;

  select s.decrypted_secret into jeton
    from vault.decrypted_secrets s
   where s.name = 'github_dispatch_token';
  if jeton is null or jeton = '' then
    raise exception 'declencher_workflow : secret github_dispatch_token absent de Vault';
  end if;

  v_request_id := net.http_post(
    url := 'https://api.github.com/repos/Flakpak/fidwastafid/actions/workflows/' || p_workflow || '/dispatches',
    body := '{"ref":"main"}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || jeton,
      'Accept', 'application/vnd.github+json',
      'Content-Type', 'application/json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'fidwastafid-pgcron'
    ),
    timeout_milliseconds := 10000
  );

  insert into public.declenchements (workflow, request_id) values (p_workflow, v_request_id);
  return v_request_id;
end
$$;

revoke all on function public.declencher_workflow(text) from public, anon, authenticated;

-- Renvoie le nombre d'écarts signalés. Un message Discord par écart.
create function public.verifier_declenchements() returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  webhook text;
  v_jour date := public.jour_maroc();
  v_workflow text;
  v_demande record;
  v_detail text;
  ecarts integer := 0;
  v_messages text[] := '{}';
  v_message text;
begin
  select s.decrypted_secret into webhook
    from vault.decrypted_secrets s
   where s.name = 'discord_alerte_webhook';
  if webhook is null or webhook = '' then
    raise exception 'verifier_declenchements : secret discord_alerte_webhook absent de Vault';
  end if;

  foreach v_workflow in array array['db-backup.yml', 'pipeline-quotidien.yml'] loop
    v_detail := null;

    select d.request_id, r.id as reponse_id, r.status_code, r.error_msg, r.timed_out
      into v_demande
      from public.declenchements d
      left join net._http_response r on r.id = d.request_id
     where d.workflow = v_workflow
       and (d.demande_le at time zone 'UTC')::date = v_jour
     order by (r.status_code = 204) desc nulls last, d.demande_le desc
     limit 1;

    if not found then
      v_detail := 'aucun déclenchement pg_cron aujourd''hui';
    elsif v_demande.reponse_id is null then
      v_detail := 'aucune réponse HTTP de GitHub (requête ' || coalesce(v_demande.request_id::text, 'inconnue') || ')';
    elsif v_demande.status_code is distinct from 204 then
      v_detail := 'code HTTP ' || coalesce(v_demande.status_code::text, 'absent')
        || ' au lieu de 204'
        || case when v_demande.timed_out then ', délai dépassé' else '' end
        || coalesce(', ' || v_demande.error_msg, '');
    end if;

    if v_detail is not null then
      v_messages := v_messages || ('⚠️ fidwastafid — ' || v_workflow || ' : ' || v_detail || ' (' || v_jour::text || ')');
    end if;
  end loop;

  if not exists (
    select 1 from public.pipeline_runs p
     where p.cree_le >= (v_jour + time '05:07') at time zone 'UTC'
  ) then
    v_messages := v_messages
      || ('⚠️ fidwastafid — pipeline-quotidien.yml : aucun run enregistré dans pipeline_runs depuis 05:07 UTC (' || v_jour::text || ')');
  end if;

  foreach v_message in array v_messages loop
    perform net.http_post(
      url := webhook,
      body := jsonb_build_object('content', left(v_message, 2000)),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
    ecarts := ecarts + 1;
  end loop;

  return ecarts;
end
$$;

revoke all on function public.verifier_declenchements() from public, anon, authenticated;

-- Planificateur en UTC (cron.timezone = GMT, vérifié en production).
select cron.schedule('fws-declencher-db-backup', '7 3 * * *', $$select public.declencher_workflow('db-backup.yml')$$);
select cron.schedule('fws-declencher-pipeline', '7 5 * * *', $$select public.declencher_workflow('pipeline-quotidien.yml')$$);
select cron.schedule('fws-verifier-declenchements', '0 6 * * *', $$select public.verifier_declenchements()$$);
