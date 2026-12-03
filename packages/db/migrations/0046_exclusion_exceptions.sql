-- 0046 — Contenu exclu, exceptions (lot STAB-1, 03/12/2026, CONTRAT-V1 §3, trente-neuvième amendement).
-- « lie de vin » est une couleur : retirée du titre avant toute recherche (un autre « vin » reste exclu).
-- Dindy (dinde) et Koutoubia (volaille, bœuf, halal) rejoignent les exceptions de la charcuterie.
-- Faux positifs du run du 03/12 : taie d'oreiller « Lie de Vin », lot Dindy « jambon ».
-- Jumelle de packages/schemas/src/contenuExclu.ts. publier_vague (0040) inchangée, droits inchangés.

set local lock_timeout = '5s';

create or replace function public.contenu_exclu(titre text, origine text, categorie text) returns boolean
language sql
immutable
set search_path = ''
as $$
  with n as (
    select
      -- « lie de vin » (couleur) retiré d'abord : un autre « vin » du titre reste exclu.
      regexp_replace(' ' || trim(regexp_replace(regexp_replace(normalize(replace(lower(coalesce(titre, '')), 'œ', 'oe'), NFD),
        E'[̀-ͯ]', '', 'g'), '[^a-z0-9]+', ' ', 'g')) || ' ', ' lie de vin(?= )', ' ', 'g') as t,
      ' ' || trim(regexp_replace(regexp_replace(normalize(replace(lower(coalesce(origine, '')), 'œ', 'oe'), NFD),
        E'[̀-ͯ]', '', 'g'), '[^a-z0-9]+', ' ', 'g')) || ' ' as o
  )
  select
    exists (select 1 from unnest(array[
      'biere', 'bieres', 'bierre', 'bierres', 'vin', 'vins', 'whisky', 'vodka', 'rhum', 'gin', 'tequila', 'cognac',
      'aperitif', 'liqueur', 'cidre', 'spiritueux', 'sangria', 'heineken',
      'tire bouchon', 'verre a biere', 'verres a biere', 'verre a vin', 'verres a vin',
      'a champagne', 'carafe a vin', 'cave a vin', 'decanteur', 'shaker a cocktail',
      'verre a cocktail', 'verres a cocktail', 'kit cocktail',
      'porc', 'porcin', 'porcine', 'cochon', 'saindoux'
    ]) m where strpos(n.t, ' ' || m || ' ') > 0)
    or strpos(regexp_replace(n.t, ' sans alcool(?= )', ' ', 'g'), ' alcool ') > 0
    or (strpos(n.t, ' cocktail ') > 0
        and exists (select 1 from unnest(array['shaker', 'verre', 'verres']) m where strpos(n.t, ' ' || m || ' ') > 0))
    or (coalesce(categorie, '') = 'Alimentaire' and strpos(n.t, ' champagne ') > 0)
    or (coalesce(categorie, '') = 'Maison'
        and exists (select 1 from unnest(array['flute', 'flutes']) m where strpos(n.t, ' ' || m || ' ') > 0))
    or (exists (select 1 from unnest(array[
          'jambon', 'lardons', 'lardon', 'bacon', 'saucisson', 'chorizo', 'rillettes', 'salami', 'mortadelle', 'pancetta', 'coppa'
        ]) m where strpos(n.t, ' ' || m || ' ') > 0)
        and not exists (select 1 from unnest(array['dinde', 'volaille', 'poulet', 'boeuf', 'veau', 'halal', 'dindy', 'koutoubia']) m
                         where strpos(n.t, ' ' || m || ' ') > 0))
    or exists (select 1 from unnest(array['cave', 'vins', 'bieres', 'spiritueux', 'alcools', 'porc']) m
                where strpos(n.o, ' ' || m || ' ') > 0)
  from n
$$;

revoke execute on function public.contenu_exclu(text, text, text) from public, anon, authenticated, service_role;
