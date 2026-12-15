-- Préparation de la base de recette avant la restauration (REC-1). Exécuté par fws-recette-charger
-- (superutilisateur, base fidwastafid_recette recréée de zéro). Aucun mot de passe ici.
-- Les mots de passe des rôles sont posés par le chargeur (ALTER ROLE ... PASSWORD), jamais dans ce fichier.

-- Rôles de la recette (conception §4, suffixe _recette) ; aucun droit croisé avec la production
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'fws_proprietaire_recette') then create role fws_proprietaire_recette nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'fws_migration_recette') then create role fws_migration_recette login in role fws_proprietaire_recette; end if;
  if not exists (select 1 from pg_roles where rolname = 'fws_web_recette') then create role fws_web_recette login bypassrls connection limit 10; end if;
  if not exists (select 1 from pg_roles where rolname = 'fws_lecture_recette') then create role fws_lecture_recette login bypassrls connection limit 5; end if;
  if not exists (select 1 from pg_roles where rolname = 'fws_taches_recette') then create role fws_taches_recette nologin; end if;
  -- rôles Supabase référencés par les politiques RLS : sans connexion, pour que les politiques se chargent
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
  -- rôle de lecture du schéma analytique, référencé par ses politiques RLS
  if not exists (select 1 from pg_roles where rolname = 'lecture_analytique') then create role lecture_analytique nologin noinherit; end if;
end $$;

-- schéma « extensions » comme chez Supabase : les fonctions du dump y référencent unaccent, pg_trgm, pgcrypto, uuid-ossp
create schema if not exists extensions authorization fws_proprietaire_recette;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
-- comme en production : unaccent est installée dans le schéma public (analytique.sans_accents l'y référence)
create extension if not exists unaccent with schema public;
create extension if not exists "uuid-ossp" with schema extensions;
grant usage on schema extensions to public;

-- schéma auth minimal : auth.uid() renvoie NULL (aucune session en recette)
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create or replace function auth.role() returns text language sql stable as $$ select null::text $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select null::jsonb $$;
grant usage on schema auth to public;
grant execute on all functions in schema auth to public;

-- pg_cron : installée dans la base de recette (cron.database_name), aucune tâche n'est jamais restaurée
create extension if not exists pg_cron;

alter database fidwastafid_recette set search_path = public, extensions;
