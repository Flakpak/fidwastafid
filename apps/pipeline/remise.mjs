// ============================================================
// FIDWASTAFID — Règle de remise UNIQUE (règle éditoriale partagée,
// CONTRAT-V1 §3, quarante-quatrième amendement, lot SEUIL-1 du 06/12/2026)
//
// SOURCE UNIQUE des seuils de remise : insertion (insert-deals.mjs),
// publication automatique (_lib/publicationAuto.mjs) et maintien d'un deal
// lors de la vérification d'expiration (_lib/ficheProduit.mjs,
// _lib/verifierDisparus.mjs). Aucune autre copie des seuils dans le code.
//
// Historique ci-dessous : le seuil de 30 % (02/08/2026), conservé comme
// première branche de la règle.
//
// FAIT GÉNÉRATEUR (02/08/2026) : audit des quatre scrapers en production
// (bringo, inwi, universparadiscount, decathlon). AUCUN n'appliquait de
// seuil de remise. La seule règle de prix appliquée jusqu'ici était la
// COHÉRENCE (`prix_normal >= prix_promo`) et la PRÉSENCE des deux prix —
// jamais l'AMPLEUR de la remise. Un produit à -2 % entrait dans la file
// exactement comme un produit à -70 %.
//
// Ce n'était donc pas un défaut d'une source, mais un manque générique :
// le pipeline savait dire « c'est bien une promotion », jamais « c'est bien
// une bonne affaire ». Un site qui s'appelle « les bons plans du Maroc » ne
// peut pas laisser cette question sans réponse écrite.
//
// OÙ CETTE RÈGLE S'APPLIQUE : dans insert-deals.mjs, c'est-à-dire au SEUL
// point de passage commun à toutes les sources (scrapers ET catalogues
// extraits). La poser dans chaque scraper aurait produit six copies qui
// divergent — même raison que la validation zod partagée (validation.mjs).
//
// C'EST UN CADRAN ÉDITORIAL, PAS UNE CONSTANTE TECHNIQUE. Le changer change
// ce que le site montre. Effet mesuré du passage à 30 % sur les extractions
// réelles du 02/08/2026 :
//
//   source                total   ≥30 %   médiane
//   kiabi                   120     110     50 %
//   decathlon               118      66     30 %
//   universparadiscount      80      57     33 %
//   inwi                      6       3     34 %
//   bestmark                  1       0     16 %
//
// Autrement dit : à 30 %, Decathlon perd ~44 % de son volume et Bestmark
// tombe à zéro. C'est une décision de ligne éditoriale assumée, pas un
// effet de bord — elle se relit ici avant d'être modifiée.
// ============================================================

/** Remise qui suffit seule, quelle que soit la catégorie (en %). */
export const SEUIL_REMISE_MIN_PCT = 30;
/** Remise réduite, retenue avec une économie d'au moins ECONOMIE_REDUITE_MIN_DH. */
export const REMISE_REDUITE_MIN_PCT = 10;
export const ECONOMIE_REDUITE_MIN_DH = 50;
/** Catégories où une baisse réelle suffit, avec une économie d'au moins ECONOMIE_BAISSE_MIN_DH. */
export const CATEGORIES_BAISSE_REELLE = Object.freeze(["High-Tech", "Électroménager"]);
export const ECONOMIE_BAISSE_MIN_DH = 100;
/** Remise maximale, toutes branches : au-delà, prix barré invraisemblable. */
export const REMISE_MAX_PCT = 80;

/** Motifs d'écart rendus par evaluerRemise. */
export const MOTIFS_REMISE = Object.freeze({
  insuffisante: "remise_insuffisante",
  excessive: "remise_excessive",
  barreAbsent: "prix_barre_absent",
});

const centimes = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

/**
 * Pourcentage de remise, ou null si non mesurable (prix normal absent ou
 * nul). `null` signifie « on ne sait pas », jamais « zéro ». Information
 * (journaux, tri) : la DÉCISION passe par evaluerRemise.
 */
export function pourcentageRemise(prixPromo, prixNormal) {
  const promo = Number(prixPromo);
  const normal = Number(prixNormal);
  if (!Number.isFinite(promo) || !Number.isFinite(normal) || normal <= 0) return null;
  return (1 - promo / normal) * 100;
}

/**
 * La règle unique. Retenu si :
 *   - remise ≥ 30 % ;
 *   - ou remise ≥ 10 % et économie (prix barré − prix) ≥ 50 DH ;
 *   - ou catégorie High-Tech ou Électroménager, prix barré > prix et
 *     économie ≥ 100 DH ;
 * et, dans tous les cas, remise ≤ 80 %.
 *
 * Calcul en centimes entiers et en produits croisés, sans division : les
 * bornes (30 %, 10 %, 80 %, 50 DH, 100 DH) sont incluses, sans arrondi
 * flottant (70 → 100 vaut exactement 30 %).
 *
 * Prix barré absent, nul ou illisible : motif `prix_barre_absent`. C'est à
 * l'appelant de décider : l'insertion laisse passer un deal sans remise
 * mesurable (décision du 02/08/2026, inchangée), la publication automatique
 * et la vérification d'expiration ne le retiennent pas.
 *
 * @param {number|string|null} prix prix actuel (promo)
 * @param {number|string|null} prixBarre prix barré (normal)
 * @param {string|null} categorie catégorie Fidwastafid (après classement CLS-1)
 * @returns {{ retenu: boolean, motif: string | null, remise: number | null, economie: number | null }}
 */
export function evaluerRemise(prix, prixBarre, categorie) {
  const p = centimes(prix);
  const b = centimes(prixBarre);
  if (b === null || b <= 0) return { retenu: false, motif: MOTIFS_REMISE.barreAbsent, remise: null, economie: null };
  if (p === null || p <= 0) return { retenu: false, motif: MOTIFS_REMISE.insuffisante, remise: null, economie: null };
  const eco = b - p;
  const resultat = (retenu, motif) => ({ retenu, motif, remise: (100 * eco) / b, economie: eco / 100 });
  if (eco <= 0) return resultat(false, MOTIFS_REMISE.insuffisante);
  const auMoins = (pct) => 100 * eco >= pct * b;
  if (100 * eco > REMISE_MAX_PCT * b) return resultat(false, MOTIFS_REMISE.excessive);
  if (auMoins(SEUIL_REMISE_MIN_PCT)) return resultat(true, null);
  if (auMoins(REMISE_REDUITE_MIN_PCT) && eco >= ECONOMIE_REDUITE_MIN_DH * 100) return resultat(true, null);
  if (CATEGORIES_BAISSE_REELLE.includes(categorie) && eco >= ECONOMIE_BAISSE_MIN_DH * 100) return resultat(true, null);
  return resultat(false, MOTIFS_REMISE.insuffisante);
}
