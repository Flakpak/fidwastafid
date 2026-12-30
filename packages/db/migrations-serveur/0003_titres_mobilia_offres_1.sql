-- 0003 — Titres de 21 brouillons Mobilia Home, correction unique (OFFRES-1, partie C, 26/12/2026).
-- Titres validés mot pour mot par Kamel. Une offre n'est renommée que si elle est ENCORE, au moment du passage : un brouillon
-- automatique, au lien exact, aux deux prix de l'étude, en stock au dernier relevé (deux jours au plus). Sinon elle est laissée
-- telle quelle : jamais d'exception, le compte s'affiche pendant fws-appliquer. La collecte ne réécrit jamais le titre d'une
-- fiche existante et la reconnaît par son lien : ni retour à l'ancien titre, ni doublon.
-- Retour en arrière : scripts/audit/offres-1/retour.sql (d'après journal_audit, lot « OFFRES-1 »).
-- Transaction : assurée par fws-base (une par fichier).
create temporary table titres_offres_1 (adresse text primary key, titre text not null, promo numeric not null, barre numeric not null) on commit drop;

insert into titres_offres_1 (adresse, titre, promo, barre) values
  ('napoleon', 'Lit Napoléon 160 x 200 cm + sommier + 2 chevets', 5990, 6990),
  ('lit-arya', 'Lit ARYA 160 x 200 cm + sommier + 2 chevets + coffre', 7990, 9990),
  ('lit-arya-3', 'Lit ARYA 90 x 200 cm + sommier', 2690, 2990),
  ('lit-retro-1', 'Lit RÉTRO 90 x 200 cm', 2690, 3690),
  ('lit-retro-3', 'Lit RETRO 90 x 200 cm avec tête de lit', 2990, 3890),
  ('pack-gold', 'Pack GOLD : lit 160 x 200 cm + sommier + coffre + 2 tables de chevet + commode miroir', 10990, 14490),
  ('pack-vera', 'Pack VERA : lit 160 x 200 cm + sommier + matelas', 5990, 6990),
  ('commode', 'Commode 3 tiroirs et 1 niche 85 x 40 cm', 1390, 1990),
  ('bureau-3', 'Bureau 120 x 66 cm', 490, 1590),
  ('chaise-6', 'Chaise 58 x 65 cm', 1590, 2990),
  ('meuble-tv-2', 'Meuble TV 163 x 40 cm', 2190, 3990),
  ('meuble-tv-1', 'Meuble TV 135 x 40 cm', 1590, 2990),
  ('meuble-tv-8', 'Meuble TV en bois 3 tiroirs 180 x 45 x 55 cm', 2290, 2990),
  ('console', 'Console en bois massif 160 x 40 x 80 cm', 6590, 7990),
  ('ekol', 'Miroir EKOL', 990, 1390),
  ('table-basse-vikli', 'Duo de tables basses VIKLI', 3990, 4990),
  ('table-a-manger-2', 'Table à manger ERICA 160 x 90 cm + 6 chaises', 7990, 9990),
  ('table-basses-duo-0-75cm-0-50cm', 'Duo de tables PALMIER T19-DUO', 1990, 4990),
  ('round-39', 'Table de coin ROUND-39', 2690, 3990),
  ('round-50', 'Table de coin ROUND-50', 2290, 3790),
  ('cosmo-tv', 'Meuble TV COSMO-TV', 5890, 6990);

do $$
declare
  corriges integer;
begin
  with cible as (
    select d.id, d.titre as avant, t.titre as apres
      from titres_offres_1 t
      join public.deals d on d.lien = 'https://mobilia.ma/products/' || t.adresse
      join public.enseignes e on e.id = d.enseigne_id and e.slug = 'mobilia'
      -- Dernier relevé du produit : même prix, en stock, deux jours au plus.
      join lateral (
        select r.prix, r.disponible, r.jour from public.releves_prix r
         where r.produit_id = d.produit_id and not r.suspect
         order by r.jour desc limit 1
      ) r on r.disponible and r.prix = t.promo and r.jour >= public.jour_maroc() - 2
     where d.statut = 'auto_draft' and d.supprime_le is null and d.submitter_id is null
       and d.prix_promo = t.promo and d.prix_normal = t.barre and d.titre is distinct from t.titre
     for update of d
  ), maj as (
    update public.deals d set titre = c.apres, updated_at = now()
      from cible c where d.id = c.id
    returning d.public_id, c.avant, c.apres
  )
  insert into public.journal_audit (admin_id, action, cible_type, cible_id, details)
  select '00000000-0000-0000-0000-000000000001'::uuid, 'update_deal', 'deal', public_id,
         jsonb_build_object('champs', jsonb_build_object('titre', jsonb_build_object('avant', avant, 'apres', apres)), 'acteur', 'correction-unique', 'lot', 'OFFRES-1')
    from maj;
  get diagnostics corriges = row_count;
  -- « warning » : fws-base masque les simples notices, et ce compte doit se lire pendant fws-appliquer.
  raise warning '0003 : % titre(s) corrigé(s) sur 21, les autres laissés (absents, plus en brouillon, épuisés ou à un autre prix)', corriges;
end
$$;
