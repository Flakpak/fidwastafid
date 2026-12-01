-- 0035 — public.jour_maroc() : jour marocain à décalage fixe (lot TZ-1, 30/11/2026).
--
-- Le Maroc est en GMT (UTC+0) permanent depuis le 20/09/2026 (décret
-- n° 2.26.530). Le tzdata du Postgres de production est obsolète et applique
-- encore UTC+1 au fuseau marocain : le nom de fuseau n'est plus utilisé
-- (CONTRAT-V1 §3, vingt-huitième amendement).
--
-- Si le décalage légal change : remplacer cette fonction par une nouvelle
-- migration ET mettre à jour MAROC_UTC_OFFSET_MIN
-- (packages/schemas/src/jourMaroc.ts). La CI signale l'écart.
--
-- STABLE, jamais IMMUTABLE : le résultat dépend de now().

create function public.jour_maroc() returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'UTC')::date
$$;

comment on function public.jour_maroc() is
  'Jour marocain, décalage fixe UTC+0 : GMT permanent depuis le 20/09/2026 (décret n° 2.26.530). Jumelle TS : jourMaroc(), packages/schemas/src/jourMaroc.ts.';
