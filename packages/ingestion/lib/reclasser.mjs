// Passage d'un deal « Autre » à sa catégorie (lot CLS-1), avec sa trace, en une
// instruction. Ne touche jamais un deal rejeté, publié ou communautaire, ni une
// catégorie déjà posée (par un admin ou par une règle).

import { UTILISATEUR_SYSTEME_ID } from "./utilisateurSysteme.mjs";

export async function reclasser(client, { id, categorie, rayon }) {
  const { rowCount } = await client.query(
    `with maj as (
       update deals
          set categorie = $2, rayon = coalesce($3, rayon), updated_at = now()
        where id = $1 and categorie = 'Autre' and statut = 'auto_draft'
          and supprime_le is null and submitter_id is null
        returning public_id
     )
     insert into journal_audit (admin_id, action, cible_type, cible_id, details)
     select $4::uuid, 'update_deal', 'deal', public_id,
            jsonb_build_object('champs', jsonb_build_object('categorie', jsonb_build_object('avant', 'Autre', 'apres', $2::text)),
                               'acteur', 'classement-auto', 'lot', 'CLS-1')
       from maj`,
    [id, categorie, rayon ?? null, UTILISATEUR_SYSTEME_ID]
  );
  return rowCount === 1;
}
