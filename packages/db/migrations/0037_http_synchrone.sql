-- 0037 — Appels HTTP synchrones par l'extension http, pg_net retirée (lot CRON-1, 01/12/2026).
--
-- pg_net gardait jeton et webhook en clair dans net.http_request_queue, lisible
-- par tout rôle LOGIN ; ses droits ne sont pas révocables sur Supabase
-- (propriétaire supabase_admin). Ceux de http non plus : le verrou est USAGE
-- sur le schéma privé http_prive, réservé à postgres. L'appel est synchrone,
-- donc aucun secret n'est écrit en table (CONTRAT-V1, trentième amendement).
--
-- HTTPS uniquement. CURLOPT_SSL_VERIFYPEER et CURLOPT_SSL_VERIFYHOST ne sont
-- jamais posées : http_reset_curlopt() remet les options de la session à leur
-- valeur par défaut (vérification active) avant chaque appel.

create schema if not exists http_prive authorization postgres;
revoke all on schema http_prive from public, anon, authenticated, service_role;
create extension if not exists http with schema http_prive;

alter table public.declenchements
  add column status_code integer,
  add column erreur text;
alter table public.declenchements alter column request_id drop not null;
comment on column public.declenchements.request_id is 'historique pg_net';

-- Base de l'API GitHub, isolée pour que les tests puissent la remplacer.
create function http_prive.base_github() returns text
language sql
immutable
set search_path = ''
as $$ select 'https://api.github.com'::text $$;

-- POST JSON synchrone, 10 s. Lève si l'URL n'est pas en https:// ou si le réseau échoue.
create function http_prive.poster(p_url text, p_entetes http_prive.http_header[], p_corps text) returns integer
language plpgsql
set search_path = ''
as $$
declare
  reponse http_prive.http_response;
begin
  if p_url is null or left(p_url, 8) <> 'https://' then
    raise exception 'poster : URL refusée, https:// obligatoire';
  end if;
  perform http_prive.http_reset_curlopt();
  perform http_prive.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000');
  perform http_prive.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '10000');
  reponse := http_prive.http(
    ('POST', p_url, p_entetes, 'application/json', p_corps)::http_prive.http_request
  );
  return reponse.status;
end
$$;

create or replace function public.declencher_workflow(p_workflow text) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  jeton text;
  v_url text;
  v_status integer;
  v_erreur text;
  v_id bigint;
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

  v_url := http_prive.base_github() || '/repos/Flakpak/fidwastafid/actions/workflows/' || p_workflow || '/dispatches';
  if left(v_url, 8) <> 'https://' then
    raise exception 'declencher_workflow : URL refusée, https:// obligatoire';
  end if;

  begin
    v_status := http_prive.poster(
      v_url,
      array[
        http_prive.http_header('Authorization', 'Bearer ' || jeton),
        http_prive.http_header('Accept', 'application/vnd.github+json'),
        http_prive.http_header('X-GitHub-Api-Version', '2022-11-28'),
        http_prive.http_header('User-Agent', 'fidwastafid-pgcron')
      ],
      '{"ref":"main"}'
    );
  exception when others then
    v_erreur := replace(sqlerrm, jeton, '***');
  end;

  -- Un code autre que 204 ou une erreur réseau ne lève pas : la ligne suffit,
  -- le contrôle de 06:00 UTC alerte.
  insert into public.declenchements (workflow, status_code, erreur)
  values (p_workflow, v_status, v_erreur)
  returning id into v_id;
  return v_id;
end
$$;

-- Écarts du jour, un message par écart.
create function http_prive.ecarts_du_jour() returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_jour date := public.jour_maroc();
  v_workflow text;
  v_ligne record;
  v_detail text;
  v_messages text[] := '{}';
begin
  foreach v_workflow in array array['db-backup.yml', 'pipeline-quotidien.yml'] loop
    v_detail := null;

    select d.status_code, d.erreur
      into v_ligne
      from public.declenchements d
     where d.workflow = v_workflow
       and (d.demande_le at time zone 'UTC')::date = v_jour
     order by (d.status_code = 204) desc nulls last, d.demande_le desc
     limit 1;

    if not found then
      v_detail := 'aucun déclenchement pg_cron aujourd''hui';
    elsif v_ligne.status_code is distinct from 204 then
      v_detail := coalesce(
        'code HTTP ' || v_ligne.status_code::text || ' au lieu de 204',
        'erreur : ' || v_ligne.erreur,
        'aucun code HTTP enregistré'
      );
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

  return v_messages;
end
$$;

-- Renvoie le nombre d'écarts signalés. Tous les messages sont tentés, puis un
-- seul envoi en échec lève : le job pg_cron échoue, visible dans cron.job_run_details.
create or replace function public.verifier_declenchements() returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  webhook text;
  v_messages text[];
  v_message text;
  v_status integer;
  v_echecs text[] := '{}';
begin
  select s.decrypted_secret into webhook
    from vault.decrypted_secrets s
   where s.name = 'discord_alerte_webhook';
  if webhook is null or webhook = '' then
    raise exception 'verifier_declenchements : secret discord_alerte_webhook absent de Vault';
  end if;
  if left(webhook, 8) <> 'https://' then
    raise exception 'verifier_declenchements : URL refusée, https:// obligatoire';
  end if;

  v_messages := http_prive.ecarts_du_jour();

  foreach v_message in array v_messages loop
    begin
      v_status := http_prive.poster(webhook, null, jsonb_build_object('content', left(v_message, 2000))::text);
      if v_status is distinct from 204 then
        v_echecs := v_echecs || ('code HTTP ' || coalesce(v_status::text, 'absent'));
      end if;
    exception when others then
      v_echecs := v_echecs || replace(sqlerrm, webhook, '***');
    end;
  end loop;

  if cardinality(v_echecs) > 0 then
    raise exception 'verifier_declenchements : % écart(s), % envoi(s) Discord en échec (%)',
      cardinality(v_messages), cardinality(v_echecs), array_to_string(v_echecs, ' ; ');
  end if;

  return cardinality(v_messages);
end
$$;

revoke execute on function public.declencher_workflow(text) from public, anon, authenticated, service_role;
revoke execute on function public.verifier_declenchements() from public, anon, authenticated, service_role;
revoke execute on function http_prive.base_github() from public;
revoke execute on function http_prive.poster(text, http_prive.http_header[], text) from public;
revoke execute on function http_prive.ecarts_du_jour() from public;

drop extension pg_net;
