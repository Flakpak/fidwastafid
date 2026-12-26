-- 0054 — Offres rattachées à un événement (lot EV-MARQUAGE, amendement 63).
--
-- Migration additive : trois tables nouvelles, aucune table existante modifiée.
--  - evenement_editions : état d'une édition (surveillée, ouverte, fermée). `debut` = premier jour où une enseigne
--    a été constatée en soldes, `fin` = jour de la fermeture constatée ; aucune date n'est saisie d'avance.
--  - evenement_constats : ce qui a été constaté chez une enseigne un jour donné (une ligne par jour et par enseigne).
--    `lecture_complete` faux = page injoignable ou plafond de requêtes atteint : le jour ne compte pas pour la fermeture.
--  - deal_evenements : rattachement d'un deal, avec sa preuve (signal, libellé, page source) et ses dates.
--    Purgé avec le deal (on delete cascade).
-- Écrit par l'API d'ingestion (fws_ingestion : lecture, ajout, modification), lu par le site (fws_web : lecture).
-- Droits : ops/vps/etc/base-droits.sql. RLS activée, sans policy : aucun accès par PostgREST. Port 5432, jamais 6543.

set local lock_timeout = '5s';

create table public.evenement_editions (
  evenement text not null check (evenement ~ '^[a-z0-9-]{2,40}$'),
  edition text not null check (edition ~ '^20[0-9]{2}$'),
  etat text not null default 'surveillee' check (etat in ('surveillee', 'ouverte', 'fermee')),
  debut date,
  fin date,
  fin_fenetre date not null,
  ouverte_le timestamptz,
  fermee_le timestamptz,
  motif_fermeture text check (motif_fermeture in ('sans_signal', 'fin_fenetre')),
  maj_le timestamptz not null default now(),
  primary key (evenement, edition),
  check (etat = 'surveillee' or (debut is not null and ouverte_le is not null)),
  check ((etat = 'fermee') = (fin is not null))
);

create table public.evenement_constats (
  evenement text not null,
  edition text not null,
  jour date not null,
  enseigne_id bigint not null references public.enseignes (id) on delete cascade,
  en_soldes boolean not null,
  cas smallint check (cas in (1, 2)),
  offres integer not null check (offres >= 0),
  compares integer not null check (compares >= 0),
  en_baisse integer not null check (en_baisse between 0 and compares),
  lecture_complete boolean not null,
  detail jsonb not null default '[]'::jsonb,
  maj_le timestamptz not null default now(),
  primary key (evenement, edition, jour, enseigne_id),
  foreign key (evenement, edition) references public.evenement_editions (evenement, edition) on delete cascade,
  check (en_soldes = (cas is not null))
);
create index evenement_constats_enseigne_idx on public.evenement_constats (enseigne_id);

create table public.deal_evenements (
  deal_id bigint not null references public.deals (id) on delete cascade,
  evenement text not null,
  edition text not null,
  signal text not null check (signal in ('S1', 'S2')),
  libelle text not null check (length(libelle) between 1 and 300),
  page_source text check (length(page_source) <= 2000),
  premiere_constatation timestamptz not null default now(),
  derniere_constatation timestamptz not null default now(),
  primary key (deal_id, evenement, edition),
  foreign key (evenement, edition) references public.evenement_editions (evenement, edition) on delete cascade,
  check (signal <> 'S1' or page_source is not null),
  check (derniere_constatation >= premiere_constatation)
);
create index deal_evenements_edition_idx on public.deal_evenements (evenement, edition, derniere_constatation);

alter table public.evenement_editions enable row level security;
alter table public.evenement_constats enable row level security;
alter table public.deal_evenements enable row level security;

revoke all on public.evenement_editions, public.evenement_constats, public.deal_evenements from public, anon, authenticated, service_role;
