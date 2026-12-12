-- 0051 — État des sources retirées (lot CONF-1b, 51e amendement).
--
-- Une source retirée du run quotidien est contrôlée chaque jour (deux requêtes au plus,
-- apps/pipeline/controler-sources-retirees.mjs). Son dernier état et la date de son dernier
-- changement sont mémorisés ici ; un message Discord n'est envoyé qu'au passage de
-- « inaccessible » à « accessible ».
--
-- Amorçage : bestmark (retirée le 13/08/2026) et decathlon (retirée le 15/08/2026) sont
-- inaccessibles depuis leur retrait ; leur retour sera donc signalé une fois.
--
-- Aucun accès public : RLS activée sans policy, droits retirés à anon et authenticated ;
-- seul le pipeline (propriétaire) écrit. Port 5432, jamais 6543.

set local lock_timeout = '5s';

create table public.sources_retirees_etat (
  source text primary key,
  accessible boolean not null,
  change_le timestamptz not null default now(),
  verifie_le timestamptz not null default now(),
  detail text
);

alter table public.sources_retirees_etat enable row level security;

revoke all on public.sources_retirees_etat from public, anon, authenticated, service_role;
grant select on public.sources_retirees_etat to service_role;

insert into public.sources_retirees_etat (source, accessible, change_le, verifie_le, detail) values
  ('bestmark', false, '2026-08-13 00:00+00', now(), 'état initial : retirée du run le 13/08/2026'),
  ('decathlon', false, '2026-08-15 00:00+00', now(), 'état initial : retirée du run le 15/08/2026');
