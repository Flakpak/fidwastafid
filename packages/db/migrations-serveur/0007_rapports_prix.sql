-- 0007 (serveur) — Rapports sur les prix (lot RAPPORTS-1, amendement 80) : baromètre mensuel des promotions, pression
-- promotionnelle par semaine, enseigne et rayon, contrôle des prix barrés sur 30 jours. Définitions : docs/DONNEES.md §10.
--
-- Tables AGRÉGÉES : aucun produit nommé, aucune donnée personnelle. Lecture par l'administrateur seul : le rôle du site ne lit
-- aucune de ces tables, il passe par trois fonctions qui exigent l'identifiant d'un administrateur. Droits :
-- ops/vps/etc/base-droits.sql. RLS activée, sans policy. Retour arrière : scripts/audit/rapports-1/retour.sql.
-- Aucun objet existant modifié (v_fausses_promos comprise). Port 5432, jamais 6543.

set local lock_timeout = '5s';

-- Couverture ---------------------------------------------------------------------------------------------------------------
-- Ce que chaque source lit chez l'enseigne, d'après son collecteur. Une part en promo n'a de sens que pour « catalogue ».
-- Changement de lecture : une ligne de plus avec sa date, jamais une ligne modifiée. Deux sources peuvent lire la même enseigne
-- (Carrefour : bringo-casablanca et carrefour) ; la lecture de l'enseigne est alors la plus étroite des deux.
create table analytique.couvertures (
  source text not null,
  enseigne text not null,   -- slug de public.enseignes ; sans clé étrangère : une base d'essai n'a pas toutes les enseignes
  lecture text not null check (lecture in ('catalogue', 'partiel', 'promos')),
  depuis date not null,     -- premier jour de relevés de la source avec cette lecture
  motif text not null,
  primary key (source, depuis)
);

insert into analytique.couvertures (source, enseigne, lecture, depuis, motif) values
  ('bringo-casablanca', 'carrefour', 'partiel', '2026-12-03', 'première page de rayons choisis parce qu''ils ont des promotions'),
  ('inwi', 'inwi', 'promos', '2026-12-03', 'page des offres du moment ; articles sans lien ni référence, donc aucun relevé'),
  ('universparadiscount', 'universparadiscount', 'partiel', '2026-12-03', 'page d''accueil'),
  ('kiabi', 'kiabi', 'catalogue', '2026-12-03', 'products.json, toutes les pages'),
  ('carrefour', 'carrefour', 'promos', '2026-12-03', 'API des produits en promotion'),
  ('ab-maroc', 'ab-maroc', 'promos', '2026-12-03', 'API de la boutique, produits remisés seulement'),
  ('aswakassalam', 'aswakassalam', 'promos', '2026-12-03', 'API de la boutique, produits remisés seulement'),
  ('biougnach', 'biougnach', 'partiel', '2026-12-06', 'rayons high-tech et électroménager lus en entier, autres rayons non lus'),
  ('guzelhome', 'guzelhome', 'catalogue', '2026-12-14', 'products.json, toutes les pages'),
  ('monjouet', 'monjouet', 'catalogue', '2026-12-14', 'products.json, toutes les pages'),
  ('vincicosmetique', 'vincicosmetique', 'catalogue', '2026-12-14', 'products.json, toutes les pages'),
  ('mobilia', 'mobilia', 'catalogue', '2026-12-14', 'products.json, toutes les pages'),
  ('ambiance-design', 'ambiance-design', 'promos', '2026-12-14', 'API de la boutique, produits remisés seulement'),
  ('lematelas', 'lematelas', 'promos', '2026-12-14', 'API de la boutique, produits remisés seulement'),
  ('diamantine', 'diamantine', 'partiel', '2026-12-14', 'page d''accueil'),
  ('yves-rocher', 'yves-rocher', 'promos', '2026-12-14', 'pages de promotions'),
  ('excellence', 'excellence', 'promos', '2026-12-14', 'page des promotions'),
  ('electrobousfiha', 'electrobousfiha', 'promos', '2026-12-14', 'page des promotions'),
  ('decathlon', 'decathlon', 'promos', '2026-12-28', 'page des promotions'),
  ('istyle', 'istyle', 'catalogue', '2026-12-28', 'products.json, toutes les pages'),
  ('playstore', 'playstore', 'partiel', '2026-12-28', 'promotions, accueil et rayons des consoles'),
  ('lemobilier', 'lemobilier', 'promos', '2026-12-28', 'page des promotions'),
  ('mojaa', 'mojaa', 'catalogue', '2026-12-28', 'products.json, toutes les pages'),
  ('delonghi', 'delonghi', 'catalogue', '2026-12-29', 'products.json, toutes les pages'),
  ('puma', 'puma', 'partiel', '2026-12-29', 'trois rayons et promotions, dans un temps limité'),
  ('dolidol', 'dolidol', 'promos', '2026-12-29', 'API de la boutique, produits remisés seulement'),
  ('king-jouet', 'king-jouet', 'promos', '2026-12-29', 'étiquette des produits en promotion, par tranches'),
  ('gobebe', 'gobebe', 'promos', '2026-12-29', 'API de la boutique, produits remisés seulement'),
  ('skechers', 'skechers', 'partiel', '2026-12-29', 'promotions et une partie du catalogue, tournante');

-- Périodes calculées ---------------------------------------------------------------------------------------------------------
create table analytique.rapports_periodes (
  type text not null check (type in ('semaine', 'mois')),
  debut date not null,
  fin date not null,
  calcule_jusquau date not null,        -- dernier jour de relevés compris dans le calcul
  jours_avec_releves integer not null,  -- jours de la période avec au moins un relevé de collecte non suspect d'un produit disponible
  incomplet boolean not null,
  raison_incomplet text,
  calcule_le timestamptz not null default clock_timestamp(),
  primary key (type, debut),
  check (fin >= debut and calcule_jusquau between debut and fin),
  check (incomplet = (raison_incomplet is not null))
);

-- Seuils tenus aussi par la base : 30 produits par case, 5 enseignes pour un chiffre « marché », part en promo pour un
-- catalogue seulement. Une valeur vide porte toujours sa raison.
create table analytique.pression_promo (
  semaine date not null,                -- lundi
  enseigne text not null,
  rayon text not null,                  -- « toutes » : tous les rayons de l'enseigne
  lecture text not null check (lecture in ('catalogue', 'partiel', 'promos', 'non déclarée')),
  produits_suivis integer not null,
  part_promo numeric(5, 1),
  raison_part_promo text,
  produits_en_promo integer,            -- base de la remise médiane et de la répartition
  remise_mediane numeric(5, 1),
  tranches integer[],                   -- produits en promo par tranche de 10 points : [0-10[, [10-20[ … [90-100]
  raison_remise text,
  produits_episode_termine integer,     -- base de la durée médiane
  duree_mediane numeric(6, 1),
  raison_duree text,
  primary key (semaine, enseigne, rayon),
  check ((part_promo is null) = (raison_part_promo is not null)),
  check ((remise_mediane is null) = (raison_remise is not null) and (remise_mediane is null) = (tranches is null)),
  check ((duree_mediane is null) = (raison_duree is not null)),
  check (part_promo is null or (lecture = 'catalogue' and produits_suivis >= 30)),
  check (remise_mediane is null or (produits_en_promo >= 30 and cardinality(tranches) = 10)),
  check (duree_mediane is null or produits_episode_termine >= 30)
);

create table analytique.controle_prix_barres (
  mois date not null,
  enseigne text not null,               -- « toutes » : tout le marché
  produits_suivis integer not null,
  produits_en_promo integer,
  juste integer,
  au_dessus_du_plus_bas integer,
  jamais_vu integer,
  non_verifiable_debut_inconnu integer,
  non_verifiable_releves_insuffisants integer,
  part_verifiable numeric(5, 1),
  raison text,
  primary key (mois, enseigne),
  check ((part_verifiable is null) = (raison is not null)),
  check (part_verifiable is null or produits_en_promo >= 30),
  check (part_verifiable is null or produits_en_promo =
    juste + au_dessus_du_plus_bas + jamais_vu + non_verifiable_debut_inconnu + non_verifiable_releves_insuffisants),
  check (part_verifiable is not null or
    num_nonnulls(juste, au_dessus_du_plus_bas, jamais_vu, non_verifiable_debut_inconnu, non_verifiable_releves_insuffisants) = 0)
);

create table analytique.barometre_mensuel (
  mois date not null,
  mesure text not null,
  valeur_enseignes numeric(12, 1),      -- médiane des enseignes : chacune compte autant qu'une autre
  nb_enseignes integer not null,
  raison_enseignes text,
  valeur_produits numeric(12, 1),       -- total des produits
  nb_produits integer not null,         -- base du total
  raison_produits text,
  primary key (mois, mesure),
  check ((valeur_enseignes is null) = (raison_enseignes is not null)),
  check ((valeur_produits is null) = (raison_produits is not null)),
  check (valeur_enseignes is null or nb_enseignes >= 5)
);

alter table analytique.couvertures enable row level security;
alter table analytique.rapports_periodes enable row level security;
alter table analytique.pression_promo enable row level security;
alter table analytique.controle_prix_barres enable row level security;
alter table analytique.barometre_mensuel enable row level security;
-- fws_web et lecture_analytique lisent par défaut toute table du schéma analytique : retiré ici et à chaque démarrage.
do $$
declare r text; t text;
begin
  foreach t in array array['couvertures', 'rapports_periodes', 'pression_promo', 'controle_prix_barres', 'barometre_mensuel'] loop
    execute format('revoke all on analytique.%I from public', t);
    foreach r in array array['anon', 'authenticated', 'service_role', 'lecture_analytique', 'fws_web', 'fws_ingestion', 'fws_taches', 'fws_planif'] loop
      if to_regrole(r) is not null then execute format('revoke all on analytique.%I from %I', t, r); end if;
    end loop;
  end loop;
end $$;

-- Mesures du baromètre : ordre, libellé et méthode (portés par chaque ligne lue).
create function analytique.rapports_mesures() returns table (mesure text, ordre integer, libelle text, methode text)
language sql
immutable
set search_path = ''
as $$
  values
    ('produits_suivis', 1, 'Produits suivis', 'Produits disponibles avec au moins un relevé non suspect dans le mois'),
    ('part_promo', 2, 'Part en promo (%)', 'Relevés en promo sur relevés, enseignes lues en catalogue seulement'),
    ('remise_mediane', 3, 'Remise médiane (%)', 'Dernière remise relevée dans le mois de chaque produit en promo'),
    ('tranche_00_10', 4, 'Remises de 0 à 10 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_10_20', 5, 'Remises de 10 à 20 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_20_30', 6, 'Remises de 20 à 30 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_30_40', 7, 'Remises de 30 à 40 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_40_50', 8, 'Remises de 40 à 50 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_50_60', 9, 'Remises de 50 à 60 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_60_70', 10, 'Remises de 60 à 70 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_70_80', 11, 'Remises de 70 à 80 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_80_90', 12, 'Remises de 80 à 90 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('tranche_90_100', 13, 'Remises de 90 à 100 % (% des produits en promo)', 'Répartition de la dernière remise de chaque produit en promo'),
    ('duree_mediane', 14, 'Durée médiane des promos terminées (jours)', 'Épisodes dont le début et la fin ont été relevés, terminés dans le mois'),
    ('part_verifiable', 15, 'Prix barrés vérifiables (% des produits en promo)', 'Début de promo connu et 20 relevés au moins sur les 30 jours d''avant'),
    ('part_juste', 16, 'Prix barrés justes (% des vérifiables)', 'Prix barré inférieur ou égal au plus bas prix relevé sur les 30 jours d''avant'),
    ('part_au_dessus_du_plus_bas', 17, 'Prix barrés au-dessus du plus bas (% des vérifiables)', 'Prix barré supérieur au plus bas prix relevé, sans dépasser le plus haut'),
    ('part_jamais_vu', 18, 'Prix barrés jamais vus (% des vérifiables)', 'Prix barré supérieur au plus haut prix relevé sur les 30 jours d''avant'),
    ('produits_ean_deux_enseignes', 19, 'Produits dont l''EAN existe chez deux enseignes au moins', 'Compteur des produits suivis du mois, sans rapprochement par le nom')
$$;

-- Calcul -----------------------------------------------------------------------------------------------------------------------
-- Calcule toutes les semaines et tous les mois sans calcul définitif, jusqu'à p_jour (par défaut : hier). Une période est
-- définitive quand son dernier jour est compris ; elle n'est plus recalculée, sauf p_tout. Une nuit manquée est donc rattrapée.
-- Idempotente. Rend : jour, périodes, enseignes lues sans couverture déclarée (leur part en promo reste vide).
create function analytique.calculer_rapports(p_jour date default null, p_tout boolean default false) returns jsonb
language plpgsql
security definer
set search_path = ''
set work_mem = '64MB'
as $$
declare
  c_produits constant integer := 30;   -- produits par case
  c_enseignes constant integer := 5;   -- enseignes pour un chiffre « marché »
  c_releves constant integer := 20;    -- relevés sur les 30 jours d'avant
  c_trou constant integer := 3;        -- jours sans lecture qui ne coupent pas un épisode
  v_jour date := coalesce(p_jour, public.jour_maroc() - 1);
  v_fiable date := analytique.premier_jour_fiable();
  v_premier date;
  v_types text[];
  v_debuts date[];
  v_fins date[];
  v_sans text[];
begin
  if not pg_try_advisory_xact_lock(hashtext('analytique.calculer_rapports')) then
    raise exception 'calculer_rapports : un calcul est déjà en cours';
  end if;
  select greatest(v_fiable, min(r.jour)) into v_premier from public.releves_prix r;
  if v_premier is null or v_premier > v_jour then
    return jsonb_build_object('jusquau', v_jour, 'periodes', 0, 'sans_couverture', jsonb_build_array());
  end if;

  select array_agg(x.type order by x.type, x.debut), array_agg(x.debut order by x.type, x.debut), array_agg(x.fin order by x.type, x.debut)
    into v_types, v_debuts, v_fins
    from (
      select 'semaine'::text as type, d::date as debut, d::date + 6 as fin
        from generate_series(date_trunc('week', v_premier::timestamp), v_jour::timestamp, interval '7 days') d
      union all
      select 'mois', d::date, (d + interval '1 month')::date - 1
        from generate_series(date_trunc('month', v_premier::timestamp), v_jour::timestamp, interval '1 month') d
    ) x
   where p_tout or not exists (
     select 1 from analytique.rapports_periodes p where p.type = x.type and p.debut = x.debut and p.calcule_jusquau = p.fin);
  if v_types is null then
    return jsonb_build_object('jusquau', v_jour, 'periodes', 0, 'sans_couverture', jsonb_build_array());
  end if;

  delete from analytique.pression_promo t using unnest(v_types, v_debuts) as x(type, debut) where x.type = 'semaine' and t.semaine = x.debut;
  delete from analytique.controle_prix_barres t using unnest(v_types, v_debuts) as x(type, debut) where x.type = 'mois' and t.mois = x.debut;
  delete from analytique.barometre_mensuel t using unnest(v_types, v_debuts) as x(type, debut) where x.type = 'mois' and t.mois = x.debut;
  delete from analytique.rapports_periodes t using unnest(v_types, v_debuts) as x(type, debut) where t.type = x.type and t.debut = x.debut;

  insert into analytique.rapports_periodes (type, debut, fin, calcule_jusquau, jours_avec_releves, incomplet, raison_incomplet)
  select y.type, y.debut, y.fin, y.jusquau, y.jours, y.raison is not null, y.raison
    from (
      select x.type, x.debut, x.fin, least(x.fin, v_jour) as jusquau, j.jours,
             nullif(concat_ws(', ',
               case when x.fin > v_jour then 'période en cours' end,
               case when x.debut < v_premier then 'suivi commencé le ' || to_char(v_premier, 'DD/MM/YYYY') end,
               case when j.vides > 0 then j.vides || ' jour(s) sans relevé' end), '') as raison
        from unnest(v_types, v_debuts, v_fins) as x(type, debut, fin)
        cross join lateral (
          select count(*) filter (where k.lu)::integer as jours, count(*) filter (where not k.lu)::integer as vides
            from (
              select exists (select 1 from public.releves_prix r
                              where r.jour = d::date and r.source_releve = 'scraping' and not r.suspect and r.disponible) as lu
                from generate_series(greatest(x.debut, v_premier)::timestamp, least(x.fin, v_jour)::timestamp, interval '1 day') d
            ) k
        ) j
    ) y;

  with per as materialized (
    select x.type, x.debut, least(x.fin, v_jour) as fin from unnest(v_types, v_debuts, v_fins) as x(type, debut, fin)
  ),
  -- relevés non suspects de produits disponibles, jours fiables ; un relevé suspect ou d'un produit épuisé compte comme un jour
  -- sans lecture : la collecte n'écrit un épuisé que s'il est remisé (Shopify), il gonflerait la part en promo
  r as materialized (
    select r.produit_id, r.jour, r.prix, r.prix_barre, coalesce(r.prix_barre > r.prix, false) as promo
      from public.releves_prix r
      join public.produits p on p.id = r.produit_id
     where not r.suspect and r.disponible and r.jour between v_fiable and v_jour and p.categorie is distinct from 'exclu'
  ),
  voisins as (
    select r.*, lag(r.promo) over w as promo_avant, lag(r.jour) over w as jour_avant,
           lead(r.promo) over w as promo_apres, lead(r.jour) over w as jour_apres
      from r window w as (partition by r.produit_id order by r.jour)
  ),
  marques as materialized (
    select v.*, count(*) filter (where v.promo and (v.promo_avant is not true or v.jour - v.jour_avant > c_trou + 1))
                  over (partition by v.produit_id order by v.jour) as numero
      from voisins v
  ),
  -- épisodes : début connu si le relevé précédent du produit, 3 jours sans lecture au plus avant, était sans promo ; fin constatée au premier relevé sans promo qui
  -- suit le dernier jour de promo d'assez près
  episodes as materialized (
    select m.produit_id, m.numero, min(m.jour) as debut, max(m.jour) as dernier,
           (array_agg(m.prix_barre order by m.jour))[1] as prix_barre,
           bool_or(m.promo_avant is false and m.jour - m.jour_avant <= c_trou + 1) as debut_connu,
           max(m.jour_apres) filter (where m.promo_apres is false and m.jour_apres - m.jour <= c_trou + 1) as fin_constatee
      from marques m
     where m.promo
     group by m.produit_id, m.numero
    having greatest(max(m.jour), max(m.jour_apres)) >= (select min(per.debut) from per)
  ),
  controles as materialized (
    select e.*,
           case when not e.debut_connu then 'début inconnu'
                when h.nb < c_releves then 'relevés insuffisants'
                when e.prix_barre <= h.plus_bas then 'juste'
                when e.prix_barre <= h.plus_haut then 'au-dessus du plus bas'
                else 'jamais vu' end as resultat
      from episodes e
      left join lateral (
        select count(*) as nb, min(x.prix) as plus_bas, max(x.prix) as plus_haut
          from public.releves_prix x
         where x.produit_id = e.produit_id and not x.suspect and x.disponible
           and x.jour >= greatest(e.debut - 30, v_fiable) and x.jour < e.debut
      ) h on e.debut_connu
  ),
  -- une ligne par période et produit ; remise et contrôle : ceux du dernier jour de promo de la période
  par_produit as materialized (
    select per.type, per.debut, m.produit_id, count(*) as n, count(*) filter (where m.promo) as n_promo,
           max(m.jour) filter (where m.promo) as jour_promo
      from per join marques m on m.jour between per.debut and per.fin
     group by per.type, per.debut, m.produit_id
  ),
  produits as materialized (
    select pp.type, pp.debut, pp.produit_id, pp.n, pp.n_promo, e.slug as enseigne, coalesce(p.categorie, 'Non classé') as rayon, p.ean,
           (100 * (d.prix_barre - d.prix) / d.prix_barre)::float8 as remise, c.resultat
      from par_produit pp
      join public.produits p on p.id = pp.produit_id
      join public.enseignes e on e.id = p.enseigne_id
      left join marques d on d.produit_id = pp.produit_id and d.jour = pp.jour_promo
      left join controles c on c.produit_id = d.produit_id and c.numero = d.numero
  ),
  cases as materialized (
    select x.type, x.debut, grouping(x.enseigne) = 1 as marche, grouping(x.rayon) = 1 as tous_rayons,
           coalesce(x.enseigne, 'toutes') as enseigne, coalesce(x.rayon, 'toutes') as rayon,
           count(*)::integer as suivis, sum(x.n) as releves, sum(x.n_promo) as releves_promo,
           count(x.remise)::integer as en_promo,
           percentile_cont(0.5) within group (order by x.remise) as remise_mediane,
           array[count(*) filter (where x.remise < 10), count(*) filter (where x.remise >= 10 and x.remise < 20),
                 count(*) filter (where x.remise >= 20 and x.remise < 30), count(*) filter (where x.remise >= 30 and x.remise < 40),
                 count(*) filter (where x.remise >= 40 and x.remise < 50), count(*) filter (where x.remise >= 50 and x.remise < 60),
                 count(*) filter (where x.remise >= 60 and x.remise < 70), count(*) filter (where x.remise >= 70 and x.remise < 80),
                 count(*) filter (where x.remise >= 80 and x.remise < 90), count(*) filter (where x.remise >= 90)]::integer[] as tranches,
           count(*) filter (where x.resultat = 'juste')::integer as juste,
           count(*) filter (where x.resultat = 'au-dessus du plus bas')::integer as au_dessus,
           count(*) filter (where x.resultat = 'jamais vu')::integer as jamais_vu,
           count(*) filter (where x.resultat = 'début inconnu')::integer as nv_debut,
           count(*) filter (where x.resultat = 'relevés insuffisants')::integer as nv_releves
      from produits x
     group by x.type, x.debut, grouping sets ((x.enseigne, x.rayon), (x.enseigne), ())
  ),
  -- épisodes terminés, comptés dans la période où la fin a été constatée ; début inconnu : durée inconnue, donc écarté
  durees as materialized (
    select x.type, x.debut, coalesce(x.enseigne, 'toutes') as enseigne, coalesce(x.rayon, 'toutes') as rayon,
           count(distinct x.produit_id)::integer as nb, percentile_cont(0.5) within group (order by x.duree) as duree_mediane
      from (
        select per.type, per.debut, c.produit_id, e.slug as enseigne, coalesce(p.categorie, 'Non classé') as rayon,
               (c.dernier - c.debut + 1)::float8 as duree
          from per
          join episodes c on c.fin_constatee between per.debut and per.fin and c.debut_connu
          join public.produits p on p.id = c.produit_id
          join public.enseignes e on e.id = p.enseigne_id
      ) x
     group by x.type, x.debut, grouping sets ((x.enseigne, x.rayon), (x.enseigne), ())
  ),
  -- lecture d'une enseigne sur une période : la plus étroite de ses sources et de ses dates
  lectures as materialized (
    select per.type, per.debut, c.enseigne,
           case when bool_or(c.lecture = 'promos') then 'promos' when bool_or(c.lecture = 'partiel') then 'partiel' else 'catalogue' end as lecture
      from per
      join (select k.*, lead(k.depuis) over (partition by k.source order by k.depuis) as remplacee_le from analytique.couvertures k) c
        on c.depuis <= per.fin and (c.remplacee_le is null or c.remplacee_le > per.debut)
     group by per.type, per.debut, c.enseigne
  ),
  completes as materialized (
    select c.*, coalesce(l.lecture, 'non déclarée') as lecture, coalesce(d.nb, 0) as episodes_nb, d.duree_mediane
      from cases c
      left join lectures l on l.type = c.type and l.debut = c.debut and l.enseigne = c.enseigne
      left join durees d on d.type = c.type and d.debut = c.debut and d.enseigne = c.enseigne and d.rayon = c.rayon
  ),
  ecrire_pression as (
    insert into analytique.pression_promo (semaine, enseigne, rayon, lecture, produits_suivis, part_promo, raison_part_promo,
      produits_en_promo, remise_mediane, tranches, raison_remise, produits_episode_termine, duree_mediane, raison_duree)
    select c.debut, c.enseigne, c.rayon, c.lecture, c.suivis,
           case when c.lecture = 'catalogue' and c.suivis >= c_produits then round(100.0 * c.releves_promo / c.releves, 1) end,
           case when c.lecture = 'promos' then 'lecture des promotions seulement'
                when c.lecture = 'partiel' then 'lecture d''une partie du catalogue'
                when c.lecture = 'non déclarée' then 'lecture non déclarée'
                when c.suivis < c_produits then 'moins de 30 produits suivis' end,
           case when c.suivis >= c_produits then c.en_promo end,
           case when c.en_promo >= c_produits then round(c.remise_mediane::numeric, 1) end,
           case when c.en_promo >= c_produits then c.tranches end,
           case when c.en_promo < c_produits then 'moins de 30 produits en promo' end,
           case when c.suivis >= c_produits then c.episodes_nb end,
           case when c.suivis >= c_produits and c.episodes_nb >= c_produits then round(c.duree_mediane::numeric, 1) end,
           case when c.suivis < c_produits then 'moins de 30 produits suivis'
                when c.episodes_nb < c_produits then 'moins de 30 produits à promo terminée' end
      from completes c
     where c.type = 'semaine' and not c.marche
  ),
  mois as materialized (
    select c.*, c.juste + c.au_dessus + c.jamais_vu as verifiables,
           (select count(*) from cases k where k.type = 'mois' and k.debut = c.debut and k.tous_rayons and not k.marche and k.en_promo > 0) as enseignes_en_promo
      from completes c
     where c.type = 'mois' and c.tous_rayons
  ),
  ecrire_controle as (
    insert into analytique.controle_prix_barres (mois, enseigne, produits_suivis, produits_en_promo, juste, au_dessus_du_plus_bas,
      jamais_vu, non_verifiable_debut_inconnu, non_verifiable_releves_insuffisants, part_verifiable, raison)
    select m.debut, m.enseigne, m.suivis,
           case when m.suivis >= c_produits then m.en_promo end,
           case when k.ok then m.juste end, case when k.ok then m.au_dessus end, case when k.ok then m.jamais_vu end,
           case when k.ok then m.nv_debut end, case when k.ok then m.nv_releves end,
           case when k.ok then round(100.0 * m.verifiables / m.en_promo, 1) end,
           case when m.en_promo < c_produits then 'moins de 30 produits en promo'
                when not k.ok then 'moins de 5 enseignes' end
      from mois m
      cross join lateral (select m.en_promo >= c_produits and (not m.marche or m.enseignes_en_promo >= c_enseignes) as ok) k
  ),
  -- chaque mesure d'une enseigne (ou du total) avec sa base en produits
  mesures as materialized (
    select m.debut, m.marche, v.mesure, v.valeur, v.base
      from mois m
      cross join lateral (
        select 'produits_suivis'::text as mesure, m.suivis::numeric as valeur, m.suivis as base
        union all select 'part_promo', 100.0 * m.releves_promo / m.releves, m.suivis where m.lecture = 'catalogue'
        union all select 'remise_mediane', m.remise_mediane::numeric, m.en_promo where m.en_promo > 0
        union all
        select 'tranche_' || lpad(((i - 1) * 10)::text, 2, '0') || '_' || (i * 10)::text, 100.0 * m.tranches[i] / m.en_promo, m.en_promo
          from generate_series(1, 10) i where m.en_promo > 0
        union all select 'duree_mediane', m.duree_mediane::numeric, m.episodes_nb where m.episodes_nb > 0
        union all select 'part_verifiable', 100.0 * m.verifiables / m.en_promo, m.en_promo where m.en_promo > 0
        union all select 'part_juste', 100.0 * m.juste / m.verifiables, m.verifiables where m.verifiables > 0
        union all select 'part_au_dessus_du_plus_bas', 100.0 * m.au_dessus / m.verifiables, m.verifiables where m.verifiables > 0
        union all select 'part_jamais_vu', 100.0 * m.jamais_vu / m.verifiables, m.verifiables where m.verifiables > 0
      ) v
  ),
  totaux as (
    select t.debut, t.mesure, t.valeur from mesures t where t.marche
    union all
    -- total de la part en promo : les produits des seules enseignes lues en catalogue
    select m.debut, 'part_promo', 100.0 * sum(m.releves_promo) / sum(m.releves) from mois m where not m.marche and m.lecture = 'catalogue' group by m.debut
  ),
  par_enseigne as (
    select x.debut, x.mesure,
           percentile_cont(0.5) within group (order by x.valeur) filter (where x.base >= c_produits) as mediane,
           count(*) filter (where x.base >= c_produits)::integer as nb_retenues,
           count(*)::integer as nb, sum(x.base)::integer as produits
      from mesures x where not x.marche
     group by x.debut, x.mesure
  ),
  communs as (
    select x.debut, count(*)::integer as nb
      from (select p.debut, p.ean, min(p.enseigne) over w as mini, max(p.enseigne) over w as maxi
              from produits p where p.type = 'mois' and p.ean is not null window w as (partition by p.debut, p.ean)) x
     where x.mini <> x.maxi
     group by x.debut
  )
  insert into analytique.barometre_mensuel (mois, mesure, valeur_enseignes, nb_enseignes, raison_enseignes, valeur_produits, nb_produits, raison_produits)
  select per.debut, l.mesure,
         case when coalesce(e.nb_retenues, 0) >= c_enseignes then round(e.mediane::numeric, 1) end,
         coalesce(e.nb_retenues, 0),
         case when coalesce(e.nb_retenues, 0) < c_enseignes then 'moins de 5 enseignes à 30 produits' end,
         case when e.nb >= c_enseignes and e.produits >= c_produits then round(t.valeur, 1) end,
         coalesce(e.produits, 0),
         case when coalesce(e.nb, 0) < c_enseignes then 'moins de 5 enseignes' when e.produits < c_produits then 'moins de 30 produits' end
    from per
    cross join analytique.rapports_mesures() l
    left join par_enseigne e on e.debut = per.debut and e.mesure = l.mesure
    left join totaux t on t.debut = per.debut and t.mesure = l.mesure
   where per.type = 'mois' and l.mesure <> 'produits_ean_deux_enseignes'
  union all
  -- compteur seul, donné tel quel, même nul
  select m.debut, 'produits_ean_deux_enseignes', null, 0, 'compteur, sans médiane', coalesce(c.nb, 0), m.suivis, null
    from mois m left join communs c on c.debut = m.debut
   where m.marche;

  -- enseignes lues par la collecte sans aucune couverture déclarée : la tâche de nuit le signale sur Discord. Une enseigne connue
  -- par la seule vérification de ses offres (source_releve « verification ») n'en a pas besoin.
  select array_agg(e.slug order by e.slug) into v_sans
    from public.enseignes e
   where not exists (select 1 from analytique.couvertures c where c.enseigne = e.slug)
     and exists (select 1 from public.produits p join public.releves_prix r on r.produit_id = p.id
                  where p.enseigne_id = e.id and r.source_releve = 'scraping' and r.jour between (select min(d) from unnest(v_debuts) d) and v_jour);
  return jsonb_build_object('jusquau', v_jour, 'periodes', cardinality(v_types), 'sans_couverture', to_jsonb(coalesce(v_sans, array[]::text[])));
end
$$;

-- Lecture : l'administrateur seul -------------------------------------------------------------------------------------------------
create function analytique.exiger_administrateur(p_admin uuid) returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_admin is null or not exists (select 1 from public.admins a where a.id = p_admin) then
    raise exception 'rapports sur les prix : administrateur seulement' using errcode = 'insufficient_privilege';
  end if;
end
$$;

create function analytique.rapport_pression_promo(p_admin uuid) returns table (
  debut date, fin date, calcule_jusquau date, incomplet boolean, raison_incomplet text, enseigne text, rayon text, lecture text,
  produits_suivis integer, part_promo numeric, raison_part_promo text, produits_en_promo integer, remise_mediane numeric,
  tranches integer[], raison_remise text, produits_episode_termine integer, duree_mediane numeric, raison_duree text, methode text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform analytique.exiger_administrateur(p_admin);
  return query
  select p.debut, p.fin, p.calcule_jusquau, p.incomplet, p.raison_incomplet, t.enseigne, t.rayon, t.lecture, t.produits_suivis,
         t.part_promo, t.raison_part_promo, t.produits_en_promo, t.remise_mediane, t.tranches, t.raison_remise,
         t.produits_episode_termine, t.duree_mediane, t.raison_duree,
         'Relevés quotidiens non suspects de produits disponibles. Part : relevés en promo sur relevés. Remise : dernière de la semaine par produit. Durée : promos dont le début et la fin ont été relevés'::text
    from analytique.pression_promo t
    join analytique.rapports_periodes p on p.type = 'semaine' and p.debut = t.semaine;
end
$$;

create function analytique.rapport_prix_barres(p_admin uuid) returns table (
  debut date, fin date, calcule_jusquau date, incomplet boolean, raison_incomplet text, enseigne text, produits_suivis integer,
  produits_en_promo integer, juste integer, au_dessus_du_plus_bas integer, jamais_vu integer, non_verifiable_debut_inconnu integer,
  non_verifiable_releves_insuffisants integer, part_verifiable numeric, raison text, methode text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform analytique.exiger_administrateur(p_admin);
  return query
  select p.debut, p.fin, p.calcule_jusquau, p.incomplet, p.raison_incomplet, t.enseigne, t.produits_suivis, t.produits_en_promo,
         t.juste, t.au_dessus_du_plus_bas, t.jamais_vu, t.non_verifiable_debut_inconnu, t.non_verifiable_releves_insuffisants,
         t.part_verifiable, t.raison,
         'Prix barré du premier jour de la promo, comparé aux prix relevés sur les 30 jours d''avant (20 relevés au moins). Dernière promo du mois par produit'::text
    from analytique.controle_prix_barres t
    join analytique.rapports_periodes p on p.type = 'mois' and p.debut = t.mois;
end
$$;

create function analytique.rapport_barometre(p_admin uuid) returns table (
  debut date, fin date, calcule_jusquau date, incomplet boolean, raison_incomplet text, ordre integer, mesure text,
  valeur_enseignes numeric, nb_enseignes integer, raison_enseignes text, valeur_produits numeric, nb_produits integer,
  raison_produits text, methode text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform analytique.exiger_administrateur(p_admin);
  return query
  select p.debut, p.fin, p.calcule_jusquau, p.incomplet, p.raison_incomplet, l.ordre, l.libelle, t.valeur_enseignes, t.nb_enseignes,
         t.raison_enseignes, t.valeur_produits, t.nb_produits, t.raison_produits, l.methode
    from analytique.barometre_mensuel t
    join analytique.rapports_mesures() l on l.mesure = t.mesure
    join analytique.rapports_periodes p on p.type = 'mois' and p.debut = t.mois;
end
$$;

do $$
declare r text; f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'analytique' and p.proname in ('rapports_mesures', 'calculer_rapports', 'exiger_administrateur',
              'rapport_pression_promo', 'rapport_prix_barres', 'rapport_barometre') loop
    execute format('revoke all on function %s from public', f);
    foreach r in array array['anon', 'authenticated', 'service_role', 'lecture_analytique'] loop
      if to_regrole(r) is not null then execute format('revoke all on function %s from %I', f, r); end if;
    end loop;
  end loop;
end $$;
