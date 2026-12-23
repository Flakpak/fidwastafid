// ============================================================
// FIDWASTAFID — Filtre « neuf », commun à toutes les sources (CONTRAT-V1 §3, 65ᵉ amendement)
//
// Un produit dont le TEXTE AFFICHÉ indique occasion, comme neuf ou reconditionné est écarté à l'insertion,
// quelles que soient ses données techniques (une fiche d'occasion peut déclarer `NewCondition` : SRC-HT-2).
//
// Mots entiers, sans casse ni accents. Écarter à tort coûte une bonne offre : « à l'occasion de », « toutes les
// occasions », « comme neuf » dans une phrase d'entretien, « grade » hors de l'électronique et « vintage » (un
// style) ne déclenchent rien.
// ============================================================

const normaliser = (texte) =>
  ` ${String(texte ?? "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/** « occasion » au sens de circonstance : ces expressions sont retirées avant la recherche. */
const CIRCONSTANCE =
  / (?:a l|pour l|(?:pour |en |a )?(?:toutes?|chaque|quelle|grandes?|belles?|meilleures?|cette|une|vos|nos|ces|des|les|autres?)(?: (?:les|vos|nos|belles|grandes))?) occasions?(?= )| occasions?(?= (?:speciales?|festives?|formelles?|particulieres?|importantes?|uniques?|de )(?:[a-z]| ))/g;

/** Verbe d'entretien dans les six mots qui précèdent « comme neuf » : la phrase décrit un résultat, pas le produit. */
const ENTRETIEN = /(?:^| )(?:rend\w*|redev\w*|brill\w*|nettoi\w*|nettoy\w*|gard\w*|laiss\w*|retrouv\w*|rest\w*|renov\w*|remet\w*|raviv\w*|entret\w*|lav\w*|conserv\w*|repar\w*|polit|polir)(?: [a-z0-9]+){0,5} $/;

/** « Grade A » (état d'un appareil) n'a ce sens que dans ces catégories : ailleurs, c'est une qualité (cuir, thé, acier). */
const CATEGORIES_GRADE = new Set(["High-Tech", "Téléphonie & Internet", "Gaming", "Électroménager"]);

/**
 * Terme qui déclenche, ou null si rien n'indique un produit d'occasion.
 * @param {{ textes: Array<string | null | undefined>, categorie?: string | null }} p
 */
export function termeNonNeuf({ textes, categorie = null }) {
  for (const texte of textes) {
    const t = normaliser(texte);
    const direct = / (reconditionnee?s?|refurbished|renewed|seconde main|second hand) /.exec(t);
    if (direct) return direct[1];
    const sans = t.replace(CIRCONSTANCE, " ");
    const occasion = / (occasions?) /.exec(sans);
    if (occasion) return occasion[1];
    for (const m of t.matchAll(/ comme (neuf|neufs|neuve|neuves)(?= )/g)) {
      if (!ENTRETIEN.test(t.slice(0, m.index + 1))) return `comme ${m[1]}`;
    }
    if (CATEGORIES_GRADE.has(categorie)) {
      const grade = / (grade [abcd]) /.exec(t);
      if (grade) return grade[1];
    }
  }
  return null;
}

export const EXEMPLES_NON_NEUFS = 5;

/** Filtre d'un run : même forme que creerFiltreExclusion. `etatAffiche` : mention lue par le collecteur sur la carte ou la fiche. */
export function creerFiltreNeuf() {
  const ecartes = [];
  return {
    ecarter({ titre, rayon, categorie }, etatAffiche = null) {
      const terme = termeNonNeuf({ textes: [titre, rayon], categorie }) ?? (etatAffiche ? String(etatAffiche).slice(0, 60) : null);
      if (terme) ecartes.push({ titre, terme });
      return terme !== null;
    },
    get nombre() {
      return ecartes.length;
    },
    lignes() {
      if (ecartes.length === 0) return ["♻️ Produit non neuf : 0 deal écarté."];
      return [
        `♻️ Produit non neuf (occasion, comme neuf, reconditionné) : ${ecartes.length} deal(s) écarté(s) à l'insertion.`,
        ...ecartes.slice(0, EXEMPLES_NON_NEUFS).map((e) => `   - ${e.titre} (${e.terme})`),
      ];
    },
  };
}
