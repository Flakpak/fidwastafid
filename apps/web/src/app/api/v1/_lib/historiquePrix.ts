import { query } from "@fidwastafid/db";
import type { Releve } from "../../../../lib/historiquePrix.js";

/**
 * Relevés du produit rattaché à un deal (CONTRAT-V1 §3, quarante-huitième amendement,
 * lot SEO-5b) : une seule lecture par fiche, sur deals_public_id_key puis la clé primaire
 * (produit_id, jour) de releves_prix — aucun index ajouté. Non suspects et jours fiables
 * seulement (docs/DONNEES.md) ; deal sans produit → aucune ligne.
 *
 * Lecture en propriétaire (DATABASE_URL) : releves_prix reste fermée à anon,
 * authenticated et service_role (migration 0044).
 */
export async function fetchRelevesDeal(publicId: string): Promise<Releve[]> {
  const rows = await query<{ jour: string; prix: string }>(
    `select r.jour, r.prix
       from deals d
       join releves_prix r on r.produit_id = d.produit_id
      cross join (select analytique.premier_jour_fiable() as f) j
      where d.public_id = $1 and not r.suspect and r.jour >= j.f
      order by r.jour`,
    [publicId]
  );
  return rows.map((r) => ({ jour: r.jour, prix: Number(r.prix) }));
}
