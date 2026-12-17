-- 0053 — API d'ingestion (lot DATA-3a, 57e amendement).
--
-- La collecte dépose ses résultats par /api/v1/ingestion au lieu d'écrire en base.
--  - ingestion_jetons : jetons d'accès (empreinte SHA-256 seulement, jamais le jeton) ; deux jetons actifs
--    possibles pendant une rotation. Créés et révoqués par le propriétaire, jamais par l'API.
--  - ingestion_nonces : un nonce n'est accepté qu'une fois ; sert aussi à compter les requêtes par jeton
--    (limitation à 600 par 10 minutes). Purge par purger_ingestion_nonces() (rôle des tâches).
--  - ingestion_depots : un dépôt = une source entière d'un run ; unicité (run, source) = rejeu sans doublon.
--    Journal propre à l'ingestion (journal_audit exige un admin_id).
-- RLS activée sur chaque table, sans policy : aucun accès par PostgREST. Port 5432, jamais 6543.

set local lock_timeout = '5s';

create table public.ingestion_jetons (
  id bigint generated always as identity primary key,
  nom text not null unique check (nom ~ '^[a-z0-9-]{2,40}$'),
  empreinte text not null unique check (empreinte ~ '^[0-9a-f]{64}$'),
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  dernier_usage timestamptz
);

create table public.ingestion_nonces (
  nonce text primary key check (length(nonce) between 16 and 128),
  jeton_id bigint not null references public.ingestion_jetons (id),
  recu_le timestamptz not null default now()
);
create index ingestion_nonces_jeton_recu_idx on public.ingestion_nonces (jeton_id, recu_le);
create index ingestion_nonces_recu_idx on public.ingestion_nonces (recu_le);

create table public.ingestion_depots (
  id bigint generated always as identity primary key,
  public_id text not null unique check (length(public_id) between 12 and 40),
  run bigint not null check (run > 0),
  source text not null check (source ~ '^[a-z0-9-]{2,60}$'),
  empreinte_corps text not null check (empreinte_corps ~ '^[0-9a-f]{64}$'),
  etat text not null default 'recu' check (etat in ('recu', 'en_cours', 'termine', 'echoue')),
  motif text,
  bilan jsonb,
  cree_le timestamptz not null default now(),
  debut timestamptz,
  fin timestamptz,
  unique (run, source)
);
create index ingestion_depots_etat_idx on public.ingestion_depots (etat, id);

alter table public.ingestion_jetons enable row level security;
alter table public.ingestion_nonces enable row level security;
alter table public.ingestion_depots enable row level security;

revoke all on public.ingestion_jetons, public.ingestion_nonces, public.ingestion_depots from public, anon, authenticated, service_role;

-- Purge des nonces : l'API n'a aucun DELETE, la tâche planifiée appelle cette fonction (EXECUTE seulement).
-- Un nonce de plus de 15 minutes ne peut plus être rejoué (tolérance d'horloge de 5 minutes).
create function public.purger_ingestion_nonces() returns integer
language sql security definer set search_path = public, pg_temp as $$
  with supprimes as (delete from public.ingestion_nonces where recu_le < now() - interval '15 minutes' returning 1)
  select count(*)::integer from supprimes
$$;
revoke all on function public.purger_ingestion_nonces() from public, anon, authenticated, service_role;
