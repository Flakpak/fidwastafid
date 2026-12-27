-- 0055 — Cinq enseignes SRC-6, filtre « neuf », interrupteur (lot SRC-6, 65e amendement).
--
-- 0054 est réservée par la branche ev/marquage. À appliquer sur la base du SERVEUR seulement (Supabase est figé), avec la
-- mise en ligne du même code. Idempotente : la rejouer ne change rien.
--
-- 1. Enseignes : « iStyle », « Playstore » et « Mojaa » créées si leur slug est absent. « Decathlon » et « Lemobilier »
--    existent déjà et sont réutilisées, avec leurs deals ; la seconde prend le nom exact « Le Mobilier », slug inchangé.
-- 2. http_prive.sources_attendues() (contrôle de 06:00) : les 18 sources puis les cinq nouvelles, même liste et même ordre
--    que SOURCES_ATTENDUES du workflow (conf-1.test.mjs le vérifie). Corps identique à 0052 hors la liste, droits conservés.
-- 3. pipeline_ecartes.motif accepte « non_neuf » (occasion, usagé, reconditionné, déballé, exposition) et « produit_pirate ».
-- 4. pipeline_runs.cause accepte « coupee » : source coupée exprès (SOURCES_COUPEES), ni échec ni alerte.
-- Aucune table créée : pas de RLS à poser. Aucun deal modifié.

set local lock_timeout = '5s';

insert into public.enseignes (slug, nom)
values ('istyle', 'iStyle'), ('playstore', 'Playstore'), ('lemobilier', 'Le Mobilier'), ('mojaa', 'Mojaa'), ('decathlon', 'Decathlon')
on conflict (slug) do nothing;

update public.enseignes set nom = 'Le Mobilier' where slug = 'lemobilier' and nom <> 'Le Mobilier';

create or replace function http_prive.sources_attendues() returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['bringo-casablanca', 'inwi', 'universparadiscount', 'kiabi', 'carrefour', 'ab-maroc', 'aswakassalam', 'biougnach', 'guzelhome', 'monjouet', 'vincicosmetique', 'mobilia', 'ambiance-design', 'lematelas', 'diamantine', 'yves-rocher', 'excellence', 'electrobousfiha', 'decathlon', 'istyle', 'playstore', 'lemobilier', 'mojaa']::text[]
$$;

alter table public.pipeline_ecartes drop constraint if exists pipeline_ecartes_motif_check;
alter table public.pipeline_ecartes
  add constraint pipeline_ecartes_motif_check
  check (motif in ('remise_insuffisante', 'remise_excessive', 'epuise', 'prix_barre_gonfle', 'contenu_exclu', 'report_plafond', 'non_neuf', 'produit_pirate'));

alter table public.pipeline_runs drop constraint if exists pipeline_runs_cause_check;
alter table public.pipeline_runs
  add constraint pipeline_runs_cause_check
  check (cause in ('injoignable', 'rien_retenu', 'deja_en_base', 'ok', 'partiel_crawl_delay', 'coupee'));
