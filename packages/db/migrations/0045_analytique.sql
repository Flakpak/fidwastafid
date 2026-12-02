-- 0045 — Couche analytique (lot DATA-1, 02/12/2026, trente-huitième amendement).
--
-- Schéma `analytique`, réservé à la consultation interne : jamais exposé par
-- l'API (PostgREST n'expose que public et graphql_public), aucun droit pour
-- anon, authenticated ni service_role. Lecture par le rôle propriétaire (app,
-- export admin) et par le rôle NOLOGIN `lecture_analytique` (futur outil de BI).
-- Définitions des indicateurs : docs/DONNEES.md (source unique).

create extension if not exists pg_trgm with schema extensions;

create schema analytique authorization postgres;
revoke all on schema analytique from public, anon, authenticated, service_role;

-- Sans accents, IMMUTABLE (exigé par une colonne générée et un index) :
-- dictionnaire nommé explicitement, search_path vide.
create function analytique.sans_accents(texte text) returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$ select public.unaccent('public.unaccent'::regdictionary, texte) $$;

-- Calendrier des événements --------------------------------------------------------
-- Recopié de apps/web/content/hubs.ts (éditions et jours J connus), aucune date
-- inventée ; un test unitaire vérifie la concordance. Une ligne d'un seul jour
-- (debut = fin) est un jour J seul, sans fenêtre d'édition connue.
create table analytique.calendrier_evenements (
  evenement text not null,
  slug text not null,
  debut date not null,
  fin date not null,
  lunaire boolean not null,
  annee integer not null,
  primary key (evenement, debut),
  check (fin >= debut)
);
-- RLS activée comme pour toute table (convention 0008) : le propriétaire la contourne,
-- `lecture_analytique` lit par la politique créée avec le rôle, plus bas.
alter table analytique.calendrier_evenements enable row level security;

insert into analytique.calendrier_evenements (evenement, slug, debut, fin, lunaire, annee) values
  ('Black Friday', 'black-friday', '2026-11-01', '2026-11-30', false, 2026),
  ('Black Friday', 'black-friday', '2027-11-26', '2027-11-26', false, 2027),
  ('Ramadan', 'ramadan', '2027-02-08', '2027-02-08', true, 2027),
  ('Aïd el-Fitr', 'aid', '2027-03-09', '2027-03-09', true, 2027),
  ('Aïd al-Adha', 'aid', '2027-05-16', '2027-05-16', true, 2027);

-- Index de consultation --------------------------------------------------------------
-- Relevés d'un jour (indicateurs quotidiens) sans parcourir toute la table.
create index releves_prix_jour_idx on public.releves_prix (jour);

-- Recherche : plein texte français sans accents (titre A, marque B) et trigrammes
-- (GiST : tri par distance de mots, pour les fautes de frappe).
alter table public.produits add column recherche tsvector generated always as (
  setweight(to_tsvector('french'::regconfig, analytique.sans_accents(coalesce(titre, ''))), 'A') ||
  setweight(to_tsvector('french'::regconfig, analytique.sans_accents(coalesce(marque, ''))), 'B')
) stored;
create index produits_recherche_idx on public.produits using gin (recherche);
create index produits_titre_trgm_idx on public.produits
  using gist (analytique.sans_accents(lower(titre)) extensions.gist_trgm_ops);

-- Statistiques de prix par produit -------------------------------------------------------
-- Min et max sur 30, 90 et 365 jours, nombre de relevés (non suspects), au jour du
-- calcul. Vue matérialisée : les relevés n'arrivent qu'une fois par jour (run de
-- 05:07 UTC) ; recalculée chaque jour à 06:30 UTC (job fws-indicateurs), une seule
-- lecture des relevés au lieu d'une par produit et par consultation.
create materialized view analytique.stats_prix_produits as
select
  r.produit_id,
  min(r.prix) filter (where r.jour > j.jour - 30) as prix_min_30j,
  max(r.prix) filter (where r.jour > j.jour - 30) as prix_max_30j,
  min(r.prix) filter (where r.jour > j.jour - 90) as prix_min_90j,
  max(r.prix) filter (where r.jour > j.jour - 90) as prix_max_90j,
  min(r.prix) as prix_min_365j,
  max(r.prix) as prix_max_365j,
  count(*)::integer as nb_releves,
  j.jour as calcule_pour
from public.releves_prix r
cross join (select public.jour_maroc() as jour) j
where not r.suspect and r.jour > j.jour - 365
group by r.produit_id, j.jour;

create unique index stats_prix_produits_pkey on analytique.stats_prix_produits (produit_id);

create function analytique.rafraichir_stats_prix() returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  refresh materialized view analytique.stats_prix_produits;
end
$$;

-- Vues --------------------------------------------------------------------------------
-- Vues au droit du propriétaire (pas security_invoker) : `lecture_analytique`
-- les lit sans aucun droit sur public. Produits « exclu » toujours absents.

create view analytique.v_produits as
select
  p.id as produit_id,
  e.slug as enseigne,
  e.nom as enseigne_nom,
  p.titre,
  p.categorie,
  p.categorie_origine,
  p.marque,
  p.ean,
  p.sku,
  p.lien_canonique,
  d.prix,
  d.prix_barre,
  case when d.prix_barre > d.prix then round(100 * (d.prix_barre - d.prix) / d.prix_barre, 1) end as remise_pct,
  d.disponible,
  d.jour as dernier_releve,
  s.prix_min_30j,
  s.prix_max_30j,
  s.prix_min_90j,
  s.prix_max_90j,
  s.prix_min_365j,
  s.prix_max_365j,
  s.nb_releves,
  p.premier_vu,
  p.dernier_vu,
  dl.public_id as deal_public_id,
  dl.statut as deal_statut
from public.produits p
join public.enseignes e on e.id = p.enseigne_id
left join lateral (
  select r.prix, r.prix_barre, r.disponible, r.jour
    from public.releves_prix r
   where r.produit_id = p.id and not r.suspect
   order by r.jour desc
   limit 1
) d on true
left join analytique.stats_prix_produits s on s.produit_id = p.id
left join lateral (
  select x.public_id, x.statut
    from public.deals x
   where x.produit_id = p.id and x.supprime_le is null
   order by (x.statut = 'publie') desc, x.created_at desc
   limit 1
) dl on true
where p.categorie is distinct from 'exclu';

-- Au jour, puis résumés mensuels au-delà de 13 mois (la rétention les remplace).
create view analytique.v_evolution_prix as
select r.produit_id, r.jour, r.prix, r.prix_barre, r.disponible,
       'jour'::text as granularite, null::numeric as prix_min, null::numeric as prix_max
  from public.releves_prix r
  join public.produits p on p.id = r.produit_id
 where not r.suspect and p.categorie is distinct from 'exclu'
union all
select m.produit_id, m.mois, m.prix_moyen, null, null,
       'mois', m.prix_min, m.prix_max
  from public.releves_prix_mensuels m
  join public.produits p on p.id = m.produit_id
 where p.categorie is distinct from 'exclu';

-- Produit actif : dernier relevé de J ou J−1. Baisse sur 1 jour : contre le relevé
-- de la veille ; sur 7 jours : contre le relevé le plus récent entre J−14 et J−7.
create view analytique.v_baisses_prix as
select
  v.produit_id, v.enseigne, v.titre, v.categorie, v.marque, v.prix, v.dernier_releve,
  h1.prix as prix_veille,
  round(100 * (h1.prix - v.prix) / h1.prix, 1) as baisse_1j_pct,
  h7.prix as prix_7j,
  h7.jour as jour_7j,
  round(100 * (h7.prix - v.prix) / h7.prix, 1) as baisse_7j_pct
from analytique.v_produits v
left join lateral (
  select r.prix from public.releves_prix r
   where r.produit_id = v.produit_id and not r.suspect and r.jour = v.dernier_releve - 1
) h1 on true
left join lateral (
  select r.prix, r.jour from public.releves_prix r
   where r.produit_id = v.produit_id and not r.suspect
     and r.jour <= v.dernier_releve - 7 and r.jour >= v.dernier_releve - 14
   order by r.jour desc
   limit 1
) h7 on true
where v.dernier_releve >= public.jour_maroc() - 1
  and ((h1.prix - v.prix) >= 0.10 * h1.prix or (h7.prix - v.prix) >= 0.10 * h7.prix);

-- Fausse promo : produit actif en promotion (prix barré > prix) dont le prix barré
-- dépasse le prix maximal relevé sur les 30 jours précédents (au moins 5 relevés).
create view analytique.v_fausses_promos as
select
  v.produit_id, v.enseigne, v.titre, v.categorie, v.marque, v.prix, v.prix_barre, v.remise_pct,
  v.dernier_releve,
  h.prix_max as prix_max_30j_avant,
  h.nb as nb_releves_30j_avant,
  v.prix_barre - h.prix_max as ecart,
  round(100 * (v.prix_barre - h.prix_max) / h.prix_max, 1) as ecart_pct
from analytique.v_produits v
cross join lateral (
  select max(r.prix) as prix_max, count(*)::integer as nb
    from public.releves_prix r
   where r.produit_id = v.produit_id and not r.suspect
     and r.jour >= v.dernier_releve - 30 and r.jour < v.dernier_releve
) h
where v.dernier_releve >= public.jour_maroc() - 1
  and v.prix_barre > v.prix
  and h.nb >= 5
  and v.prix_barre > h.prix_max;

-- Source : domaine du lien canonique, sinon enseigne (comme public.fraicheur_releves),
-- calculée sur produits.dernier_vu (mis à jour à chaque relevé) sans lire les relevés.
create view analytique.v_fraicheur_sources as
select
  coalesce(substring(p.lien_canonique from '^https?://([^/?#]+)'), e.slug) as source,
  max(p.dernier_vu) as dernier_vu,
  round(extract(epoch from now() - max(p.dernier_vu)) / 3600, 1) as heures_depuis,
  count(*) filter (where p.dernier_vu >= now() - interval '24 hours')::integer as produits_vus_24h,
  count(*) filter (where p.dernier_vu >= now() - interval '7 days')::integer as produits_vus_7j,
  count(*)::integer as produits
from public.produits p
join public.enseignes e on e.id = p.enseigne_id
group by 1;

-- Dernier run par source et cumul sur 7 jours. Taux sur les produits identifiés
-- (lus − sans identité) ; prix barrés incohérents et sans identité hors du taux.
create view analytique.v_qualite_sources as
select
  q.source,
  q.cree_le as dernier_run,
  q.run_id,
  q.produits_lus,
  q.releves_ecrits,
  q.rejetes,
  q.suspects,
  q.prix_barre_incoherent,
  q.sans_identite,
  q.mediane_prix,
  round(100.0 * q.rejetes / nullif(q.produits_lus - q.sans_identite, 0), 2) as taux_rejet_pct,
  round(100.0 * q.suspects / nullif(q.produits_lus - q.sans_identite, 0), 2) as taux_suspect_pct,
  s.runs_7j,
  s.lus_7j,
  s.rejetes_7j,
  s.suspects_7j
from (
  select distinct on (x.source) x.*
    from public.runs_qualite x
   order by x.source, x.cree_le desc, x.id desc
) q
cross join lateral (
  select count(*)::integer as runs_7j,
         coalesce(sum(y.produits_lus), 0)::integer as lus_7j,
         coalesce(sum(y.rejetes), 0)::integer as rejetes_7j,
         coalesce(sum(y.suspects), 0)::integer as suspects_7j
    from public.runs_qualite y
   where y.source = q.source and y.cree_le >= now() - interval '7 days'
) s;

-- Indicateurs quotidiens, conservés sans limite ----------------------------------------
-- Une ligne par jour et (enseigne, catégorie), plus les totaux « toutes ».
create table analytique.indicateurs_quotidiens (
  jour date not null,
  enseigne text not null,
  categorie text not null,
  produits_suivis integer not null,
  produits_en_promo integer not null,
  remise_mediane numeric(5, 1),
  prix_median numeric(12, 2),
  nouveaux integer not null,
  expires integer not null,
  calcule_le timestamptz not null default now(),
  primary key (jour, enseigne, categorie)
);
alter table analytique.indicateurs_quotidiens enable row level security;

-- Idempotente : remplace les lignes du jour. Définitions : docs/DONNEES.md.
create function analytique.calculer_indicateurs(p_jour date) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if p_jour is null then
    raise exception 'calculer_indicateurs : jour obligatoire';
  end if;
  delete from analytique.indicateurs_quotidiens where jour = p_jour;
  insert into analytique.indicateurs_quotidiens
    (jour, enseigne, categorie, produits_suivis, produits_en_promo, remise_mediane, prix_median, nouveaux, expires)
  select
    p_jour,
    case when grouping(x.enseigne) = 1 then 'toutes' else x.enseigne end,
    case when grouping(x.categorie) = 1 then 'toutes' else x.categorie end,
    count(*) filter (where x.k = 'suivi')::integer,
    count(*) filter (where x.k = 'suivi' and x.remise is not null)::integer,
    round((percentile_cont(0.5) within group (order by x.remise) filter (where x.k = 'suivi'))::numeric, 1),
    round((percentile_cont(0.5) within group (order by x.prix) filter (where x.k = 'suivi'))::numeric, 2),
    count(*) filter (where x.k = 'nouveau')::integer,
    count(*) filter (where x.k = 'expire')::integer
  from (
    select 'suivi'::text as k, e.slug as enseigne, coalesce(p.categorie, 'Non classé') as categorie,
           r.prix::float8 as prix,
           case when r.prix_barre > r.prix then (100 * (r.prix_barre - r.prix) / r.prix_barre)::float8 end as remise
      from public.releves_prix r
      join public.produits p on p.id = r.produit_id
      join public.enseignes e on e.id = p.enseigne_id
     where r.jour = p_jour and not r.suspect and p.categorie is distinct from 'exclu'
    union all
    select 'nouveau', e.slug, coalesce(p.categorie, 'Non classé'), null, null
      from public.produits p
      join public.enseignes e on e.id = p.enseigne_id
     where (p.premier_vu at time zone 'UTC')::date = p_jour and p.categorie is distinct from 'exclu'
    union all
    select 'expire', e.slug, coalesce(p.categorie, 'Non classé'), null, null
      from public.releves_prix r
      join public.produits p on p.id = r.produit_id
      join public.enseignes e on e.id = p.enseigne_id
     where r.jour = p_jour - 1 and p.categorie is distinct from 'exclu'
       and not exists (select 1 from public.releves_prix r2 where r2.produit_id = r.produit_id and r2.jour = p_jour)
  ) x
  group by grouping sets ((x.enseigne, x.categorie), (x.enseigne), (x.categorie), ());
  get diagnostics n = row_count;
  return n;
end
$$;

-- Calcul rétroactif, du premier relevé disponible (ou de p_debut) à aujourd'hui.
create function analytique.recalculer_indicateurs(p_debut date default null) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jour date;
  v_fin date := public.jour_maroc();
  n integer := 0;
begin
  v_jour := coalesce(p_debut, (select min(r.jour) from public.releves_prix r));
  if v_jour is null then
    return 0;
  end if;
  while v_jour <= v_fin loop
    perform analytique.calculer_indicateurs(v_jour);
    n := n + 1;
    v_jour := v_jour + 1;
  end loop;
  return n;
end
$$;

-- Travaux du job fws-indicateurs.
create function analytique.travaux_quotidiens() returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform analytique.rafraichir_stats_prix();
  return analytique.calculer_indicateurs(public.jour_maroc() - 1) + analytique.calculer_indicateurs(public.jour_maroc());
end
$$;

-- Recherche ---------------------------------------------------------------------------
-- Plein texte (français, sans accents) ; repli trigramme (fautes de frappe) si moins
-- de 5 résultats (similarité de mots ≥ 0,5 : « machne a lavr » trouve « machine à laver »).
-- Texte vide : tous les produits, filtrés. Tri : pertinence, puis remise. Candidats
-- matérialisés : calculés une fois, puis chaque produit retenu lu par son index.
create function analytique.rechercher_produits(
  p_texte text,
  p_filtres jsonb default '{}'::jsonb,
  p_limite integer default 50,
  p_decalage integer default 0
) returns table (
  pertinence real,
  produit_id bigint,
  enseigne text,
  enseigne_nom text,
  titre text,
  categorie text,
  categorie_origine text,
  marque text,
  ean text,
  sku text,
  lien_canonique text,
  prix numeric,
  prix_barre numeric,
  remise_pct numeric,
  disponible boolean,
  dernier_releve date,
  prix_min_30j numeric,
  prix_max_30j numeric,
  prix_min_90j numeric,
  prix_max_90j numeric,
  prix_min_365j numeric,
  prix_max_365j numeric,
  nb_releves integer,
  premier_vu timestamptz,
  dernier_vu timestamptz,
  deal_public_id text,
  deal_statut text
)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select analytique.sans_accents(lower(trim(coalesce(p_texte, '')))) as t,
           websearch_to_tsquery('french'::regconfig, analytique.sans_accents(coalesce(p_texte, ''))) as tsq,
           coalesce(p_filtres, '{}'::jsonb) as f
  ),
  plein as (
    select p.id, ts_rank(p.recherche, q.tsq) as score
      from public.produits p, q
     where q.t <> '' and p.recherche @@ q.tsq
  ),
  -- 500 titres les plus proches par l'index GiST (distance de mots), puis seuil 0,5.
  approx as (
    select x.id, (0.5 * x.ws)::real as score
      from (
        select p.id, extensions.word_similarity(q.t, analytique.sans_accents(lower(p.titre))) as ws
          from public.produits p, q
         where q.t <> '' and (select count(*) from plein) < 5
         order by analytique.sans_accents(lower(p.titre)) operator(extensions.<->>) q.t
         limit 500
      ) x
     where x.ws >= 0.5 and not exists (select 1 from plein where plein.id = x.id)
  ),
  -- Fausses promos calculées une seule fois, et seulement si le filtre est demandé.
  fausses as materialized (
    select fp.produit_id
      from analytique.v_fausses_promos fp, q
     where coalesce((q.f ->> 'fausses_promos_seulement')::boolean, false)
  ),
  candidats as materialized (
    select id, score from plein
    union all
    select id, score from approx
    union all
    select p.id, 0::real from public.produits p, q where q.t = ''
  )
  select c.score, v.*
    from candidats c
    -- offset 0 : sous-requête non aplatie, chaque candidat lu par la clé du produit.
    cross join lateral (select * from analytique.v_produits w where w.produit_id = c.id offset 0) v
    cross join q
   where (q.f ->> 'enseigne' is null or v.enseigne = q.f ->> 'enseigne')
     and (q.f ->> 'categorie' is null or v.categorie = q.f ->> 'categorie')
     and (q.f ->> 'marque' is null or lower(v.marque) = lower(q.f ->> 'marque'))
     and (q.f ->> 'ean' is null or v.ean = q.f ->> 'ean')
     and (q.f ->> 'prix_min' is null or v.prix >= (q.f ->> 'prix_min')::numeric)
     and (q.f ->> 'prix_max' is null or v.prix <= (q.f ->> 'prix_max')::numeric)
     and (q.f ->> 'remise_min' is null or v.remise_pct >= (q.f ->> 'remise_min')::numeric)
     and (q.f ->> 'disponible' is null or v.disponible = (q.f ->> 'disponible')::boolean)
     and (q.f ->> 'periode' is null or v.dernier_releve > public.jour_maroc() - (q.f ->> 'periode')::integer)
     and (q.f ->> 'statut_deal' is null or v.deal_statut = q.f ->> 'statut_deal')
     and (not coalesce((q.f ->> 'fausses_promos_seulement')::boolean, false)
          or v.produit_id in (select fausses.produit_id from fausses))
   order by c.score desc, v.remise_pct desc nulls last, v.produit_id
   limit greatest(coalesce(p_limite, 50), 0)
  offset greatest(coalesce(p_decalage, 0), 0)
$$;

-- Résumé hebdomadaire ------------------------------------------------------------------
-- Découpe des lignes en messages Discord d'au plus p_max caractères.
create function analytique.decouper_messages(p_lignes text[], p_max integer default 1900) returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_ligne text;
  v_courant text := '';
  v_messages text[] := '{}';
begin
  foreach v_ligne in array coalesce(p_lignes, '{}') loop
    v_ligne := left(v_ligne, p_max);
    if v_courant <> '' and length(v_courant) + 1 + length(v_ligne) > p_max then
      v_messages := v_messages || v_courant;
      v_courant := '';
    end if;
    v_courant := case when v_courant = '' then v_ligne else v_courant || chr(10) || v_ligne end;
  end loop;
  if v_courant <> '' then
    v_messages := v_messages || v_courant;
  end if;
  return v_messages;
end
$$;

-- Nombre à la française : virgule décimale, espace des milliers (1 299,00).
create function analytique.nombre_fr(p_valeur numeric, p_decimales integer) returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(trim(to_char(round(p_valeur, p_decimales),
    'FM999,999,999,990' || case when p_decimales > 0 then '.' || repeat('0', p_decimales) else '' end)), ',', ' '), '.', ',')
$$;

-- Messages du résumé de la semaine écoulée (J−7 à J−1), sans envoi.
create function analytique.resume_hebdomadaire(p_jour date default null) returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_jour date := coalesce(p_jour, public.jour_maroc());
  v_debut date := v_jour - 7;
  v_lignes text[] := '{}';
  v_suivis integer;
  v_nouveaux integer;
  v_expires integer;
  v_fausses integer;
  r record;
begin
  select count(distinct x.produit_id) into v_suivis
    from public.releves_prix x
    join public.produits p on p.id = x.produit_id
   where x.jour >= v_debut and x.jour < v_jour and not x.suspect and p.categorie is distinct from 'exclu';
  select count(*) into v_nouveaux
    from public.produits p
   where (p.premier_vu at time zone 'UTC')::date >= v_debut and (p.premier_vu at time zone 'UTC')::date < v_jour
     and p.categorie is distinct from 'exclu';
  select coalesce(sum(i.expires), 0) into v_expires
    from analytique.indicateurs_quotidiens i
   where i.jour >= v_debut and i.jour < v_jour and i.enseigne = 'toutes' and i.categorie = 'toutes';

  v_lignes := v_lignes
    || ('📊 **Fidwastafid — résumé de la semaine du ' || to_char(v_debut, 'DD/MM/YYYY') || ' au ' || to_char(v_jour - 1, 'DD/MM/YYYY') || '**')
    || ('Produits suivis : ' || v_suivis || ' · nouveaux : ' || v_nouveaux || ' · expirés : ' || v_expires)
    || ''::text
    || '📉 **10 plus fortes baisses de prix**'::text;
  for r in
    select b.titre, b.enseigne, b.prix,
           case when coalesce(b.baisse_7j_pct, 0) >= coalesce(b.baisse_1j_pct, 0) then b.prix_7j else b.prix_veille end as avant,
           greatest(coalesce(b.baisse_7j_pct, 0), coalesce(b.baisse_1j_pct, 0)) as baisse
      from analytique.v_baisses_prix b
     order by 5 desc, b.produit_id
     limit 10
  loop
    v_lignes := v_lignes || ('• ' || left(r.titre, 80) || ' (' || r.enseigne || ') : '
      || analytique.nombre_fr(r.avant, 2) || ' → ' || analytique.nombre_fr(r.prix, 2) || ' MAD (−' || analytique.nombre_fr(r.baisse, 1) || ' %)');
  end loop;
  if not found then
    v_lignes := v_lignes || 'Aucune baisse d''au moins 10 %.'::text;
  end if;

  select count(*) into v_fausses from analytique.v_fausses_promos;
  v_lignes := v_lignes || ''::text || ('🚩 **Fausses promos détectées : ' || v_fausses || '**');
  for r in
    select f.titre, f.enseigne, f.prix_barre, f.prix_max_30j_avant, f.ecart_pct
      from analytique.v_fausses_promos f
     order by f.ecart_pct desc, f.produit_id
     limit 5
  loop
    v_lignes := v_lignes || ('• ' || left(r.titre, 80) || ' (' || r.enseigne || ') : barré ' || analytique.nombre_fr(r.prix_barre, 2)
      || ' MAD, maximum relevé sur 30 jours ' || analytique.nombre_fr(r.prix_max_30j_avant, 2) || ' MAD (+' || analytique.nombre_fr(r.ecart_pct, 1) || ' %)');
  end loop;

  v_lignes := v_lignes || ''::text || '🩺 **Santé des sources**'::text;
  for r in
    select f.source, f.heures_depuis, f.produits_vus_24h, q.lus_7j, q.rejetes_7j, q.suspects_7j
      from analytique.v_fraicheur_sources f
      left join analytique.v_qualite_sources q on q.source = f.source
     order by f.source
  loop
    v_lignes := v_lignes || ('• ' || r.source || ' : dernier relevé il y a ' || coalesce(analytique.nombre_fr(r.heures_depuis, 1), '?') || ' h, '
      || r.produits_vus_24h || ' produit(s) vu(s) en 24 h'
      || coalesce(', 7 j : ' || r.lus_7j || ' lus, ' || r.rejetes_7j || ' rejetés, ' || r.suspects_7j || ' suspects', ''));
  end loop;

  return analytique.decouper_messages(v_lignes, 1900);
end
$$;

-- Envoi sur le Discord privé (webhook d'alerte existant, Vault). Tous les messages
-- sont tentés ; un seul envoi en échec lève : le job pg_cron échoue, visible dans
-- cron.job_run_details. Le webhook n'apparaît jamais dans une erreur.
create function analytique.envoyer_resume_hebdomadaire() returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  webhook text;
  v_messages text[];
  v_message text;
  v_status integer;
  v_echecs text[] := '{}';
begin
  select s.decrypted_secret into webhook
    from vault.decrypted_secrets s
   where s.name = 'discord_alerte_webhook';
  if webhook is null or webhook = '' then
    raise exception 'envoyer_resume_hebdomadaire : secret discord_alerte_webhook absent de Vault';
  end if;
  if left(webhook, 8) <> 'https://' then
    raise exception 'envoyer_resume_hebdomadaire : URL refusée, https:// obligatoire';
  end if;
  v_messages := analytique.resume_hebdomadaire(public.jour_maroc());
  foreach v_message in array v_messages loop
    begin
      v_status := http_prive.poster(webhook, null, jsonb_build_object('content', left(v_message, 2000))::text);
      if v_status is distinct from 204 then
        v_echecs := v_echecs || ('code HTTP ' || coalesce(v_status::text, 'absent'));
      end if;
    exception when others then
      v_echecs := v_echecs || replace(sqlerrm, webhook, '***');
    end;
  end loop;
  if cardinality(v_echecs) > 0 then
    raise exception 'envoyer_resume_hebdomadaire : % envoi(s) Discord en échec sur % (%)',
      cardinality(v_echecs), cardinality(v_messages), array_to_string(v_echecs, ' ; ');
  end if;
  return cardinality(v_messages);
end
$$;

-- Droits ---------------------------------------------------------------------------------
revoke all on all tables in schema analytique from public, anon, authenticated, service_role;
revoke all on all functions in schema analytique from public, anon, authenticated, service_role;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'lecture_analytique') then
    create role lecture_analytique nologin;
  end if;
end
$$;
comment on role lecture_analytique is
  'Lecture du schéma analytique seul (futur outil de BI). NOLOGIN tant qu''aucun outil n''est branché.';
grant usage on schema analytique to lecture_analytique;
grant select on all tables in schema analytique to lecture_analytique;
create policy lecture_analytique_lit on analytique.calendrier_evenements
  for select to lecture_analytique using (true);
create policy lecture_analytique_lit on analytique.indicateurs_quotidiens
  for select to lecture_analytique using (true);
alter default privileges for role postgres in schema analytique grant select on tables to lecture_analytique;
alter default privileges for role postgres in schema analytique revoke execute on functions from public;

-- Jobs pg_cron -----------------------------------------------------------------------------
-- 06:30 UTC, après le pipeline (05:07) : statistiques de prix, puis indicateurs de la
-- veille (rattrapage d'un run tardif) et du jour.
select cron.schedule('fws-indicateurs', '30 6 * * *', $$select analytique.travaux_quotidiens()$$);
-- Lundi 07:17 UTC, résumé de la semaine écoulée sur le Discord privé.
select cron.schedule('fws-resume-hebdo', '17 7 * * 1', $$select analytique.envoyer_resume_hebdomadaire()$$);
