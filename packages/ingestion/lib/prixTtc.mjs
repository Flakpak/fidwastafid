// ============================================================
// FIDWASTAFID — Prix toujours toutes taxes comprises (CONTRAT-V1 §3, 81ᵉ amendement)
//
// Un prix hors taxe est REFUSÉ, jamais converti : rien ici ne calcule un prix à publier. La multiplication par 1,2 ne sert
// qu'à reconnaître un prix hors taxe déjà lu. Sources concernées : `prixTtcExige` dans leur registre.
// ============================================================

import { SOURCES_SRC5 } from "./sourcesSrc5.mjs";

export const MOTIF_HORS_TAXE = "prix_hors_taxe";
export const SOURCES_TTC_EXIGE = Object.entries(SOURCES_SRC5).filter(([, cfg]) => cfg.prixTtcExige).map(([source]) => source);

const TVA = 1.2;
/** Un prix hors taxe arrondi au centime s'écarte au plus de 0,006 DH de son prix rond toutes taxes comprises. */
const ECART = 0.0061;

/**
 * Trace d'un prix hors taxe : il n'est pas rond, mais le devient une fois la taxe ajoutée (665,83 → 799). À lire sur le prix
 * PLEIN de l'offre, rond chez ces enseignes ; un prix remisé de 30 % ne l'est pas forcément (3 499,30).
 */
export function semblePrixHorsTaxe(prix) {
  const p = Number(prix);
  if (!(p > 0) || Math.abs(p - Math.round(p)) < 0.005) return false;
  return Math.abs(p * TVA - Math.round(p * TVA)) <= ECART;
}

/** Offre en ligne d'une source concernée, enregistrée à un prix hors taxe. */
export const offreHorsTaxe = ({ source, prix_promo, prix_normal }) => SOURCES_TTC_EXIGE.includes(source) && semblePrixHorsTaxe(prix_normal ?? prix_promo);
