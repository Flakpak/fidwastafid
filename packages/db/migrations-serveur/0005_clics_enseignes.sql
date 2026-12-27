-- 0005 (serveur) — Clics vers les enseignes et affichages des offres (lot CLICS-1, amendement 70).
--
--  - clics      : une ligne par clic, avec la copie de l'offre au moment du clic. Aucune clé étrangère : un clic survit à son offre.
--                 Ni adresse IP, ni compte, ni identifiant de visiteur : aucune colonne ne peut en recevoir.
--  - clics_jour : totaux par jour, offre et type de page. Affichages ajoutés au fil de l'eau ; clics ajoutés seulement quand le
--                 détail du jour est supprimé (retention_clics) : un jour est dans le détail OU dans les totaux, jamais dans les deux.
-- Le site (fws_web) ajoute, il ne lit ni ne modifie ces tables : lecture par les vues du schéma analytique (export de l'admin).
-- Droits : ops/vps/etc/base-droits.sql. RLS activée, sans policy. Définitions : docs/DONNEES.md §9. Port 5432, jamais 6543.

set local lock_timeout = '5s';

create table public.clics (
  id bigint generated always as identity primary key,
  -- quand : heure du Maroc (GMT permanent, migration 0035), arrondie à l'heure
  jour date not null default public.jour_maroc(),
  heure smallint not null default extract(hour from (now() at time zone 'UTC'))::smallint check (heure between 0 and 23),
  jour_semaine smallint not null generated always as (extract(isodow from jour)::smallint) stored,
  -- où, sur le site
  page text not null check (page in ('accueil', 'categorie', 'enseigne', 'bons_plans', 'prix', 'arabe', 'fiche', 'autre')),
  bouton text not null check (bouton in ('carte', 'fiche_principal', 'fiche_details', 'prix', 'arabe')),
  rang integer check (rang between 1 and 100000),
  langue text not null check (langue in ('fr', 'ar')),
  appareil text not null check (appareil in ('mobile', 'tablette', 'ordinateur')),
  pays text check (pays ~ '^[A-Z]{2}$'),
  filtre_categorie text check (length(filtre_categorie) <= 60),
  filtre_ville text check (length(filtre_ville) <= 60),
  filtre_type text check (length(filtre_type) <= 20),
  -- filtre propre à la page : taille d'une page prix, onglet d'une page bons plans
  filtre_page text check (length(filtre_page) <= 40),
  tri text check (length(tri) <= 20),
  recherche text check (length(recherche) <= 80),
  -- d'où vient la visite (vide = directe)
  provenance text check (length(provenance) <= 100),
  utm_source text check (length(utm_source) <= 60),
  utm_medium text check (length(utm_medium) <= 60),
  utm_campaign text check (length(utm_campaign) <= 60),
  -- copie de l'offre au moment du clic, lue dans la base
  deal_id bigint not null,
  offre text not null,
  produit_id bigint,
  titre text not null,
  marque text,
  ean text,
  sku text,
  categorie text not null,
  categorie_origine text,
  enseigne text,
  enseigne_nom text,
  source text,
  origine text not null check (origine in ('collecte', 'membre')),
  prix numeric(12, 2) not null,
  prix_barre numeric(12, 2),
  remise_pct numeric(5, 1),
  prix_plus_bas boolean,
  age_jours integer not null,
  date_fin date,
  score integer not null,
  evenement text
);
create index clics_jour_idx on public.clics (jour);
create index clics_enseigne_idx on public.clics (enseigne, jour);
create index clics_produit_idx on public.clics (produit_id, jour);
create index clics_categorie_idx on public.clics (categorie, jour);

create table public.clics_jour (
  jour date not null default public.jour_maroc(),
  offre text not null,
  page text not null check (page in ('accueil', 'categorie', 'enseigne', 'bons_plans', 'prix', 'arabe', 'fiche', 'autre')),
  affichages integer not null default 0 check (affichages >= 0),
  clics integer not null default 0 check (clics >= 0),
  produit_id bigint,
  titre text not null,
  categorie text not null,
  enseigne text,
  enseigne_nom text,
  primary key (jour, offre, page)
);
create index clics_jour_enseigne_idx on public.clics_jour (enseigne, jour);
create index clics_jour_produit_idx on public.clics_jour (produit_id, jour);

alter table public.clics enable row level security;
alter table public.clics_jour enable row level security;
revoke all on public.clics, public.clics_jour from public, anon, authenticated, service_role;

-- Affichages d'un envoi groupé : p_pages[i] et p_offres[i] vont ensemble. Offre absente ou non publique : ignorée.
create function public.compter_affichages(p_pages text[], p_offres text[]) returns integer
language plpgsql
security definer
set search_path = ''
set lock_timeout = '1s'  -- le site n'attend pas un total verrouillé : l'envoi est perdu, la connexion rendue
as $$
declare n integer;
begin
  if cardinality(p_pages) <> cardinality(p_offres) or cardinality(p_offres) > 100 then
    raise exception 'compter_affichages : listes de tailles différentes ou trop longues';
  end if;
  insert into public.clics_jour as t (offre, page, affichages, produit_id, titre, categorie, enseigne, enseigne_nom)
  select d.public_id, v.page, count(*), d.produit_id, d.titre, d.categorie, e.slug, coalesce(e.nom, d.nom_vendeur)
    from unnest(p_pages, p_offres) as v(page, offre)
    join public.deals d on d.public_id = v.offre and d.statut in ('publie', 'expire') and d.supprime_le is null
    left join public.enseignes e on e.id = d.enseigne_id
   group by d.id, e.id, v.page
   order by d.public_id, v.page  -- toujours le même ordre : deux envois simultanés ne se bloquent jamais l'un l'autre
  on conflict (jour, offre, page) do update set affichages = t.affichages + excluded.affichages;
  get diagnostics n = row_count;
  return n;
end
$$;

-- Le détail n'atteint jamais 25 mois : passage au début du mois M, suppression de tout ce qui précède le 8 du mois M−24.
-- La semaine de marge couvre un serveur arrêté le premier du mois. Jours entiers seulement.
create function public.retention_clics_au(p_jour date) returns table (totaux bigint, supprimes bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  limite date := (date_trunc('month', p_jour) - interval '24 months')::date + 7;
  n_totaux bigint;
  n_clics bigint;
begin
  -- aucun clic d'avant la limite ne peut plus arriver (jour = aujourd'hui à l'ajout)
  insert into public.clics_jour as t (jour, offre, page, clics, produit_id, titre, categorie, enseigne, enseigne_nom)
  select c.jour, c.offre, c.page, count(*), max(c.produit_id), max(c.titre), max(c.categorie), max(c.enseigne), max(c.enseigne_nom)
    from public.clics c
   where c.jour < limite
   group by c.jour, c.offre, c.page
  on conflict (jour, offre, page) do update set clics = t.clics + excluded.clics;
  get diagnostics n_totaux = row_count;
  delete from public.clics where jour < limite;
  get diagnostics n_clics = row_count;
  return query select n_totaux, n_clics;
end
$$;

-- Seule fonction donnée à la tâche du serveur : la date n'est pas choisie par l'appelant.
create function public.retention_clics() returns table (totaux bigint, supprimes bigint)
language sql
security definer
set search_path = ''
as $$ select * from public.retention_clics_au(public.jour_maroc()) $$;

revoke execute on function public.compter_affichages(text[], text[]), public.retention_clics_au(date), public.retention_clics()
  from public, anon, authenticated, service_role;

-- Lecture (export de l'administrateur) ------------------------------------------------------------
create view analytique.v_clics as
select jour, heure, jour_semaine, page, bouton, rang, langue, appareil, pays,
       filtre_categorie, filtre_ville, filtre_type, filtre_page, tri, recherche,
       provenance, utm_source, utm_medium, utm_campaign,
       deal_id, offre, produit_id, titre, marque, ean, sku, categorie, categorie_origine, enseigne, enseigne_nom, source, origine,
       prix, prix_barre, remise_pct, prix_plus_bas, age_jours, date_fin, score, evenement, id
  from public.clics;

create view analytique.v_clics_jour as
select jour, offre, page, produit_id, titre, categorie, enseigne, enseigne_nom, affichages::bigint as affichages, clics::bigint as clics
  from public.clics_jour
union all
select jour, offre, page, max(produit_id), max(titre), max(categorie), enseigne, max(enseigne_nom), 0::bigint, count(*)
  from public.clics
 group by jour, offre, page, enseigne;

revoke all on analytique.v_clics, analytique.v_clics_jour from public, anon, authenticated, service_role;
grant select on analytique.v_clics, analytique.v_clics_jour to lecture_analytique;
