-- 0056 — Six enseignes SRC-8 (lot SRC-8, 69e amendement).
--
-- À appliquer APRÈS 0055, sur la base du SERVEUR seulement (Supabase est figé), avec la mise en ligne du même code.
-- Idempotente : la rejouer ne change rien.
--
-- 1. Enseignes créées si leur slug est absent ; un nom déjà présent n'est jamais modifié.
-- 2. http_prive.sources_attendues() (contrôle de 06:00) : les 23 sources puis les six nouvelles, même liste et même ordre
--    que SOURCES_ATTENDUES du workflow (conf-1.test.mjs le vérifie). Corps identique à 0055 hors la liste, droits conservés.
-- Aucune table créée : pas de RLS à poser. Aucun deal modifié.

set local lock_timeout = '5s';

insert into public.enseignes (slug, nom)
values ('delonghi', 'De''Longhi'), ('puma', 'Puma'), ('dolidol', 'Dolidol'), ('king-jouet', 'King Jouet'), ('gobebe', 'Gobébé'), ('skechers', 'Skechers')
on conflict (slug) do nothing;

create or replace function http_prive.sources_attendues() returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['bringo-casablanca', 'inwi', 'universparadiscount', 'kiabi', 'carrefour', 'ab-maroc', 'aswakassalam', 'biougnach', 'guzelhome', 'monjouet', 'vincicosmetique', 'mobilia', 'ambiance-design', 'lematelas', 'diamantine', 'yves-rocher', 'excellence', 'electrobousfiha', 'decathlon', 'istyle', 'playstore', 'lemobilier', 'mojaa', 'delonghi', 'puma', 'dolidol', 'king-jouet', 'gobebe', 'skechers']::text[]
$$;
