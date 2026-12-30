-- Droits table par table (DATA-4a, conception §4), déduits des requêtes présentes dans le code.
-- Exécuté par postgres à chaque « fws-base demarrer » : tout est retiré puis redonné.
-- Toute nouvelle table ou requête ajoute sa ligne ici ET son essai dans ops/vps/ci/base-droits-essai.sql.

revoke all on database fidwastafid from public;
grant connect on database fidwastafid to fws_web, fws_ingestion, fws_migration, fws_sauvegarde, fws_lecture;
revoke create on schema public from public;

revoke all on all tables in schema public, analytique, auth_app from fws_web, fws_ingestion, fws_taches, fws_planif, fws_lecture;
revoke all on all sequences in schema public, analytique, auth_app from fws_web, fws_ingestion, fws_taches, fws_planif, fws_lecture;
revoke all on all functions in schema public, analytique from fws_web, fws_ingestion, fws_taches, fws_planif, fws_lecture;

-- aucune fonction SECURITY DEFINER exécutable par tout le monde
do $$
declare o record;
begin
  for o in select p.oid::regprocedure::text as nom from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where p.prosecdef and n.nspname in ('public', 'analytique', 'auth_app', 'http_prive') loop
    execute format('revoke execute on function %s from public', o.nom);
  end loop;
end $$;

grant usage on schema public to fws_web, fws_ingestion, fws_taches, fws_planif, fws_lecture;
grant usage on schema analytique to fws_web, fws_ingestion, fws_taches, fws_lecture;
grant usage on schema auth_app to fws_web;

-- ── fws_web : site et admin (apps/web, packages/auth) ────────────────────────────────────────────
grant select, insert, update on public.deals to fws_web;
grant select on public.enseignes to fws_web;
grant select, insert, update, delete on public.users to fws_web;
grant select, delete on public.admins to fws_web;                     -- ajout d'un admin : commande du serveur
grant select, insert, update, delete on public.votes to fws_web;
grant select, insert, update on public.commentaires to fws_web;
grant select, insert, delete on public.diffusions to fws_web;
grant select, insert on public.diffusion_lots to fws_web;
grant select, insert, update on public.diffusion_lot_deals to fws_web;
grant select, insert on public.journal_audit to fws_web;              -- journal : jamais modifié ni effacé
grant select, insert, update, delete on public.rate_limits to fws_web;
grant select, insert, update on public.memoire_curation to fws_web;
grant select on public.deals_protection, public.produits, public.releves_prix, public.pipeline_runs to fws_web;
grant select, insert, update, delete on all tables in schema auth_app to fws_web;
-- export et indicateurs de l'admin (apps/web/src/app/api/v1/_lib/export.ts)
grant select on all tables in schema analytique to fws_web;
grant select on public.releves_prix_mensuels, public.runs_qualite, public.pipeline_ecartes to fws_web;
-- EV-MARQUAGE (amendement 63) : éditions d'événement et offres rattachées, lecture seule pour le site
grant select on public.evenement_editions, public.evenement_constats, public.deal_evenements to fws_web;
-- RAPPORTS-1 (amendement 80) : rapports sur les prix, administrateur seul. Le rôle du site ne lit AUCUNE de ces tables : il passe
-- par trois fonctions qui exigent l'identifiant d'un administrateur. Conditionnel : tables absentes de la recette.
do $$
begin
  if to_regclass('analytique.barometre_mensuel') is not null then
    revoke all on analytique.couvertures, analytique.rapports_periodes, analytique.pression_promo, analytique.controle_prix_barres,
      analytique.barometre_mensuel from fws_web, fws_ingestion, lecture_analytique;
    grant execute on function analytique.rapport_barometre(uuid), analytique.rapport_pression_promo(uuid),
      analytique.rapport_prix_barres(uuid) to fws_web;
    grant usage on schema analytique to fws_planif;
    grant execute on function analytique.calculer_rapports(date, boolean) to fws_planif;
  end if;
end $$;
grant execute on function analytique.rechercher_produits to fws_web;
grant execute on function analytique.premier_jour_fiable() to fws_web, fws_lecture;
grant execute on function public.jour_maroc to fws_web, fws_ingestion, fws_lecture;
grant execute on function public.contenu_exclu(text, text, text) to fws_web, fws_ingestion;
grant execute on function analytique.sans_accents to fws_web, fws_ingestion, fws_lecture;

-- ── fws_ingestion : API d'ingestion (DATA-3). Aucun DELETE, aucun accès aux comptes ──────────────
grant select, insert, update on public.deals, public.produits, public.releves_prix,
  public.pipeline_runs, public.runs_qualite to fws_ingestion;
grant select, insert on public.pipeline_ecartes, public.journal_audit to fws_ingestion;
grant select on public.enseignes, public.memoire_curation, public.deals_protection to fws_ingestion;
-- DATA-3a : API d'ingestion. Aucun DELETE (la purge des nonces passe par la fonction des tâches ci-dessous ;
-- la purge à 30 jours de pipeline_ecartes reste hors de l'API, reprise par DATA-4b).
grant select, insert, update on public.sources_retirees_etat, public.ingestion_depots to fws_ingestion;
grant select, insert on public.ingestion_nonces, public.verifications_liens to fws_ingestion;
grant select, update on public.ingestion_jetons to fws_ingestion;
-- EV-MARQUAGE (amendement 63) : aucun DELETE, un rattachement est purgé avec son deal (cascade)
grant select, insert, update on public.evenement_editions, public.evenement_constats, public.deal_evenements to fws_ingestion;

-- séquences : seulement celles des tables où le rôle insère
do $$
declare o record;
begin
  for o in
    select r.role, s.oid::regclass::text as sequence
      from (values ('fws_web'), ('fws_ingestion')) as r(role)
      join pg_class t on t.relkind = 'r' and t.relnamespace = 'public'::regnamespace
      join pg_depend d on d.refobjid = t.oid and d.refclassid = 'pg_class'::regclass and d.deptype in ('a', 'i')
      join pg_class s on s.oid = d.objid and s.relkind = 'S'
     where has_table_privilege(r.role, t.oid, 'insert')
  loop
    execute format('grant usage, select on sequence %s to %I', o.sequence, o.role);
  end loop;
end $$;

-- ── fws_taches : fonctions planifiées, EXECUTE seulement ─────────────────────────────────────────
grant execute on function public.publier_vague() to fws_taches;
grant execute on function public.retention_releves() to fws_taches;
grant execute on function analytique.travaux_quotidiens() to fws_taches;
grant execute on function public.purger_ingestion_nonces() to fws_taches;

-- ── fws_planif : tâches du serveur (DATA-4b), EXECUTE seulement ──────────────────────────────────
grant usage on schema cron to fws_proprietaire;
grant select on cron.job, cron.job_run_details to fws_proprietaire;
grant connect on database fidwastafid to fws_planif;
-- le processus de fond de pg_cron se connecte en tant que fws_taches
grant connect on database fidwastafid to fws_taches;
grant execute on function public.controle_messages(), public.resume_hebdomadaire_messages(),
  public.declenchement_noter(text, integer, text), public.purger_ecartes(), public.purger_ingestion_nonces(),
  public.purge_images_rapport(integer), public.purge_lignes_rapport(integer) to fws_planif;

-- ── fws_lecture : contrôles et requêtes de Kamel, sans les tables d'authentification ─────────────
grant select on all tables in schema public, analytique to fws_lecture;

-- ── fws_sauvegarde : pg_read_all_data (base-roles.sql) + points de restauration ──────────────────
grant execute on function pg_catalog.pg_switch_wal() to fws_sauvegarde;
grant execute on function pg_catalog.pg_create_restore_point(text) to fws_sauvegarde;

-- tables futures créées par les migrations (propriétaire)
alter default privileges for role fws_proprietaire revoke execute on functions from public;
alter default privileges for role fws_proprietaire in schema public grant select on tables to fws_lecture;
alter default privileges for role fws_proprietaire in schema analytique grant select on tables to fws_lecture, fws_web, lecture_analytique;
