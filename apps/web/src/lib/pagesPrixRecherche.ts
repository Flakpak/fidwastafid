import { PRODUITS_PRIX, RECHERCHES_PRIX, type ProduitPrix } from "../../content/prixLiens.js";
import { normaliserTexte } from "./recherche/normalisation.js";

/** Ce que l'on cherche AUTOUR de l'appareil (pastilles, jouets, papier cuisson…) : pas de lien vers la page prix. */
const AUTOUR = /(?:^| )(?:pastille|tablette|capsule|detergent|lessive|liquide|sel|nettoyant|poupee|jouet|accessoire|papier|support|housse|piece)(?: |$)/;

let cles: { cle: string; produit: ProduitPrix }[] | null = null;

/** Expressions normalisées, la plus longue d'abord : « غسالة الاواني » l'emporte sur « غسالة ». */
function expressions() {
  cles ??= PRODUITS_PRIX.flatMap((produit) => RECHERCHES_PRIX[produit].map((m) => ({ cle: normaliserTexte(m), produit }))).sort(
    (a, b) => b.cle.length - a.cle.length
  );
  return cles;
}

/** Page prix correspondant à une recherche du site ; null si aucune (règle pure, sans accès aux données). */
export function produitPourRecherche(saisie: string): ProduitPrix | null {
  if (!saisie.trim()) return null;
  const q = ` ${normaliserTexte(saisie.slice(0, 80))} `;
  if (AUTOUR.test(q)) return null;
  return expressions().find(({ cle }) => q.includes(` ${cle} `))?.produit ?? null;
}
