-- OFFRES-1 : retour en arrière des deux corrections uniques, d'après leur trace. À jouer dans une transaction.
-- Une valeur modifiée depuis (par l'administration ou une règle) n'est pas touchée. Le retour est tracé à son tour.
-- Pour une seule des deux : garder « titre » ou « categorie » dans la première condition.
with trace as (
  select distinct on (j.cible_id, champ.cle) j.cible_id, champ.cle, champ.valeur ->> 'avant' as avant, champ.valeur ->> 'apres' as apres
    from public.journal_audit j
    cross join lateral jsonb_each(j.details -> 'champs') as champ(cle, valeur)
   where champ.cle in ('titre', 'categorie')
     and j.action = 'update_deal' and j.details ->> 'lot' = 'OFFRES-1' and j.details ->> 'acteur' = 'correction-unique'
   order by j.cible_id, champ.cle, j.id desc
), parOffre as (
  select cible_id, max(avant) filter (where cle = 'titre') as titre_avant, max(apres) filter (where cle = 'titre') as titre_apres,
         max(avant) filter (where cle = 'categorie') as cat_avant, max(apres) filter (where cle = 'categorie') as cat_apres
    from trace group by cible_id
), maj as (
  update public.deals d
     set titre = case when d.titre = p.titre_apres then p.titre_avant else d.titre end,
         categorie = case when d.categorie = p.cat_apres then p.cat_avant else d.categorie end,
         updated_at = now()
    from parOffre p
   where d.public_id = p.cible_id and (d.titre = p.titre_apres or d.categorie = p.cat_apres)
  returning d.public_id
)
insert into public.journal_audit (admin_id, action, cible_type, cible_id, details)
select '00000000-0000-0000-0000-000000000001'::uuid, 'update_deal', 'deal', public_id, jsonb_build_object('acteur', 'correction-unique-annulee', 'lot', 'OFFRES-1')
  from maj;
