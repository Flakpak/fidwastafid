-- 0052 — Dix sources SRC-5 et cause « partiel_crawl_delay » (lot SRC-5, 52e amendement).
--
-- 1. pipeline_runs.cause accepte « partiel_crawl_delay » : lecture arrêtée par le budget de temps de la
--    source (15 minutes) sous un Crawl-delay long. Ni échec ni alerte d'erreur ; les cinq valeurs de la
--    migration 0020 sont conservées à l'identique.
-- 2. http_prive.sources_attendues() : les huit sources historiques puis les dix nouvelles. La liste doit rester
--    identique à SOURCES_ATTENDUES de .github/workflows/pipeline-quotidien.yml (apps/pipeline/tests/conf-1.test.mjs
--    le vérifie à chaque CI). Corps de la fonction identique à celui de 0050 hors la liste ; les droits restent ceux de 0050.
-- Aucune table créée : pas de RLS à poser.

set local lock_timeout = '5s';

alter table public.pipeline_runs drop constraint if exists pipeline_runs_cause_check;
alter table public.pipeline_runs
  add constraint pipeline_runs_cause_check
  check (cause in ('injoignable', 'rien_retenu', 'deja_en_base', 'ok', 'partiel_crawl_delay'));

create or replace function http_prive.sources_attendues() returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['bringo-casablanca', 'inwi', 'universparadiscount', 'kiabi', 'carrefour', 'ab-maroc', 'aswakassalam', 'biougnach', 'guzelhome', 'monjouet', 'vincicosmetique', 'mobilia', 'ambiance-design', 'lematelas', 'diamantine', 'yves-rocher', 'excellence', 'electrobousfiha']::text[]
$$;
