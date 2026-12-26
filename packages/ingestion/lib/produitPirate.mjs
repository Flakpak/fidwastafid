// ============================================================
// FIDWASTAFID — Filtre « produit piraté », commun à toutes les sources (CONTRAT-V1 §3, 65ᵉ amendement)
//
// Un produit piraté ou modifié pour contourner une protection (jailbreak, console flashée, jeu ou logiciel craqué,
// abonnement IPTV) est écarté à l'insertion. Jugé sur le texte affiché, mots entiers.
//
// « Flash », « clé USB flash », « carte à puce », « compatible IPTV » et « peau craquée » ne déclenchent rien : les
// mots ambigus sont lus avec leurs accents, et « craqué » ou « pucé » seulement dans un contexte de jeu ou de logiciel.
// ============================================================

import { normaliser, normaliserAccents } from "./texteAffiche.mjs";

const CATEGORIES_PIRATE = new Set(["Gaming", "High-Tech"]);
/** Le titre parle d'un jeu ou d'un logiciel, quelle que soit la catégorie. */
const LOGICIEL = / (?:jeux?|logiciels?|consoles?|playstation|ps[1-5p]|xbox|nintendo|switch|wii|windows|office|adobe|photoshop|autocad|antivirus|licences?|cles? d activation) /;
/** Écran ou vitre craqués : cassés, pas piratés. */
const CASSE = / (?:ecrans?|vitres?|verres?|coques?|peaux?|cuirs?|levres?|talons?) (?:[a-z0-9]+ ){0,2}$/;

/**
 * Terme qui déclenche, ou null.
 * @param {{ textes: Array<string | null | undefined>, categorie?: string | null }} p
 */
export function termePirate({ textes, categorie = null }) {
  for (const texte of textes) {
    const t = normaliser(texte);
    const a = normaliserAccents(texte);
    const direct = / (jail ?break\w*|jail ?broken|flashee?|flashees|hackee?s?) /.exec(t) ?? / (flashés) /.exec(a);
    if (direct) return direct[1];
    const iptv = /(?<! sans) (abonnements? (?:[a-z0-9]+ ){0,3}?iptv|iptv (?!(?:[a-z0-9]+ )?sans )(?:[a-z0-9]+ ){0,2}?abonnements?) /.exec(t);
    if (iptv) return iptv[1];
    if (CATEGORIES_PIRATE.has(categorie) || LOGICIEL.test(t)) {
      const m = / (craquée?s?|crackée?s?|cracked|crackee|craquee|pucée?s?|pucee) /.exec(a);
      if (m && !CASSE.test(normaliser(a.slice(0, m.index + 1)))) return m[1];
    }
  }
  return null;
}

export const EXEMPLES_PIRATES = 5;

/** Filtre d'un run : même forme que creerFiltreNeuf. */
export function creerFiltrePirate() {
  const ecartes = [];
  return {
    ecarter({ titre, rayon, categorie }) {
      const terme = termePirate({ textes: [titre, rayon], categorie });
      if (terme) ecartes.push({ titre, terme });
      return terme !== null;
    },
    get nombre() {
      return ecartes.length;
    },
    lignes() {
      if (ecartes.length === 0) return ["🏴 Produit piraté : 0 deal écarté."];
      return [
        `🏴 Produit piraté (jailbreak, console flashée, craqué, abonnement IPTV) : ${ecartes.length} deal(s) écarté(s) à l'insertion.`,
        ...ecartes.slice(0, EXEMPLES_PIRATES).map((e) => `   - ${e.titre} (${e.terme})`),
      ];
    },
  };
}
