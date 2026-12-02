-- 0044 — Produits et relevés de prix (lot SEO-5a, 02/12/2026, CONTRAT-V1 §3,
-- trente-septième amendement).
--
-- Un produit est distinct du deal : identité enseigne + lien canonique, sinon
-- SKU. Le prix de TOUT produit lu pendant un run est relevé, une fois par jour
-- marocain (dernier relevé du jour retenu), sans requête supplémentaire.
-- Rétention : relevés quotidiens 13 mois, puis résumé mensuel ; produit non revu
-- depuis 18 mois supprimé avec ses relevés et résumés.
--
-- Aucun accès public aux relevés bruts : RLS activée sans policy, droits retirés
-- à anon, authenticated et service_role. Seul le pipeline (propriétaire) écrit.

set local lock_timeout = '5s';

-- Produits ------------------------------------------------------------------

create table public.produits (
  id bigint generated always as identity primary key,
  enseigne_id bigint not null references public.enseignes (id),
  lien_canonique text,
  sku text,
  ean text,
  marque text,
  titre text not null,
  categorie_origine text,
  -- Catégorie Fidwastafid (règles CLS-1) ou « exclu » (contenu exclu, jamais lié à un deal).
  categorie text,
  premier_vu timestamptz not null default now(),
  dernier_vu timestamptz not null default now(),
  constraint produits_identite check (lien_canonique is not null or sku is not null),
  -- EAN-8, UPC-A (12) ou EAN-13 ; la somme de contrôle est vérifiée par le pipeline.
  constraint produits_ean_format check (ean is null or ean ~ '^([0-9]{8}|[0-9]{12,13})$'),
  constraint produits_enseigne_lien_key unique (enseigne_id, lien_canonique)
);

-- Sans lien, l'identité est le SKU propre à l'enseigne.
create unique index produits_enseigne_sku_sans_lien on public.produits (enseigne_id, sku) where lien_canonique is null;
create index produits_ean_idx on public.produits (ean) where ean is not null;
create index produits_sku_idx on public.produits (sku) where sku is not null;
create index produits_categorie_idx on public.produits (categorie);
create index produits_dernier_vu_idx on public.produits (dernier_vu);

alter table public.produits enable row level security;

-- Relevés quotidiens ----------------------------------------------------------

create table public.releves_prix (
  produit_id bigint not null references public.produits (id) on delete cascade,
  jour date not null default public.jour_maroc(),
  prix numeric(12, 2) not null check (prix > 0),
  prix_barre numeric(12, 2) check (prix_barre is null or prix_barre >= prix),
  disponible boolean not null default true,
  source_releve text not null check (source_releve in ('scraping', 'verification', 'reprise')),
  -- Variation d'un facteur supérieur à 5 avec le relevé précédent : gardé, exclu des calculs.
  suspect boolean not null default false,
  releve_le timestamptz not null default now(),
  -- Unicité (produit_id, jour) ; son index sert aussi de (produit_id, jour).
  constraint releves_prix_pkey primary key (produit_id, jour)
);

alter table public.releves_prix enable row level security;

-- Résumés mensuels (relevés de plus de 13 mois) --------------------------------

create table public.releves_prix_mensuels (
  produit_id bigint not null references public.produits (id) on delete cascade,
  mois date not null check (mois = date_trunc('month', mois)::date),
  prix_min numeric(12, 2) not null,
  prix_max numeric(12, 2) not null,
  prix_moyen numeric(12, 2) not null,
  nb_releves integer not null check (nb_releves > 0),
  constraint releves_prix_mensuels_pkey primary key (produit_id, mois)
);

alter table public.releves_prix_mensuels enable row level security;

-- Qualité par run et par source ---------------------------------------------------

create table public.runs_qualite (
  id bigint generated always as identity primary key,
  -- Même valeur que pipeline_runs.run_id (identifiant du run GitHub Actions).
  run_id bigint not null,
  source text not null,
  produits_lus integer not null,
  releves_ecrits integer not null,
  rejetes integer not null,
  suspects integer not null,
  -- Comptés à part, hors du taux de rejet : prix barré inférieur au prix (relevé écrit sans prix
  -- barré) et produit sans identité (ni lien canonique ni SKU : aucun relevé).
  prix_barre_incoherent integer not null default 0,
  sans_identite integer not null default 0,
  mediane_prix numeric(12, 2),
  cree_le timestamptz not null default now()
);

create index runs_qualite_source_cree_le_idx on public.runs_qualite (source, cree_le);

alter table public.runs_qualite enable row level security;

-- Deal → produit ------------------------------------------------------------------

alter table public.deals add column produit_id bigint references public.produits (id) on delete set null;
create index deals_produit_id_idx on public.deals (produit_id) where produit_id is not null;

-- Aucun accès hors propriétaire ------------------------------------------------

revoke all on public.produits, public.releves_prix, public.releves_prix_mensuels, public.runs_qualite
  from public, anon, authenticated, service_role;

-- Fraîcheur, vue interne : dernier relevé et produits vus sur 24 h et 7 jours, par source
-- (domaine du lien canonique, sinon enseigne).
create view public.fraicheur_releves with (security_invoker = true) as
select
  coalesce(substring(p.lien_canonique from '^https?://([^/?#]+)'), e.slug) as source,
  max(r.releve_le) as dernier_releve,
  count(distinct p.id) filter (where p.dernier_vu >= now() - interval '24 hours') as produits_vus_24h,
  count(distinct p.id) filter (where p.dernier_vu >= now() - interval '7 days') as produits_vus_7j
from public.produits p
join public.enseignes e on e.id = p.enseigne_id
left join public.releves_prix r on r.produit_id = p.id
group by 1;

revoke all on public.fraicheur_releves from public, anon, authenticated, service_role;

-- Rétention -------------------------------------------------------------------------

-- Mois entiers seulement : un relevé est résumé quand tout son mois a plus de 13 mois.
create function public.retention_releves()
returns table (resumes_ecrits bigint, releves_supprimes bigint, produits_supprimes bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  limite date := (date_trunc('month', public.jour_maroc()) - interval '13 months')::date;
  n_resumes bigint;
  n_releves bigint;
  n_produits bigint;
begin
  insert into public.releves_prix_mensuels as m (produit_id, mois, prix_min, prix_max, prix_moyen, nb_releves)
  select r.produit_id, date_trunc('month', r.jour)::date, min(r.prix), max(r.prix), round(avg(r.prix), 2), count(*)
    from public.releves_prix r
   where r.jour < limite and not r.suspect
   group by 1, 2
  on conflict (produit_id, mois) do update
    set prix_min = least(m.prix_min, excluded.prix_min),
        prix_max = greatest(m.prix_max, excluded.prix_max),
        prix_moyen = round((m.prix_moyen * m.nb_releves + excluded.prix_moyen * excluded.nb_releves)
                           / (m.nb_releves + excluded.nb_releves), 2),
        nb_releves = m.nb_releves + excluded.nb_releves;
  get diagnostics n_resumes = row_count;

  delete from public.releves_prix where jour < limite;
  get diagnostics n_releves = row_count;

  delete from public.produits where dernier_vu < now() - interval '18 months';
  get diagnostics n_produits = row_count;

  return query select n_resumes, n_releves, n_produits;
end;
$$;

revoke execute on function public.retention_releves() from public, anon, authenticated, service_role;

select cron.schedule('fws-retention-releves', '17 2 1 * *', $$select public.retention_releves()$$);
