-- 0049 — Surveillance de toutes les tâches planifiées (lot BACKUP-1, PR B, 47e amendement).
--
-- Le contrôle de 06:00 UTC (fws-verifier-declenchements) ne regardait que les déclenchements
-- de la sauvegarde et du pipeline : un échec de fws-publier-vague-*, fws-retention-releves,
-- fws-indicateurs ou fws-resume-hebdo ne restait que dans cron.job_run_details, que personne
-- ne lit. Désormais il parcourt les 24 dernières heures de cron.job_run_details pour toutes
-- les tâches fws-* actives :
--   - exécution en échec (status = 'failed') ;
--   - exécution bloquée (toujours en cours plus d'une heure après son départ) ;
--   - tâche attendue sans exécution, d'après son horaire dans cron.job : une occurrence de
--     l'horaire dans la fenêtre sans départ dans les 10 minutes qui suivent.
-- Tous les écarts du contrôle partent en un seul message Discord (découpé seulement au-delà
-- de la limite de Discord). Les tâches surveillées elles-mêmes ne changent pas.
--
-- Exige pg_cron, http et Vault (image de la CI, production).

-- Un champ d'expression cron (minute, heure, jour, mois, jour de semaine) contient-il la
-- valeur ? Formes acceptées : *, n, a-b, */p, a-b/p, n/p et leurs listes séparées par des
-- virgules. Une forme inconnue lève : un horaire illisible ne doit pas passer pour « rien
-- d'attendu ».
create function http_prive.cron_champ(p_champ text, p_valeur integer, p_min integer, p_max integer)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_partie text;
  v_plage text;
  v_pas integer;
  v_debut integer;
  v_fin integer;
begin
  foreach v_partie in array string_to_array(p_champ, ',') loop
    v_pas := 1;
    v_plage := v_partie;
    if position('/' in v_partie) > 0 then
      v_plage := split_part(v_partie, '/', 1);
      v_pas := split_part(v_partie, '/', 2)::integer;
    end if;
    if v_plage = '*' then
      v_debut := p_min; v_fin := p_max;
    elsif v_plage ~ '^\d+-\d+$' then
      v_debut := split_part(v_plage, '-', 1)::integer; v_fin := split_part(v_plage, '-', 2)::integer;
    elsif v_plage ~ '^\d+$' then
      v_debut := v_plage::integer;
      v_fin := case when position('/' in v_partie) > 0 then p_max else v_debut end;
    else
      raise exception 'cron_champ : champ non reconnu (%)', p_champ;
    end if;
    if v_pas < 1 then
      raise exception 'cron_champ : pas invalide (%)', p_champ;
    end if;
    if p_valeur between v_debut and v_fin and (p_valeur - v_debut) % v_pas = 0 then
      return true;
    end if;
  end loop;
  return false;
end
$$;

-- L'horaire cron à cinq champs correspond-il à la minute p_minute (heure du planificateur) ?
-- Règle cron : si le jour du mois et le jour de semaine sont tous deux restreints, l'un ou
-- l'autre suffit. Jour de semaine : 0 et 7 = dimanche.
create function http_prive.cron_correspond(p_horaire text, p_minute timestamp)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c text[] := regexp_split_to_array(btrim(p_horaire), '\s+');
  v_jour boolean;
  v_semaine boolean;
  v_dow integer := extract(dow from p_minute)::integer;
begin
  if cardinality(c) <> 5 then
    raise exception 'cron_correspond : horaire non reconnu (%)', p_horaire;
  end if;
  if not http_prive.cron_champ(c[1], extract(minute from p_minute)::integer, 0, 59)
     or not http_prive.cron_champ(c[2], extract(hour from p_minute)::integer, 0, 23)
     or not http_prive.cron_champ(c[4], extract(month from p_minute)::integer, 1, 12) then
    return false;
  end if;
  v_jour := http_prive.cron_champ(c[3], extract(day from p_minute)::integer, 1, 31);
  v_semaine := http_prive.cron_champ(c[5], v_dow, 0, 7)
               or (v_dow = 0 and http_prive.cron_champ(c[5], 7, 0, 7));
  if c[3] <> '*' and c[5] <> '*' then
    return v_jour or v_semaine;
  end if;
  return v_jour and v_semaine;
end
$$;

-- Écarts des tâches pg_cron sur les 24 heures qui précèdent p_maintenant, un texte par écart.
-- Fenêtre des occurrences attendues : de la minute de p_maintenant moins 24 h jusqu'à
-- p_maintenant moins 15 minutes (une tâche qui vient de partir n'est pas encore jugée).
-- p_motif sert aux tests (tâches fws-test-*) ; la production garde 'fws-%'.
create function http_prive.ecarts_taches(p_maintenant timestamptz default now(), p_motif text default 'fws-%')
returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tz text := coalesce(nullif(current_setting('cron.timezone', true), ''), 'GMT');
  v_debut timestamptz := date_trunc('minute', p_maintenant) - interval '24 hours';
  v_fin timestamptz := p_maintenant - interval '15 minutes';
  v_tache record;
  v_ligne record;
  v_messages text[] := '{}';
begin
  for v_tache in
    select j.jobid, j.jobname, j.schedule from cron.job j
     where j.active and j.jobname like p_motif
     order by j.jobname
  loop
    -- Exécutions en échec.
    for v_ligne in
      select d.start_time, d.return_message from cron.job_run_details d
       where d.jobid = v_tache.jobid and d.start_time >= v_debut and d.start_time <= p_maintenant
         and d.status = 'failed'
       order by d.start_time
    loop
      v_messages := v_messages || (v_tache.jobname || ' : échec le '
        || to_char(v_ligne.start_time at time zone 'UTC', 'DD/MM à HH24:MI') || ' UTC'
        || coalesce(' (' || left(regexp_replace(v_ligne.return_message, '\s+', ' ', 'g'), 200) || ')', ''));
    end loop;

    -- Exécutions bloquées.
    for v_ligne in
      select d.start_time, d.status from cron.job_run_details d
       where d.jobid = v_tache.jobid and d.start_time >= v_debut
         and d.start_time < p_maintenant - interval '1 hour'
         and d.status in ('starting', 'running', 'connecting', 'sending')
       order by d.start_time
    loop
      v_messages := v_messages || (v_tache.jobname || ' : toujours « ' || v_ligne.status || ' » depuis le '
        || to_char(v_ligne.start_time at time zone 'UTC', 'DD/MM à HH24:MI') || ' UTC');
    end loop;

    -- Occurrences attendues sans exécution.
    for v_ligne in
      select m from generate_series(v_debut, v_fin, interval '1 minute') m
       where http_prive.cron_correspond(v_tache.schedule, m at time zone v_tz)
         and not exists (
           select 1 from cron.job_run_details d
            where d.jobid = v_tache.jobid
              and d.start_time >= m and d.start_time < m + interval '10 minutes')
       order by m
    loop
      v_messages := v_messages || (v_tache.jobname || ' : aucune exécution le '
        || to_char(v_ligne.m at time zone 'UTC', 'DD/MM à HH24:MI') || ' UTC (horaire « '
        || v_tache.schedule || ' »)');
    end loop;
  end loop;
  return v_messages;
end
$$;

-- Un seul message par contrôle : en-tête puis un écart par ligne, découpé seulement au-delà
-- de la limite de Discord (2 000 caractères).
create function http_prive.message_controle(p_ecarts text[], p_jour date)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(cardinality(p_ecarts), 0) = 0 then '{}'::text[]
    else analytique.decouper_messages(
      array['⚠️ fidwastafid — contrôle de 06:00 du ' || to_char(p_jour, 'DD/MM/YYYY') || ' : '
            || cardinality(p_ecarts) || ' écart(s)']
      || array(select '• ' || replace(e, '⚠️ fidwastafid — ', '') from unnest(p_ecarts) e),
      1900)
  end
$$;

-- Contrôle de 06:00 : déclenchements du jour (inchangé) + toutes les tâches fws-*.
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

  v_ecarts := http_prive.ecarts_du_jour() || http_prive.ecarts_taches(now(), 'fws-%');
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

revoke execute on function http_prive.cron_champ(text, integer, integer, integer) from public;
revoke execute on function http_prive.cron_correspond(text, timestamp) from public;
revoke execute on function http_prive.ecarts_taches(timestamptz, text) from public;
revoke execute on function http_prive.message_controle(text[], date) from public;
revoke execute on function public.verifier_declenchements() from public, anon, authenticated, service_role;
