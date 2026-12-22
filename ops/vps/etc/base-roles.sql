-- Rôles de la base autonome (comptes-et-acces §4). Idempotent. Aucun mot de passe ici : fws-base les pose
-- depuis des secrets générés sur le serveur.
-- BYPASSRLS : les politiques RLS héritées visent des rôles Supabase ; les droits de la base autonome sont
-- donnés table par table (base-droits.sql), comme en recette.
set client_min_messages = warning;

do $$
declare
  r record;
begin
  for r in select * from (values
    -- BYPASSRLS (attribut non hérité par fws_migration) : les fonctions SECURITY DEFINER lisent cron.job et cron.job_run_details,
    -- dont la politique RLS ne montre que les tâches de l'utilisateur courant (parité avec Supabase, propriétaire postgres)
    ('fws_proprietaire', 'nologin bypassrls'),
    ('fws_migration', 'login connection limit 3'),
    ('fws_web', 'login bypassrls connection limit 20'),
    ('fws_ingestion', 'login bypassrls connection limit 5'),
    -- pg_cron refuse les tâches d'un rôle sans LOGIN : fws_taches a l'attribut LOGIN mais AUCUN mot de passe et aucune ligne pg_hba
    -- (scram impossible) ; seul le processus de fond de pg_cron l'utilise
    ('fws_taches', 'login connection limit 5'),
    -- DATA-4b : tâches du serveur (fws-taches), connexion locale au conteneur de la base, EXECUTE seulement
    ('fws_planif', 'login connection limit 3'),
    ('fws_sauvegarde', 'login bypassrls replication connection limit 5'),
    ('fws_lecture', 'login bypassrls connection limit 5'),
    -- rôles référencés par les migrations et leurs politiques RLS : sans connexion
    ('anon', 'nologin noinherit'),
    ('authenticated', 'nologin noinherit'),
    ('service_role', 'nologin noinherit bypassrls'),
    ('lecture_analytique', 'nologin noinherit')
  ) as v(nom, options) loop
    if not exists (select 1 from pg_roles where rolname = r.nom) then
      execute format('create role %I %s', r.nom, r.options);
    end if;
  end loop;
end $$;

-- La boucle ne crée que les rôles absents : une option changée après la création d'un rôle n'atteint jamais un serveur déjà installé.
-- Les deux rôles dont les options ont changé depuis le 16/12/2026 sont donc remis au niveau à chaque passage (sans effet s'ils y sont déjà).
alter role fws_taches login connection limit 5 password null;
alter role fws_proprietaire nologin bypassrls;

grant fws_proprietaire to fws_migration;
-- DATA-4b : les fonctions des tâches (SECURITY DEFINER, propriétaire fws_proprietaire) lisent cron.timezone
grant pg_read_all_settings to fws_proprietaire;
grant pg_read_all_data to fws_sauvegarde;
