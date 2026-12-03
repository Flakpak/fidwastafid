-- 0047 — Fiabilité des indicateurs et définition des « expirés » (lot DATA-1b, 03/12/2026,
-- CONTRAT-V1 §3, quarantième amendement). Définitions : docs/DONNEES.md (source unique).
--
-- Avant le 03/12/2026, les relevés viennent tous de la reprise (SEO-5a) : partiels, de 2 à
-- 552 produits par jour contre 3 869 au premier jour de scraping. Les indicateurs de ces
-- jours sont faussés (01/12 : 2 produits suivis, 347 « expirés »).
--   - « expirés » : deals passés au statut expiré ce jour-là, avec un motif d'expiration ;
--   - « non_revus » : produits vus la veille et non revus ce jour-là (ancien « expirés ») ;
--   - « fiable » : jour postérieur ou égal au premier jour de relevés réels par scraping.
-- Résumé hebdomadaire et vues d'évolution : jours fiables seulement. Runs déclarés doublons
-- (STAB-1) écartés de la qualité des sources. Droits et RLS des objets existants inchangés.

set local lock_timeout = '5s';

-- Repères de fiabilité ---------------------------------------------------------------------
-- Premier jour fiable, posé une fois depuis les données puis conservé : la rétention
-- (13 mois) supprimera un jour les premiers relevés, le repère ne doit pas bouger avec eux.
create table analytique.reperes (
  cle text primary key check (cle in ('premier_jour_fiable')),
  valeur date not null,
  pose_le timestamptz not null default now()
);
alter table analytique.reperes enable row level security;

insert into analytique.reperes (cle, valeur)
select 'premier_jour_fiable', min(r.jour) from public.releves_prix r where r.source_releve = 'scraping'
having min(r.jour) is not null;

-- Repère posé, sinon déduit des données (base sans repère : premier relevé de scraping).
create function analytique.premier_jour_fiable() returns date
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select x.valeur from analytique.reperes x where x.cle = 'premier_jour_fiable'),
    (select min(r.jour) from public.releves_prix r where r.source_releve = 'scraping')
  )
$$;

-- Runs déclarés doublons (STAB-1, 03/12/2026) : jumelle de RUNS_DOUBLONS
-- (apps/pipeline/_lib/seriesSources.mjs), vérifiée par un test unitaire. Aucune ligne de
-- runs_qualite ni de pipeline_runs n'est supprimée.
create table analytique.runs_doublons (
  run_id bigint primary key,
  jour date not null,
  motif text not null
);
alter table analytique.runs_doublons enable row level security;

insert into analytique.runs_doublons (run_id, jour, motif) values
  (47036712395, '2026-12-03', 'cron de secours GitHub parti à 04:38 UTC, avant pg_cron (run 47040200023 à 05:07) : pipeline exécuté deux fois');

-- Indicateurs quotidiens ----------------------------------------------------------------------
alter table analytique.indicateurs_quotidiens
  add column non_revus integer not null default 0,
  add column fiable boolean not null default false;

-- Idempotente : remplace les lignes du jour. Définitions : docs/DONNEES.md.
create or replace function analytique.calculer_indicateurs(p_jour date) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
  v_fiable boolean;
begin
  if p_jour is null then
    raise exception 'calculer_indicateurs : jour obligatoire';
  end if;
  v_fiable := coalesce(p_jour >= analytique.premier_jour_fiable(), false);
  delete from analytique.indicateurs_quotidiens where jour = p_jour;
  insert into analytique.indicateurs_quotidiens
    (jour, enseigne, categorie, produits_suivis, produits_en_promo, remise_mediane, prix_median, nouveaux, expires,
     non_revus, fiable)
  select
    p_jour,
    case when grouping(x.enseigne) = 1 then 'toutes' else x.enseigne end,
    case when grouping(x.categorie) = 1 then 'toutes' else x.categorie end,
    count(*) filter (where x.k = 'suivi')::integer,
    count(*) filter (where x.k = 'suivi' and x.remise is not null)::integer,
    round((percentile_cont(0.5) within group (order by x.remise) filter (where x.k = 'suivi'))::numeric, 1),
    round((percentile_cont(0.5) within group (order by x.prix) filter (where x.k = 'suivi'))::numeric, 2),
    count(*) filter (where x.k = 'nouveau')::integer,
    count(*) filter (where x.k = 'expire')::integer,
    count(*) filter (where x.k = 'non_revu')::integer,
    v_fiable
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
    -- Expirés : deals passés au statut expiré ce jour-là, avec un motif (SEO-2f, date de fin,
    -- brouillon ancien, prix hors critères), quelle que soit la source. Jour de l'expiration :
    -- updated_at, posé par chaque chemin d'expiration.
    -- Deal sans enseigne : compté sous « sans enseigne », pour que le total reste complet.
    select 'expire', coalesce(e.slug, 'sans enseigne'), coalesce(d.categorie, 'Non classé'), null, null
      from public.deals d
      left join public.enseignes e on e.id = d.enseigne_id
     where d.statut = 'expire' and d.motif_expiration is not null and d.supprime_le is null
       and (d.updated_at at time zone 'UTC')::date = p_jour
    union all
    -- Non revus : relevés la veille, pas ce jour-là (rotation des pages, sans valeur d'expiration).
    select 'non_revu', e.slug, coalesce(p.categorie, 'Non classé'), null, null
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

-- Travaux du job fws-indicateurs : le repère est posé au premier relevé de scraping.
create or replace function analytique.travaux_quotidiens() returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into analytique.reperes (cle, valeur)
  select 'premier_jour_fiable', min(r.jour) from public.releves_prix r where r.source_releve = 'scraping'
  having min(r.jour) is not null
  on conflict (cle) do nothing;
  perform analytique.rafraichir_stats_prix();
  return analytique.calculer_indicateurs(public.jour_maroc() - 1) + analytique.calculer_indicateurs(public.jour_maroc());
end
$$;

-- Vues d'évolution : jours fiables seulement ---------------------------------------------------
create or replace view analytique.v_evolution_prix as
select r.produit_id, r.jour, r.prix, r.prix_barre, r.disponible,
       'jour'::text as granularite, null::numeric as prix_min, null::numeric as prix_max
  from public.releves_prix r
  join public.produits p on p.id = r.produit_id
  cross join (select analytique.premier_jour_fiable() as f) j
 where not r.suspect and p.categorie is distinct from 'exclu' and r.jour >= j.f
union all
select m.produit_id, m.mois, m.prix_moyen, null, null,
       'mois', m.prix_min, m.prix_max
  from public.releves_prix_mensuels m
  join public.produits p on p.id = m.produit_id
  cross join (select analytique.premier_jour_fiable() as f) j
 where p.categorie is distinct from 'exclu' and m.mois >= date_trunc('month', j.f)::date;

-- Baisses : comparaison contre des relevés de jours fiables seulement.
create or replace view analytique.v_baisses_prix as
select
  v.produit_id, v.enseigne, v.titre, v.categorie, v.marque, v.prix, v.dernier_releve,
  h1.prix as prix_veille,
  round(100 * (h1.prix - v.prix) / h1.prix, 1) as baisse_1j_pct,
  h7.prix as prix_7j,
  h7.jour as jour_7j,
  round(100 * (h7.prix - v.prix) / h7.prix, 1) as baisse_7j_pct
from analytique.v_produits v
cross join (select analytique.premier_jour_fiable() as f) j
left join lateral (
  select r.prix from public.releves_prix r
   where r.produit_id = v.produit_id and not r.suspect and r.jour = v.dernier_releve - 1 and r.jour >= j.f
) h1 on true
left join lateral (
  select r.prix, r.jour from public.releves_prix r
   where r.produit_id = v.produit_id and not r.suspect
     and r.jour <= v.dernier_releve - 7 and r.jour >= v.dernier_releve - 14 and r.jour >= j.f
   order by r.jour desc
   limit 1
) h7 on true
where v.dernier_releve >= public.jour_maroc() - 1
  and ((h1.prix - v.prix) >= 0.10 * h1.prix or (h7.prix - v.prix) >= 0.10 * h7.prix);

-- Fausses promos : prix habituel sur des relevés de jours fiables seulement.
create or replace view analytique.v_fausses_promos as
select
  v.produit_id, v.enseigne, v.titre, v.categorie, v.marque, v.prix, v.prix_barre, v.remise_pct,
  v.dernier_releve,
  h.prix_max as prix_max_30j_avant,
  h.nb as nb_releves_30j_avant,
  v.prix_barre - h.prix_max as ecart,
  round(100 * (v.prix_barre - h.prix_max) / h.prix_max, 1) as ecart_pct
from analytique.v_produits v
cross join (select analytique.premier_jour_fiable() as f) j
cross join lateral (
  select max(r.prix) as prix_max, count(*)::integer as nb
    from public.releves_prix r
   where r.produit_id = v.produit_id and not r.suspect
     and r.jour >= v.dernier_releve - 30 and r.jour < v.dernier_releve and r.jour >= j.f
) h
where v.dernier_releve >= public.jour_maroc() - 1
  and v.prix_barre > v.prix
  and h.nb >= 5
  and v.prix_barre > h.prix_max;

-- Qualité des sources : runs doublons écartés.
create or replace view analytique.v_qualite_sources as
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
   where not exists (select 1 from analytique.runs_doublons d where d.run_id = x.run_id)
   order by x.source, x.cree_le desc, x.id desc
) q
cross join lateral (
  select count(*)::integer as runs_7j,
         coalesce(sum(y.produits_lus), 0)::integer as lus_7j,
         coalesce(sum(y.rejetes), 0)::integer as rejetes_7j,
         coalesce(sum(y.suspects), 0)::integer as suspects_7j
    from public.runs_qualite y
   where y.source = q.source and y.cree_le >= now() - interval '7 days'
     and not exists (select 1 from analytique.runs_doublons d where d.run_id = y.run_id)
) s;

-- Résumé hebdomadaire : jours fiables seulement ---------------------------------------------
-- Semaine J−7 à J−1. Moins de 3 jours fiables : une ligne l'indique et aucune comparaison
-- avec la semaine précédente n'est publiée. Sinon, comparaison des moyennes par jour fiable
-- avec la semaine précédente, si elle compte elle aussi au moins 3 jours fiables.
create or replace function analytique.resume_hebdomadaire(p_jour date default null) returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_jour date := coalesce(p_jour, public.jour_maroc());
  v_debut date := v_jour - 7;
  v_fiable date := analytique.premier_jour_fiable();
  -- Début des jours fiables de la semaine ; sans jour fiable, plage vide.
  v_borne date := greatest(v_debut, coalesce(v_fiable, v_jour));
  v_lignes text[] := '{}';
  v_jours integer;
  v_suivis integer;
  v_nouveaux integer;
  v_expires integer;
  v_non_revus integer;
  v_fausses integer;
  v_cour record;
  v_prec record;
  r record;
begin
  -- Jours fiables de la semaine : [v_borne, v_jour).
  v_jours := greatest(0, v_jour - v_borne);

  select count(distinct x.produit_id) into v_suivis
    from public.releves_prix x
    join public.produits p on p.id = x.produit_id
   where x.jour >= v_borne and x.jour < v_jour and not x.suspect and p.categorie is distinct from 'exclu';
  select count(*) into v_nouveaux
    from public.produits p
   where (p.premier_vu at time zone 'UTC')::date >= v_borne and (p.premier_vu at time zone 'UTC')::date < v_jour
     and p.categorie is distinct from 'exclu';
  select coalesce(sum(i.expires), 0), coalesce(sum(i.non_revus), 0) into v_expires, v_non_revus
    from analytique.indicateurs_quotidiens i
   where i.jour >= v_debut and i.jour < v_jour and i.fiable and i.enseigne = 'toutes' and i.categorie = 'toutes';

  v_lignes := v_lignes
    || ('📊 **Fidwastafid — résumé de la semaine du ' || to_char(v_debut, 'DD/MM/YYYY') || ' au ' || to_char(v_jour - 1, 'DD/MM/YYYY') || '**')
    || ('Produits suivis : ' || coalesce(v_suivis, 0) || ' · nouveaux : ' || coalesce(v_nouveaux, 0) || ' · deals expirés : ' || v_expires
        || ' · non revus : ' || v_non_revus);

  if v_jours < 3 then
    v_lignes := v_lignes || ('⚠️ Semaine incomplète : ' || v_jours || ' jour(s) fiable(s) sur 7, aucune comparaison avec la semaine précédente.');
  else
    select avg(i.produits_suivis) as suivis, avg(i.expires) as expires, count(*) as jours into v_cour
      from analytique.indicateurs_quotidiens i
     where i.jour >= v_debut and i.jour < v_jour and i.fiable and i.enseigne = 'toutes' and i.categorie = 'toutes';
    select avg(i.produits_suivis) as suivis, avg(i.expires) as expires, count(*) as jours into v_prec
      from analytique.indicateurs_quotidiens i
     where i.jour >= v_debut - 7 and i.jour < v_debut and i.fiable and i.enseigne = 'toutes' and i.categorie = 'toutes';
    if v_prec.jours >= 3 and v_prec.suivis > 0 then
      v_lignes := v_lignes || ('Par jour fiable, contre la semaine précédente : produits suivis '
        || analytique.nombre_fr(v_cour.suivis, 0) || ' (' || case when v_cour.suivis >= v_prec.suivis then '+' else '−' end
        || analytique.nombre_fr(abs(100 * (v_cour.suivis - v_prec.suivis) / v_prec.suivis), 1) || ' %), deals expirés '
        || analytique.nombre_fr(v_cour.expires, 1) || ' (contre ' || analytique.nombre_fr(v_prec.expires, 1) || ')');
    else
      v_lignes := v_lignes || 'Semaine précédente incomplète : aucune comparaison.'::text;
    end if;
  end if;

  v_lignes := v_lignes || ''::text || '📉 **10 plus fortes baisses de prix**'::text;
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

-- Droits des nouveaux objets, comme le reste du schéma (0045) --------------------------------
revoke all on table analytique.reperes, analytique.runs_doublons from public, anon, authenticated, service_role;
revoke all on function analytique.premier_jour_fiable() from public, anon, authenticated, service_role;
grant select on analytique.reperes, analytique.runs_doublons to lecture_analytique;
create policy lecture_analytique_lit on analytique.reperes for select to lecture_analytique using (true);
create policy lecture_analytique_lit on analytique.runs_doublons for select to lecture_analytique using (true);

-- Recalcul de tous les jours existants avec les nouvelles définitions.
select analytique.recalculer_indicateurs((select min(i.jour) from analytique.indicateurs_quotidiens i));
