-- 0050 — Contrôle de 06:00 par source et nom canonique de Bringo (lot CONF-1, 50e amendement).
--
-- Le 12/12/2026, le contrôle de 06:00 n'a rien signalé alors que sept des huit sources n'avaient
-- produit aucune ligne : il se contentait d'une ligne quelconque dans pipeline_runs depuis
-- 05:07 UTC (l'échec de Bringo, enregistré sous le nom « bringo » au lieu de « bringo-casablanca »,
-- l'a satisfait). Désormais, pour chaque source attendue, il signale l'absence de ligne du jour,
-- avec le dernier run connu de la source (date et cause) s'il existe.
--
-- 1. Nom canonique : la seule ligne historique « bringo » (run 48934438817, 12/12/2026) devient
--    « bringo-casablanca ». Aucune ligne supprimée. Correspondance côté code :
--    apps/pipeline/_lib/pipelineRuns.mjs (ALIAS_SOURCES).
-- 2. http_prive.sources_attendues() : la liste des sources attendues. Elle doit rester identique
--    à SOURCES_ATTENDUES de .github/workflows/pipeline-quotidien.yml (liste de référence,
--    à côté des étapes de collecte) ; apps/pipeline/tests/conf-1.test.mjs le vérifie à chaque CI.
-- 3. http_prive.ecarts_sources(jour) : un écart par source attendue sans ligne du jour.
-- 4. public.verifier_declenchements() : ajoute ces écarts à ceux de 0049 (inchangés).
-- Aucune table créée : pas de RLS à poser.

update public.pipeline_runs set source = 'bringo-casablanca' where source = 'bringo';

create function http_prive.sources_attendues() returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['bringo-casablanca', 'inwi', 'universparadiscount', 'kiabi', 'carrefour', 'ab-maroc', 'aswakassalam', 'biougnach']::text[]
$$;

create function http_prive.ecarts_sources(p_jour date default public.jour_maroc()) returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_debut timestamptz := (p_jour + time '05:07') at time zone 'UTC';
  v_source text;
  v_derniere record;
  v_messages text[] := '{}';
begin
  foreach v_source in array http_prive.sources_attendues() loop
    if not exists (
      select 1 from public.pipeline_runs p where p.source = v_source and p.cree_le >= v_debut
    ) then
      select p.cause, p.cree_le into v_derniere
        from public.pipeline_runs p
       where p.source = v_source and p.cree_le < v_debut
       order by p.cree_le desc
       limit 1;
      v_messages := v_messages || ('⚠️ fidwastafid — source ' || v_source
        || ' : aucune ligne pipeline_runs depuis 05:07 UTC (' || p_jour::text || ')'
        || case when found
             then ' ; dernier run connu le ' || to_char(v_derniere.cree_le at time zone 'UTC', 'DD/MM')
                  || ', cause « ' || v_derniere.cause || ' »'
             else ' ; aucun run connu' end);
    end if;
  end loop;
  return v_messages;
end
$$;

-- Contrôle de 06:00 : déclenchements du jour + sources attendues (0050) + toutes les tâches fws-*.
-- Renvoie le nombre d'écarts. Tous les messages sont tentés ; un envoi en échec lève : le job
-- pg_cron échoue, et le contrôle du lendemain le signale.
create or replace function public.verifier_declenchements() returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  webhook text;
  v_ecarts text[];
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

  v_ecarts := http_prive.ecarts_du_jour() || http_prive.ecarts_sources() || http_prive.ecarts_taches(now(), 'fws-%');
  v_messages := http_prive.message_controle(v_ecarts, public.jour_maroc());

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
      cardinality(v_ecarts), cardinality(v_echecs), array_to_string(v_echecs, ' ; ');
  end if;

  return cardinality(v_ecarts);
end
$$;

revoke execute on function public.verifier_declenchements() from public, anon, authenticated, service_role;
revoke execute on function http_prive.sources_attendues() from public;
revoke execute on function http_prive.ecarts_sources(date) from public;
