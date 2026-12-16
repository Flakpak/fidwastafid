-- Préparation d'une base vierge avant de rejouer les migrations (DATA-4a). Exécuté une fois, par postgres.
-- Seuls les objets propres à Supabase listés dans docs/migration/ecarts-portabilite.md sont remplacés.
create schema if not exists extensions;
grant usage on schema extensions to public;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pg_cron;

-- STUBS INERTES, supprimés au lot DATA-4b : extension http (schéma http_prive) et Vault.
-- Les fonctions qui en dépendent (declencher_workflow, verifier_declenchements,
-- envoyer_resume_hebdomadaire) se créent, ne sont planifiées nulle part, et échouent si on les appelle.
create schema if not exists http_prive;
revoke all on schema http_prive from public;
create type http_prive.http_header as (field varchar, value varchar);
create type http_prive.http_request as (method text, uri varchar, headers http_prive.http_header[], content_type varchar, content varchar);
create type http_prive.http_response as (status integer, content_type varchar, headers http_prive.http_header[], content varchar);
create function http_prive.http_header(field varchar, value varchar) returns http_prive.http_header
language sql as $$ select row(field, value)::http_prive.http_header $$;
create function http_prive.http_set_curlopt(curlopt varchar, value varchar) returns boolean
language plpgsql as $$ begin raise exception 'base autonome : aucun appel HTTP (stub DATA-4a)'; end $$;
create function http_prive.http_reset_curlopt() returns boolean
language plpgsql as $$ begin raise exception 'base autonome : aucun appel HTTP (stub DATA-4a)'; end $$;
create function http_prive.http(request http_prive.http_request) returns http_prive.http_response
language plpgsql as $$ begin raise exception 'base autonome : aucun appel HTTP (stub DATA-4a)'; end $$;
revoke all on all functions in schema http_prive from public;

create schema if not exists vault;
revoke all on schema vault from public;
-- vue toujours vide : aucun secret en base
create view vault.decrypted_secrets as
  select null::text as name, null::text as decrypted_secret where false;
