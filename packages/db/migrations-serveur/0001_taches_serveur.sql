-- 0001 (base du serveur) — Tâches planifiées par le serveur (lot DATA-4b, amendement 58).
--
-- Ce dossier n'est JAMAIS lu par Supabase ni par migrations-check : il ne s'applique qu'à la base du serveur
-- (fws-base demarrer), après packages/db/migrations et packages/db/migrations-auth.
--
-- 1. La base n'effectue aucun appel vers Internet : les tâches qui appelaient http_prive et Vault sont retirées.
--    Les envois (déclenchement du pipeline, alertes et résumés Discord) sont faits par des tâches du serveur
--    (fws-taches) ; la base ne fait que CALCULER et rendre des données.
-- 2. pg_cron ne garde que les tâches internes : 4 vagues de publication, travaux quotidiens, rétention des
--    relevés, aux mêmes heures UTC qu'avant. Elles ne sont planifiées qu'à l'activation (fws-taches activer).
-- 3. Aucune nouvelle table : pas de RLS à poser. Aucun EXECUTE pour PUBLIC, anon, authenticated, service_role.

set client_min_messages = warning;

-- ── 1. Retrait des appels vers Internet ───────────────────────────────────────────────────────────────
drop function if exists public.declencher_workflow(text);
drop function if exists public.verifier_declenchements();
drop function if exists analytique.envoyer_resume_hebdomadaire();
drop function if exists http_prive.poster(text, http_prive.http_header[], text);
drop function if exists http_prive.base_github();
-- stubs inertes de DATA-4a (extension http et Vault) : plus aucune fonction ne s'en sert
drop type if exists http_prive.http_response, http_prive.http_request, http_prive.http_header cascade;
drop schema if exists vault cascade;

-- ── 2. Calculs rendus sous forme de données ───────────────────────────────────────────────────────────
-- Écarts du jour, un message par écart : mêmes règles et mêmes textes que 0037, pour le seul workflow encore
-- déclenché (pipeline-quotidien.yml) : la sauvegarde de la base n'est plus déclenchée par la base.
create or replace function http_prive.ecarts_du_jour() returns text[]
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
  foreach v_workflow in array array['pipeline-quotidien.yml'] loop
    v_detail := null;

    select d.status_code, d.erreur
      into v_ligne
      from public.declenchements d
     where d.workflow = v_workflow
       and (d.demande_le at time zone 'UTC')::date = v_jour
     order by (d.status_code = 204) desc nulls last, d.demande_le desc
     limit 1;

    if not found then
      v_detail := 'aucun déclenchement par le serveur aujourd''hui';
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

-- Messages du contrôle de 06:00 (écarts du jour + sources attendues + tâches fws-*), déjà découpés pour Discord.
-- Tableau vide : rien à signaler.
create function public.controle_messages() returns text[]
language sql
security definer
set search_path = ''
as $$
  select http_prive.message_controle(
    http_prive.ecarts_du_jour() || http_prive.ecarts_sources() || http_prive.ecarts_taches(now(), 'fws-%'),
    public.jour_maroc())
$$;

-- Messages du résumé hebdomadaire (semaine écoulée), déjà découpés pour Discord.
create function public.resume_hebdomadaire_messages() returns text[]
language sql
security definer
set search_path = ''
as $$ select analytique.resume_hebdomadaire(public.jour_maroc()) $$;

-- Trace d'une demande de déclenchement faite par le serveur (même table et mêmes colonnes qu'avant).
create function public.declenchement_noter(p_workflow text, p_status integer, p_erreur text) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare v_id bigint;
begin
  if p_workflow is null or p_workflow not in ('pipeline-quotidien.yml') then
    raise exception 'declenchement_noter : workflow non autorisé (%)', p_workflow;
  end if;
  insert into public.declenchements (workflow, status_code, erreur)
  values (p_workflow, p_status, left(p_erreur, 500))
  returning id into v_id;
  return v_id;
end
$$;

-- Purge du journal des écartés : même règle que le pipeline (30 jours).
create function public.purger_ecartes() returns integer
language sql
security definer
set search_path = ''
as $$
  with supprimes as (delete from public.pipeline_ecartes where cree_le < now() - make_interval(days => 30) returning 1)
  select count(*)::integer from supprimes
$$;

-- ── 3. Tâches internes de pg_cron (planifiées seulement à l'activation) ───────────────────────────────
-- Heures UTC inchangées : 4 vagues (08, 12, 17, 21), travaux quotidiens 06:30, rétention des relevés le 1er à 02:17.
-- Exécutées par fws_taches (EXECUTE seulement, base-droits.sql). Lancée en superutilisateur par fws-taches.
create function public.activer_taches_internes() returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_n integer := 0;
  t record;
begin
  for t in select * from (values
    ('fws-publier-vague-08', '0 8 * * *',    'select public.publier_vague()'),
    ('fws-publier-vague-12', '0 12 * * *',   'select public.publier_vague()'),
    ('fws-publier-vague-17', '0 17 * * *',   'select public.publier_vague()'),
    ('fws-publier-vague-21', '0 21 * * *',   'select public.publier_vague()'),
    ('fws-retention-releves', '17 2 1 * *',  'select public.retention_releves()'),
    ('fws-indicateurs',       '30 6 * * *',  'select analytique.travaux_quotidiens()')
  ) as v(nom, horaire, commande) loop
    perform cron.schedule_in_database(t.nom, t.horaire, t.commande, current_database(), 'fws_taches');
    v_n := v_n + 1;
  end loop;
  execute format('alter database %I set fws.taches_actives = ''on''', current_database());
  return v_n;
end
$$;

create function public.desactiver_taches_internes() returns integer
language plpgsql
set search_path = ''
as $$
declare v_n integer;
begin
  execute format('alter database %I reset fws.taches_actives', current_database());
  select count(*) into v_n from cron.job;
  perform cron.unschedule(jobid) from cron.job;
  return v_n;
end
$$;

-- ── 4. Droits ─────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.controle_messages(), public.resume_hebdomadaire_messages(),
  public.declenchement_noter(text, integer, text), public.purger_ecartes(),
  public.activer_taches_internes(), public.desactiver_taches_internes()
  from public, anon, authenticated, service_role;
