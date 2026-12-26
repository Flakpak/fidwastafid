import { jourMaroc } from "@fidwastafid/schemas";
import { PRODUITS_PRIX, type ProduitPrix } from "../../content/prixLiens.js";
import { formatPrix } from "./format.js";
import { nettoyerTitre } from "./titre.js";

/**
 * Règles PURES des pages prix (CONTRAT-V1 amendement 66) : quelles offres, quelle taille, quels
 * chiffres. Aucune base, aucun réseau. Testées dans tests/pagesPrix.tsx sur les titres réels relevés
 * le 24/12/2026. Ajouter un produit = une entrée dans REGLES et une dans content/prix.ts.
 */

/** Une page est indexable (et au sitemap) à partir de ce nombre d'offres montrées. */
export const SEUIL_INDEXATION_PRIX = 5;
/** Offres visibles avant « Charger plus de promos », et à chaque ajout. */
export const PAS_LISTE_PRIX = 12;

export const TAILLES = ["petite", "moyenne", "grande"] as const;
export type IdTaille = (typeof TAILLES)[number];

/** Minuscules, sans accents, tirets et espaces insécables ramenés à une espace ; ponctuation gardée (4L+4L, 10/7, 4,5). */
export function simplifier(titre: string): string {
  return titre
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/[-‐‑–—’'\s]+/g, " ")
    .trim();
}

const nombre = (s: string) => Number(s.replace(",", "."));

/** Plus grande valeur dans les bornes, sinon null : la taille n'est jamais devinée. */
function retenir(valeurs: number[], min: number, max: number): number | null {
  const bonnes = valeurs.filter((v) => v >= min && v <= max);
  return bonnes.length ? Math.max(...bonnes) : null;
}

const captures = (t: string, motif: RegExp) => [...t.matchAll(motif)];

const NOMBRE = String.raw`(\d{1,2}(?:[.,]\d{1,2})?)`;
/** Ni chiffre, ni lettre, ni décimale juste avant : « SFR 4550BK » ou « EY855L » ne donnent jamais une taille ; « 49db,13 pl. » reste lisible. */
const DEBUT = String.raw`(?<![\p{L}\d]|\d[.,])`;
const LITRE = String.raw`\s*(?:litres?|ltr?|lt|l)(?![\p{L}\d])`;
const LITRES = new RegExp(`(?:${DEBUT}|(?<=(?<!\\p{L})x{1,2}l))${NOMBRE}${LITRE}`, "gu");
const LITRES_SOMME = new RegExp(`${DEBUT}${NOMBRE}(?:${LITRE})?\\s*\\+\\s*${NOMBRE}${LITRE}`, "gu");
const LITRES_FOIS = new RegExp(`${DEBUT}${NOMBRE}\\s*(?:litres?|ltr?|lt|l)\\s*[x*]\\s*2(?![\\d.,])`, "gu");
const FOIS_LITRES = new RegExp(`${DEBUT}2\\s*[x*]\\s*${NOMBRE}${LITRE}`, "gu");

/** Litres. Double bac : « 4 Lx2 », « 2x4L » et « 4L+4L » font 8. */
export function lireLitres(titre: string): number | null {
  const t = simplifier(titre);
  return retenir(
    [
      ...captures(t, LITRES).map((m) => nombre(m[1]!)),
      ...captures(t, LITRES_SOMME).map((m) => nombre(m[1]!) + nombre(m[2]!)),
      ...captures(t, LITRES_FOIS).map((m) => 2 * nombre(m[1]!)),
      ...captures(t, FOIS_LITRES).map((m) => 2 * nombre(m[1]!)),
    ],
    1,
    25
  );
}

const COUVERTS = new RegExp(
  `${DEBUT}(\\d{1,2})\\s*(?:couverts?|couvrts?|couv|cvrts?|cvts?|cv|c|(?:pl|places?)\\.?\\s*settings?)(?![\\p{L}\\d])`,
  "gu"
);

/** Couverts : « 13 COUVERTS », « 15CV », « 13C », « 14 C », « 13 pl. setting ». */
export function lireCouverts(titre: string): number | null {
  return retenir(captures(simplifier(titre), COUVERTS).map((m) => Number(m[1])), 6, 18);
}

const KILOS = new RegExp(`(?<!\\d|\\d[.,])${NOMBRE}\\s*(?:kgs?|kilos?)(?![\\p{L}\\d])`, "gu");
/** « 8/5KG », « 11/6KG » : lavage puis séchage. */
const KILOS_DOUBLE = new RegExp(`(?<!\\d|\\d[.,]|/)${NOMBRE}\\s*/\\s*\\d{1,2}(?:[.,]\\d)?\\s*kgs?(?![\\p{L}\\d])`, "gu");
/** « 10.5 1400T » : charge décimale écrite sans unité juste avant la vitesse d'essorage. */
const KILOS_SANS_UNITE = /(?<![\p{L}\d.,])(\d{1,2}[.,]5)\s+(?=\d{3,4}\s*t(?:rs?|ours?)?(?![\p{L}\d]))/gu;

/** Kilos de LAVAGE : le séchage est toujours le plus petit des deux chiffres. */
export function lireKilos(titre: string): number | null {
  const t = simplifier(titre);
  return retenir([KILOS, KILOS_DOUBLE, KILOS_SANS_UNITE].flatMap((m) => captures(t, m).map((c) => nombre(c[1]!))), 3, 25);
}

interface Regle {
  /** Le titre désigne l'appareil. */
  appareil: RegExp;
  /** Mots qui écartent l'offre où qu'ils soient dans le titre. */
  jamais: RegExp;
  lire: (titre: string) => number | null;
  /** Tuile d'une taille lue ; null si elle n'entre dans aucune (offre gardée dans la liste). */
  tuile: (taille: number) => IdTaille | null;
  /** Bornes hautes exclues des tranches de prix, en DH ; la dernière tranche est ouverte. */
  bornes: readonly [number, number, number, number];
}

const JOUETS = String.raw`poupee?s?|jouets?|dinette|miniature|playmobil|barbie|figurine`;
const LOTS = String.raw`packs?|lot|ensemble|bundle|combo`;
const mots = (...listes: string[]) => new RegExp(`(?<![\\p{L}\\d])(?:${listes.join("|")})(?![\\p{L}\\d])`, "u");

/** Autres appareils : présents AVANT le nom du produit (« micro onde … option air fryer ») ou ajoutés par « + ». */
const AUTRES =
  "micro ?ondes?|fours?|cuisinieres?|plaques?|hottes?|refrigerateurs?|congelateurs?|televiseurs?|tv|robots?|multicuiseurs?|cookeo|" +
  "blenders?|mixeurs?|cafetieres?|bouilloires?|grille pain|aspirateurs?|climatiseurs?|chauffe eau|seche linge|lave linge|" +
  "lave vaisselles?|machines? a laver|air ?fry(?:er)?s?|friteuses?";
const AUTRE_AJOUTE = new RegExp(`\\+\\s*(?:\\p{L}+\\s+){0,2}(?:${AUTRES})(?![\\p{L}\\d])`, "u");
/** Pièces, produits et ustensiles, avant le nom de l'appareil (« panier pour air fryer », « tuyau lave-linge »). */
const AUTOUR =
  "pour|compatibles?|accessoires?|supports?|socles?|meubles?|housses?|filtres?|tuyaux?|flexibles?|raccords?|robinets?|joints?|pompes?|" +
  "paniers?|moules?|papiers?|feuilles?|grilles?|nettoyants?|detartrants?|anticalcaire|parfums?|sacs?|filets?|livres?|passe au|va au|resistante?s? au";
const AVANT_INTERDIT = mots(AUTOUR, AUTRES);

export const REGLES: Record<ProduitPrix, Regle> = {
  "air-fryer": {
    // « Friteuse » seule ne suffit pas (poêle à frire, friteuse à huile) : il faut l'air, « sans huile » ou une commande digitale.
    appareil:
      /(?<!\p{L})(?:air ?fry(?:er)?s?(?!\p{L})|friteuses?(?!\p{L})(?=.*(?<!\p{L})(?:sans huile|(?:a |l )?air(?: chaud)?|easy fry|max fry|digitale?s?|numerique)(?!\p{L})))/u,
    jamais: mots(JOUETS, LOTS, "granite?", "poeles?", "manche", "bain d huile", "jetables?", "silicone"),
    lire: lireLitres,
    tuile: (l) => (l < 5 ? "petite" : l < 7 ? "moyenne" : "grande"),
    bornes: [800, 1200, 1600, 2000],
  },
  "lave-vaisselle": {
    appareil: /(?<!\p{L})lave ?vaisselles?(?!\p{L})/u,
    jamais: mots(
      JOUETS, LOTS, "pastilles?", "tablettes?", "capsules?", "doses?", "detergents?", "liquide", "gel", "poudre", "sel", "rincage",
      "degraissant", "nettoyants?", "unites?", "assiettes?", "verres?"
    ),
    lire: lireCouverts,
    tuile: (c) => (c === 12 || c === 13 ? "petite" : c === 14 ? "moyenne" : c >= 15 ? "grande" : null),
    bornes: [3000, 4000, 5000, 6000],
  },
  "machine-a-laver": {
    appareil: /(?<!\p{L})(?:machines? a laver(?! (?:la |les )?vaisselle)|lave ?linges?|lavantes? sechantes?)(?!\p{L})/u,
    jamais: mots(JOUETS, LOTS, "lessives?", "detergents?", "adoucissants?", "nettoyants?", "detachants?", "pastilles?", "capsules?"),
    lire: lireKilos,
    tuile: (k) => (k < 8 ? "petite" : k < 10 ? "moyenne" : "grande"),
    bornes: [3000, 4000, 5000, 6000],
  },
};

/** Le titre est-il un appareil de cette page ? */
export function estAppareil(produit: ProduitPrix, titre: string): boolean {
  const t = simplifier(titre);
  const { appareil, jamais } = REGLES[produit];
  const trouve = appareil.exec(t);
  if (!trouve || jamais.test(t)) return false;
  return !AVANT_INTERDIT.test(t.slice(0, trouve.index)) && !AUTRE_AJOUTE.test(t);
}

/** Page prix d'un titre d'offre ; null si ce n'est pas l'un des appareils. */
export function produitPourTitre(titre: string): ProduitPrix | null {
  return PRODUITS_PRIX.find((p) => estAppareil(p, titre)) ?? null;
}

export function tailleDuTitre(produit: ProduitPrix, titre: string): { valeur: number | null; tuile: IdTaille | null } {
  const valeur = REGLES[produit].lire(titre);
  return { valeur, tuile: valeur === null ? null : REGLES[produit].tuile(valeur) };
}

/** Médiane basse : toujours un prix réel, et « la moitié coûte X DH ou moins » est toujours vrai. */
export function mediane(prix: readonly number[]): number | null {
  if (prix.length === 0) return null;
  const tri = [...prix].sort((a, b) => a - b);
  return tri[Math.ceil(tri.length / 2) - 1]!;
}

export interface OffreCandidate {
  publicId: string;
  titre: string;
  prixPromo: number;
}
export type OffreRetenue<T> = T & { taille: number | null; tuile: IdTaille | null };

/**
 * Offres de la page, de la moins chère à la plus chère, et offres au prix aberrant (moins du quart
 * de la médiane des appareils sélectionnés) à signaler au journal.
 */
export function selectionner<T extends OffreCandidate>(produit: ProduitPrix, candidates: readonly T[]) {
  const appareils = candidates.filter((o) => estAppareil(produit, o.titre));
  const med = mediane(appareils.map((o) => o.prixPromo));
  const aberrante = (o: T) => med !== null && o.prixPromo * 4 < med;
  const offres: OffreRetenue<T>[] = appareils
    .filter((o) => !aberrante(o))
    .sort((a, b) => a.prixPromo - b.prixPromo || (a.publicId < b.publicId ? -1 : 1))
    .map((o) => {
      const { valeur, tuile } = tailleDuTitre(produit, o.titre);
      return { ...o, taille: valeur, tuile };
    });
  return { offres, aberrantes: appareils.filter(aberrante), medianeSelection: med };
}

/** Nombre d'offres dans chacune des cinq tranches de prix. */
export function repartition(produit: ProduitPrix, prix: readonly number[]): number[] {
  const { bornes } = REGLES[produit];
  const comptes = [0, 0, 0, 0, 0];
  for (const p of prix) {
    const i = bornes.findIndex((b) => p < b);
    comptes[i === -1 ? 4 : i]!++;
  }
  return comptes;
}

/** Filtre lu dans l'adresse ; toute autre valeur est ignorée. */
export function lireTaille(brut: string | string[] | undefined): IdTaille | null {
  const v = Array.isArray(brut) ? brut[0] : brut;
  return TAILLES.find((t) => t === v) ?? null;
}

/** Nombre d'offres demandé par « Charger plus de promos » sans JavaScript : multiple du pas, borné. */
export function lireVoir(brut: string | string[] | undefined): number {
  const v = Number(Array.isArray(brut) ? brut[0] : brut);
  if (!Number.isInteger(v) || v <= PAS_LISTE_PRIX) return PAS_LISTE_PRIX;
  return Math.min(Math.ceil(v / PAS_LISTE_PRIX) * PAS_LISTE_PRIX, 960);
}

/** Marques lues dans les titres, pour la ligne courte d'une tuile (« Sencor 4,5 L ») ; fautes d'enseigne comprises. Liste fermée. */
const MARQUES: Readonly<Record<string, string>> = {
  aeg: "AEG", "arthur martin": "Arthur Martin", "arthure martin": "Arthur Martin", azatech: "Azatech", beko: "Beko", bosch: "Bosch",
  candy: "Candy", godwin: "Godwin", haier: "Haier", kenwood: "Kenwood", krholer: "Krholer", lacor: "Lacor", lg: "LG",
  "magi home": "Magi Home", mellerware: "Mellerware", midea: "Midea", royal: "Royal", "russell hobbs": "Russell Hobbs",
  samsung: "Samsung", schneider: "Schneider", sencor: "Sencor", severin: "Severin", siera: "Siera", solac: "Solac",
  taurus: "Taurus", tcl: "TCL", tefal: "Tefal", thomson: "Thomson", whirlpool: "Whirlpool", whirpool: "Whirlpool",
};

export function marqueDuTitre(titre: string): string | null {
  const t = ` ${simplifier(titre).replace(/[^a-z0-9]+/g, " ")} `;
  const cle = Object.keys(MARQUES).find((m) => t.includes(` ${m} `));
  return cle ? MARQUES[cle]! : null;
}

/** Ligne courte d'une tuile : « Sencor 4,5 L », sinon le titre nettoyé. */
export function libelleModele(offre: { titre: string; enseigneNom: string | null; taille: number | null }, unite: string): string {
  const marque = marqueDuTitre(offre.titre);
  return marque && offre.taille !== null
    ? `${marque} ${String(offre.taille).replace(".", ",")} ${unite}`
    : nettoyerTitre(offre.titre, offre.enseigneNom);
}

/** Chiffres de la page, calculés sur les offres montrées ; null sans offre. `releve` : dernier passage chez une enseigne. */
export function chiffresPage(offres: readonly { prixPromo: number; enseigneNom: string | null; vuLe: string }[]) {
  if (offres.length === 0) return null;
  const prix = offres.map((o) => o.prixPromo);
  return {
    nombre: offres.length,
    min: Math.min(...prix),
    max: Math.max(...prix),
    mediane: mediane(prix)!,
    enseignes: new Set(offres.map((o) => o.enseigneNom).filter(Boolean)).size,
    releve: offres.map((o) => o.vuLe).sort().at(-1)!,
  };
}

/** Tranches du graphique : libellé affiché, nombre d'offres, et formulation lue par un lecteur d'écran. */
export function tranchesPrix(produit: ProduitPrix, prix: readonly number[]) {
  const { bornes } = REGLES[produit];
  return repartition(produit, prix).map((nombre, i) => {
    if (i === 0) return { nombre, nom: `Moins de ${formatPrix(bornes[0])} DH`, lu: `à moins de ${formatPrix(bornes[0])} DH` };
    if (i === 4) return { nombre, nom: `${formatPrix(bornes[3])} et plus DH`, lu: `à ${formatPrix(bornes[3])} DH et plus` };
    const [bas, haut] = [formatPrix(bornes[i - 1]!), formatPrix(bornes[i]! - 1)];
    return { nombre, nom: `${bas} à ${haut} DH`, lu: `de ${bas} à ${haut} DH` };
  });
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « 24 décembre » (ou « 24 décembre 2026 »), jour marocain. */
export function dateEnLettres(iso: string, annee = false): string {
  const [a, m, j] = jourMaroc(new Date(iso)).split("-").map(Number) as [number, number, number];
  return `${j === 1 ? "1er" : j} ${MOIS[m - 1]}${annee ? ` ${a}` : ""}`;
}
