import { cache } from "react";
import { query } from "@fidwastafid/db";
import { PRODUITS_PRIX, type ProduitPrix } from "../../../../../content/prixLiens.js";
import { selectionner, type IdTaille } from "../../../../lib/pagesPrix.js";
import { DUREE_LISTE, TAGS, enCache } from "../../../../lib/cacheDonnees.js";
import { CONDITION_ACTIF } from "./hubs.js";

/** Offre d'une page prix : le strict nécessaire à une carte, sérialisable sans perte. */
export interface OffrePrix {
  publicId: string;
  titre: string;
  prixPromo: number;
  prixNormal: number | null;
  enseigneNom: string | null;
  lien: string | null;
  photo: boolean;
  vuLe: string;
  updatedAt: string;
  taille: number | null;
  tuile: IdTaille | null;
}

interface Ligne {
  public_id: string;
  titre: string;
  prix_promo: string;
  prix_normal: string | null;
  enseigne_nom: string | null;
  lien: string | null;
  photo: boolean;
  vu_le: string;
  updated_at: string;
}

/**
 * Premier tri en base, large et sans rayon (une enseigne range ses lave-vaisselle en « Maison ») :
 * les règles exactes sont celles de src/lib/pagesPrix.ts, appliquées aux titres rendus.
 */
const MOTIF_CANDIDATS = "fry|friteuse|lave.{0,2}(vaisselle|linge)|machines?.{1,3}laver|lavante";

/** Data Cache 15 min, tag accueil (toute vague de publication l'invalide) : une seule lecture pour les trois pages. */
const lireToutesOffres = enCache(
  async (): Promise<Record<ProduitPrix, OffrePrix[]>> => {
    const lignes = await query<Ligne>(
      `select d.public_id, d.titre, d.prix_promo, d.prix_normal,
              coalesce(e.nom, d.nom_vendeur) as enseigne_nom, d.lien,
              (d.image_key is not null and d.image_purgee_le is null) as photo, d.vu_le, d.updated_at
         from deals d
         left join enseignes e on e.id = d.enseigne_id
        where ${CONDITION_ACTIF} and d.titre ~* $1`,
      [MOTIF_CANDIDATS]
    );
    const candidates = lignes.map((l) => ({
      publicId: l.public_id,
      titre: l.titre,
      prixPromo: Number(l.prix_promo),
      prixNormal: l.prix_normal === null ? null : Number(l.prix_normal),
      enseigneNom: l.enseigne_nom,
      lien: l.lien,
      photo: l.photo,
      vuLe: new Date(l.vu_le).toISOString(),
      updatedAt: new Date(l.updated_at).toISOString(),
    }));
    const parProduit = {} as Record<ProduitPrix, OffrePrix[]>;
    for (const produit of PRODUITS_PRIX) {
      const { offres, aberrantes, medianeSelection } = selectionner(produit, candidates);
      for (const o of aberrantes) {
        console.warn(
          `[prix] ${produit} : offre ${o.publicId} retirée de la page, ${o.prixPromo} DH pour une médiane de ${medianeSelection} DH (moins du quart).`
        );
      }
      parProduit[produit] = offres;
    }
    return parProduit;
  },
  "pages-prix",
  { revalidate: DUREE_LISTE, tags: () => [TAGS.accueil] }
);

export const fetchPagesPrix = cache(lireToutesOffres);

export async function fetchOffresPrix(produit: ProduitPrix): Promise<OffrePrix[]> {
  return (await fetchPagesPrix())[produit];
}
