// ============================================================
// FIDWASTAFID — Produit épuisé à la source (lot SRC-HT-1, CONTRAT-V1 §3,
// quarante-deuxième amendement)
//
// Un produit que la source indique épuisé n'est jamais inséré (motif
// rupture_insertion). `disponible` : true, false, ou absent (null/undefined)
// quand la source ne dit rien ; seul `false` écarte. Lu sur le deal, à défaut
// sur son relevé (même lien) : les deux viennent de la même réponse.
// ============================================================

/** Relevés de la trace indexés par lien (le dernier l'emporte). */
export function indexerReleves(releves = []) {
  const m = new Map();
  for (const r of releves) if (r?.lien) m.set(r.lien, r);
  return m;
}

/** true seulement si la source dit explicitement « épuisé ». */
export function estEpuise(deal, relevesParLien = new Map()) {
  if (deal?.disponible === false) return true;
  if (deal?.disponible === true) return false;
  return relevesParLien.get(deal?.lien)?.disponible === false;
}
