// ============================================================
// FIDWASTAFID — Filtre « neuf », commun à toutes les sources (CONTRAT-V1 §3, 65ᵉ amendement)
//
// Un produit dont le TEXTE AFFICHÉ indique occasion, usagé, comme neuf, reconditionné, remis à neuf, déballé ou produit
// d'exposition est écarté à l'insertion, quelles que soient ses données techniques (une fiche d'occasion peut déclarer `NewCondition` : SRC-HT-2).
//
// Mots entiers, sans casse ni accents. Écarter à tort coûte une bonne offre : « à l'occasion de », « toutes les
// occasions », « comme neuf » dans une phrase d'entretien, « grade » hors de l'électronique et « vintage » (un
// style) ne déclenchent rien ; pas plus que « exposition au soleil », « table d'exposition », un kit de « remise à neuf »
// ou « used look ».
// ============================================================

import { normaliser, normaliserAccents } from "./texteAffiche.mjs";

/** « occasion » au sens de circonstance : ces expressions sont retirées avant la recherche. */
const CIRCONSTANCE =
  / (?:a l|pour l|(?:pour |en |a )?(?:toutes?|chaque|quelle|grandes?|belles?|meilleures?|cette|une|vos|nos|ces|des|les|autres?)(?: (?:les|vos|nos|belles|grandes))?) occasions?(?= )| occasions?(?= (?:speciales?|festives?|formelles?|particulieres?|importantes?|uniques?|de )(?:[a-z]| ))/g;

/** Verbe d'entretien dans les six mots qui précèdent « comme neuf » : la phrase décrit un résultat, pas le produit. */
const ENTRETIEN = /(?:^| )(?:kits?|produits?|sprays?|renovateurs?|pour|apres|rend\w*|redev\w*|brill\w*|nettoi\w*|nettoy\w*|gard\w*|laiss\w*|retrouv\w*|rest\w*|renov\w*|remet\w*|raviv\w*|entret\w*|lav\w*|conserv\w*|repar\w*|polit|polir)(?: [a-z0-9]+){0,5} $/;

/** « Grade A » (état d'un appareil) n'a ce sens que dans ces catégories : ailleurs, c'est une qualité (cuir, thé, acier). */
const CATEGORIES_GRADE = new Set(["High-Tech", "Téléphonie & Internet", "Gaming", "Électroménager"]);

/** « used » : style en mode, simple participe dans une phrase anglaise. Ailleurs, l'état du produit. */
const CATEGORIES_STYLE_USED = new Set(["Mode", "Enfants & Jouets", "Maison"]);
const USED = /(?<! (?:effet|effect|look|style|aspect|finition|be|is|are|never|not|un|jeans?|denim)) (used)(?= )(?! (?:look|effects?|effet|style|wash|denim|for|with|as|to|in|by|on|and) )/;

/** Article d'exposition, au sens de modèle montré en magasin ; ni meuble pour exposer, ni exposition au soleil. */
const EXPOSITION = / ((?:produits?|articles?|modeles?|pieces?) d expositions?|fins? d expositions?|expo magasin)(?= )(?! (?:au |aux |a la |solaire|soleil|uv ))/;

/** Appareil « remise à neuf » : le féminin désigne aussi l'entretien, il faut donc le nom de l'appareil juste avant. */
const REMISE_A_NEUF = / (?:consoles?|playstation|machines?|imprimantes?|tablettes?|montres?|televisions?|tele|tv|trottinettes?|camera|cameras|enceintes?|unites?|cafetieres?) (?:[a-z0-9]+ ){0,5}?(remises? a neuf) /;

/** Déchets et fluides : « huile usagée » décrit ce que le produit reçoit. */
const RECEPTACLE = / (?:eaux?|huiles?|piles?|batteries|papiers?|capsules?|couches?|lames?|seringues?|vetements|objets) $/;

/**
 * Terme qui déclenche, ou null si rien n'indique un produit d'occasion.
 * @param {{ textes: Array<string | null | undefined>, categorie?: string | null }} p
 */
export function termeNonNeuf({ textes, categorie = null }) {
  for (const texte of textes) {
    const t = normaliser(texte);
    const direct = / (reconditionnee?s?|refurbished|renewed|seconde main|second hand) /.exec(t);
    if (direct) return direct[1];
    const a = normaliserAccents(texte);
    // Avec l'accent seulement : « usage externe » n'est pas « usagé ». « usagee » sans accent reste sans ambiguïté.
    const usage = / (usagée?s?|usagees?) /.exec(a);
    if (usage && !RECEPTACLE.test(normaliser(a.slice(0, usage.index + 1)))) return usage[1];
    const deballe = /(?<! (?:non|jamais|pas|livree?s?)) (deballee?s?|open box|openbox) /.exec(t);
    if (deballe) return deballe[1];
    const expose = EXPOSITION.exec(t);
    if (expose) return expose[1];
    for (const m of t.matchAll(/ (remis a neuf)(?= )/g)) if (!ENTRETIEN.test(t.slice(0, m.index + 1))) return m[1];
    const remise = REMISE_A_NEUF.exec(t);
    if (remise && !ENTRETIEN.test(t.slice(0, remise.index + 1))) return remise[1];
    const used = CATEGORIES_STYLE_USED.has(categorie) ? null : USED.exec(t);
    if (used) return used[1];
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
        `♻️ Produit non neuf (occasion, usagé, comme neuf, reconditionné, déballé, exposition) : ${ecartes.length} deal(s) écarté(s) à l'insertion.`,
        ...ecartes.slice(0, EXEMPLES_NON_NEUFS).map((e) => `   - ${e.titre} (${e.terme})`),
      ];
    },
  };
}
