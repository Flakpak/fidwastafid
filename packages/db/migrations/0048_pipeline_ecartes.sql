-- 0048 — Journal des écartés à l'insertion (lot SEUIL-1, 06/12/2026, CONTRAT-V1 §3,
-- quarante-quatrième amendement).
--
-- Chaque produit écarté à l'insertion par le pipeline est enregistré avec son motif,
-- conservé 30 jours (purge par le pipeline à chaque run : apps/pipeline/_lib/journalEcartes.mjs),
-- résumé le lundi dans analytique.resume_hebdomadaire (section « Écartés de la semaine »).
-- Les produits déjà en base ne sont pas journalisés.
--
-- Aucun accès public : RLS activée sans policy, droits retirés à anon et authenticated.
-- Lecture par le rôle de service uniquement (qui contourne la RLS) ; seul le pipeline
-- (propriétaire) écrit et purge. Port 5432 (connexion directe), jamais 6543.

set local lock_timeout = '5s';

create table public.pipeline_ecartes (
  id bigint generated always as identity primary key,
  run_id bigint not null,
  source text not null,
  categorie text,
  titre text not null,
  lien text,
  prix numeric(12, 2),
  prix_barre numeric(12, 2),
  remise numeric(7, 2),
  economie numeric(12, 2),
  motif text not null check (motif in (
    'remise_insuffisante', 'remise_excessive', 'epuise', 'prix_barre_gonfle', 'contenu_exclu', 'report_plafond'
  )),
  cree_le timestamptz not null default now()
);

create index pipeline_ecartes_cree_le_idx on public.pipeline_ecartes (cree_le);
create index pipeline_ecartes_source_motif_idx on public.pipeline_ecartes (source, motif);

alter table public.pipeline_ecartes enable row level security;

revoke all on public.pipeline_ecartes from public, anon, authenticated, service_role;
grant select on public.pipeline_ecartes to service_role;

-- Résumé hebdomadaire : section « Écartés de la semaine » (total par motif, par catégorie,
-- écartés avec une économie d'au moins 100 DH). Reste de la fonction inchangé (0047).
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
  v_ecartes integer;
  v_ecartes_100 integer;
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

  -- Écartés de la semaine (quarante-quatrième amendement) : journal des écartés à
  -- l'insertion, conservé 30 jours. Jours J−7 à J−1, au jour marocain (UTC).
  select count(*), count(*) filter (where e.economie >= 100) into v_ecartes, v_ecartes_100
    from public.pipeline_ecartes e
   where (e.cree_le at time zone 'UTC')::date >= v_debut and (e.cree_le at time zone 'UTC')::date < v_jour;
  v_lignes := v_lignes || ''::text || ('🗑️ **Écartés de la semaine : ' || v_ecartes || '**')
    || ('Économie d''au moins 100 DH : ' || v_ecartes_100);
  for r in
    select e.motif, count(*) as n
      from public.pipeline_ecartes e
     where (e.cree_le at time zone 'UTC')::date >= v_debut and (e.cree_le at time zone 'UTC')::date < v_jour
     group by e.motif
     order by 2 desc, 1
  loop
    v_lignes := v_lignes || ('• motif ' || r.motif || ' : ' || r.n);
  end loop;
  for r in
    select coalesce(e.categorie, '(sans catégorie)') as categorie, count(*) as n
      from public.pipeline_ecartes e
     where (e.cree_le at time zone 'UTC')::date >= v_debut and (e.cree_le at time zone 'UTC')::date < v_jour
     group by 1
     order by 2 desc, 1
  loop
    v_lignes := v_lignes || ('• catégorie ' || r.categorie || ' : ' || r.n);
  end loop;

  return analytique.decouper_messages(v_lignes, 1900);
end
$$;
