-- RAPPORTS-1 : retour en arrière de la migration serveur 0007. À jouer dans une transaction, par postgres. Aucun relevé, produit
-- ni objet antérieur n'est touché : seuls les rapports calculés sont perdus (ils se recalculent, tant que les relevés existent).
-- La ligne de schema_migrations_serveur est retirée : la migration peut être rejouée.
drop function if exists analytique.rapport_barometre(uuid), analytique.rapport_prix_barres(uuid), analytique.rapport_pression_promo(uuid),
  analytique.exiger_administrateur(uuid), analytique.calculer_rapports(date, boolean), analytique.rapports_mesures();
drop table if exists analytique.barometre_mensuel, analytique.controle_prix_barres, analytique.pression_promo,
  analytique.rapports_periodes, analytique.couvertures;
do $$
begin
  if to_regclass('public.schema_migrations_serveur') is not null then
    delete from public.schema_migrations_serveur where id = '0007_rapports_prix.sql';
  end if;
end $$;
