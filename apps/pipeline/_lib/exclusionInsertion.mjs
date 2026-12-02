// ============================================================
// FIDWASTAFID — Contenu exclu à l'insertion (lot de nettoyage du 02/12/2026,
// CONTRAT-V1 §3, trente-cinquième amendement)
//
// Aucun deal alcool ou porc n'entre en base. Règle unique : termeExclu de
// @fidwastafid/schemas, jumelle de public.contenu_exclu ; aucune liste ici.
// publier_vague() garde son contrôle en seconde ligne.
// ============================================================

import { termeExclu } from "@fidwastafid/schemas";

export const EXEMPLES_EXCLUS = 5;

/** Filtre d'un run : `ecarter(deal)` vrai si le deal est exclu, compté et gardé en exemple. */
export function creerFiltreExclusion() {
  const exclus = [];
  return {
    ecarter({ titre, rayon, categorie }) {
      const terme = termeExclu(titre, rayon, categorie);
      if (terme) exclus.push({ titre, terme });
      return terme !== null;
    },
    get nombre() {
      return exclus.length;
    },
    /** Lignes du log : le nombre, puis 5 exemples avec leur terme. */
    lignes() {
      if (exclus.length === 0) return ["🚫 Contenu exclu (alcool, porc) : 0 deal écarté."];
      return [
        `🚫 Contenu exclu (alcool, porc) : ${exclus.length} deal(s) écarté(s) à l'insertion.`,
        ...exclus.slice(0, EXEMPLES_EXCLUS).map((e) => `   - ${e.titre} (${e.terme})`),
      ];
    },
  };
}
