-- Droits du rôle d'ingestion de la recette (DATA-3b) : les MÊMES que fws_ingestion en production
-- (etc/base-droits.sql, section « fws_ingestion »), au suffixe _recette près. Exécuté par fws-recette-commun
-- (recette_ingestion_preparer) en superutilisateur, après les migrations du commit déployé (tables d'ingestion présentes).
-- Aucun DELETE, aucun accès aux comptes. Rejouable : les droits sont retirés puis redonnés.
begin;
revoke all on all tables in schema public, analytique from fws_ingestion_recette;
revoke all on all sequences in schema public, analytique from fws_ingestion_recette;
grant usage on schema public, analytique to fws_ingestion_recette;
grant connect on database fidwastafid_recette to fws_ingestion_recette;
grant execute on function public.jour_maroc to fws_ingestion_recette;
grant execute on function public.contenu_exclu(text, text, text) to fws_ingestion_recette;
grant execute on function analytique.sans_accents to fws_ingestion_recette;

grant select, insert, update on public.deals, public.produits, public.releves_prix,
  public.pipeline_runs, public.runs_qualite to fws_ingestion_recette;
grant select, insert on public.pipeline_ecartes, public.journal_audit to fws_ingestion_recette;
grant select on public.enseignes, public.memoire_curation, public.deals_protection to fws_ingestion_recette;
grant select, insert, update on public.sources_retirees_etat, public.ingestion_depots to fws_ingestion_recette;
grant select, insert on public.ingestion_nonces, public.verifications_liens to fws_ingestion_recette;
grant select, update on public.ingestion_jetons to fws_ingestion_recette;
-- EV-MARQUAGE (amendement 63) : conditionnel, une branche antérieure à la migration 0054 reste déployable en recette
do $$
begin
  if to_regclass('public.deal_evenements') is not null then
    grant select, insert, update on public.evenement_editions, public.evenement_constats, public.deal_evenements to fws_ingestion_recette;
  end if;
end $$;

-- séquences : seulement celles des tables où le rôle insère
do $$
declare o record;
begin
  for o in
    select s.oid::regclass::text as sequence
      from pg_class t
      join pg_depend d on d.refobjid = t.oid and d.refclassid = 'pg_class'::regclass and d.deptype in ('a', 'i')
      join pg_class s on s.oid = d.objid and s.relkind = 'S'
     where t.relkind = 'r' and t.relnamespace = 'public'::regnamespace
       and has_table_privilege('fws_ingestion_recette', t.oid, 'insert')
  loop
    execute format('grant usage, select on sequence %s to fws_ingestion_recette', o.sequence);
  end loop;
end $$;
commit;
