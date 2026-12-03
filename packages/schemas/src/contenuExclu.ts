/**
 * Contenu exclu du site (lot EV-1a, trente-quatrième amendement) : aucun produit
 * lié à l'alcool ou au porc n'est publié (décision de Kamel, 01/12/2026).
 *
 * Titre et catégorie d'origine seulement, jamais la description. Mots entiers,
 * sans casse ni accents. Jumelle SQL : public.contenu_exclu (migrations 0040 à 0043, 0046),
 * mêmes listes et mêmes cas de test : toute modification se fait des deux côtés.
 */
export const MOTIF_CONTENU_EXCLU = "contenu exclu";
export const VERSION_CONTENU_EXCLU = "2026-12-03.1";

/** Listes déjà normalisées. */
export const REGLE_CONTENU_EXCLU = {
  /** Toujours exclus. « alcool » et « flute » ont leur propre règle. */
  toujours: [
    "biere", "bieres", "bierre", "bierres", "vin", "vins", "whisky", "vodka", "rhum", "gin", "tequila", "cognac",
    "aperitif", "liqueur", "cidre", "spiritueux", "sangria", "heineken",
    // Accessoires.
    "tire bouchon", "verre a biere", "verres a biere", "verre a vin", "verres a vin",
    // « à champagne » : seau, flûte, coupe, verre, refroidisseur… quelle que soit la catégorie.
    "a champagne", "carafe a vin", "cave a vin", "decanteur", "shaker a cocktail",
    "verre a cocktail", "verres a cocktail", "kit cocktail",
    // Porc.
    "porc", "porcin", "porcine", "cochon", "saindoux",
  ],
  /** Exclus si le titre porte aussi « cocktail », dans n'importe quel ordre. */
  avecCocktail: ["shaker", "verre", "verres"],
  /** Exclus seulement en catégorie Alimentaire (« Rideau couleur champagne » est admis). */
  alimentaire: ["champagne"],
  /** Exclus seulement en catégorie Maison (vaisselle). */
  maison: ["flute", "flutes"],
  /** Charcuterie : exclue, sauf si le titre porte aussi un mot de `viandesAdmises`. */
  charcuterie: [
    "jambon", "lardons", "lardon", "bacon", "saucisson", "chorizo", "rillettes", "salami", "mortadelle", "pancetta", "coppa",
  ],
  /** Viandes, et marques de charcuterie sans porc (Dindy, Koutoubia). */
  viandesAdmises: ["dinde", "volaille", "poulet", "boeuf", "veau", "halal", "dindy", "koutoubia"],
  /** Expressions retirées du titre avant toute recherche : « lie de vin » est une couleur. */
  expressionsAdmises: ["lie de vin"],
  /** Catégorie d'origine chez l'enseigne. */
  origine: ["cave", "vins", "bieres", "spiritueux", "alcools", "porc"],
} as const;

/** Minuscules, sans accents, mots séparés par une espace, espace en tête et en queue. */
function normaliser(texte: string | null | undefined): string {
  const t = (texte ?? "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return ` ${t} `;
}

/** Terme déclencheur, ou null si le contenu est admis. */
export function termeExclu(
  titre: string | null | undefined,
  origine: string | null | undefined,
  categorie: string | null | undefined
): string | null {
  const R = REGLE_CONTENU_EXCLU;
  // « lie de vin » (couleur) retiré d'abord : un autre « vin » du titre reste exclu.
  const t = R.expressionsAdmises.reduce((acc, e) => acc.replace(new RegExp(` ${e}(?= )`, "g"), " "), normaliser(titre));
  const o = normaliser(origine);
  const trouver = (liste: readonly string[], ou: string) => liste.find((m) => ou.includes(` ${m} `));
  const toujours = trouver(R.toujours, t);
  if (toujours) return toujours;
  // « sans alcool » retiré d'abord : un autre « alcool » du titre reste exclu.
  if (t.replace(/ sans alcool(?= )/g, " ").includes(" alcool ")) return "alcool";
  if (t.includes(" cocktail ")) {
    const accessoire = trouver(R.avecCocktail, t);
    if (accessoire) return `${accessoire} + cocktail`;
  }
  if (categorie === "Alimentaire") {
    const boisson = trouver(R.alimentaire, t);
    if (boisson) return boisson;
  }
  if (categorie === "Maison") {
    const maison = trouver(R.maison, t);
    if (maison) return maison;
  }
  if (!trouver(R.viandesAdmises, t)) {
    const charcuterie = trouver(R.charcuterie, t);
    if (charcuterie) return charcuterie;
  }
  const rayon = trouver(R.origine, o);
  return rayon ? `origine : ${rayon}` : null;
}

export const contenuExclu = (
  titre: string | null | undefined,
  origine: string | null | undefined,
  categorie: string | null | undefined
): boolean => termeExclu(titre, origine, categorie) !== null;

/** Cas de référence, joués en TS (tests/unit.ts) et en SQL (tests/integration.ts). */
export const CAS_CONTENU_EXCLU: readonly { titre: string; origine?: string; categorie?: string; exclu: boolean }[] = [
  ...[
    "Mustela eau de soin sans alcool", "MUSTELA EAU DE SOIN MUSTI 50 ML SANS ALCOOL", "Porcelaine", "Assiette en porcelaine",
    "Vinaigre de cidres", "Vinaigre blanc", "Vinyle", "Ginseng", "Rhume", "Gingembre", "Cocktail de fruits au sirop", "Shaker protéiné",
    "Carafe", "Carafe 1,5 L", "Verres", "Verres à eau", "Jambon de dinde", "Lardons de volaille", "Bacon de dinde",
    "Saucisson de volaille", "Chorizo halal", "Mortadelle de bœuf", "Bocal Herevin 1,5 L", "Lotion sans alcool sans alcool",
  ].map((titre) => ({ titre, categorie: "Alimentaire", exclu: false })),
  { titre: "Savon mousseux", categorie: "Maison", exclu: false },
  { titre: "Savon mousseux", categorie: "Beauté", exclu: false },
  { titre: "Verrerie, cocktail de couleurs", categorie: "Maison", exclu: false },
  { titre: "Oiseau sur Pince Champagne Koopman 2 pièces", categorie: "Maison", exclu: false },
  { titre: "Rideau couleur champagne", categorie: "Maison", exclu: false },
  { titre: "Champagne brut 75 cl", categorie: "Alimentaire", exclu: true },
  { titre: "Seau à champagne", categorie: "Maison", exclu: true },
  { titre: "Flûtes à champagne", categorie: "Maison", exclu: true },
  { titre: "Refroidisseur à champagne", categorie: "Autre", exclu: true },
  { titre: "Refroidisseur à Champagne Noir Mat 22cm", categorie: "Maison", exclu: true },
  { titre: "Coupe à champagne", categorie: "Maison", exclu: true },
  { titre: "Verre à champagne", categorie: "Beauté", exclu: true },
  { titre: "Flûte traversière", categorie: "Enfants & Jouets", exclu: false },
  { titre: "Verres à eau", categorie: "Maison", exclu: false },
  { titre: "Boîte", origine: "Verrerie", categorie: "Maison", exclu: false },
  { titre: "Tasse", origine: "Porcelaine", categorie: "Maison", exclu: false },
  // STAB-1 (03/12/2026) : « lie de vin » est une couleur ; Dindy et Koutoubia, marques sans porc.
  { titre: "Taie d'oreiller Lie de Vin", categorie: "Maison", exclu: false },
  { titre: "Taie d'Oreiller Richbond Microfibre Lie de Vin 50x70 cm", categorie: "Maison", exclu: false },
  { titre: "Plaid lie-de-vin et verre à vin", categorie: "Maison", exclu: true },
  { titre: "DINDY Jambon", categorie: "Alimentaire", exclu: false },
  { titre: "LOT TRANCHES DINDY FILET 80GR CUISSE 80GR JAMBON F", categorie: "Alimentaire", exclu: false },
  { titre: "Koutoubia Saucisson", categorie: "Alimentaire", exclu: false },
  { titre: "Verre à Bierre", categorie: "Maison", exclu: true },
  { titre: "Verre à Vin", categorie: "Maison", exclu: true },
  { titre: "Verre à Vin Smart 24cl", categorie: "Maison", exclu: true },
  { titre: "Jambon", categorie: "Alimentaire", exclu: true },
  ...[
    "Verre à Bierre Dunkel 6 unités 38cl", "Lot de 6 Verres à Liqueur en Crystal Série Elysia 11 cl",
    "Verres à Vin Cognac en Cristal 67cl 2 pièces", "Flûte Smart Ultime Bord 4 pièces", "Flûtes 6 pièces", "Shaker à cocktail",
    "Bière sans alcool", "BIÈRE BLONDE", "Vin rouge", "Tire-bouchon inox", "Cave à vin 12 bouteilles", "Décanteur",
    "Lot de 4 Verres à Cocktail 260ml", "Kit cocktail", "Alcool à brûler", "Lingettes sans alcool et alcool", "Vin mousseux",
    "Shaker Cocktail Noir", "Shaker Cocktail Noir 500ml.", "Verres Cocktail Lot de 4", "Cocktail, verre de 30 cl",
  ].map((titre) => ({ titre, categorie: "Maison", exclu: true })),
  ...["Filet de porc", "Pâté de cochon", "Jambon cru", "Lardons fumés", "Chorizo", "Saindoux"].map((titre) => ({
    titre,
    categorie: "Alimentaire",
    exclu: true,
  })),
  ...["Cave", "Vins & Champagnes", "Bières", "Spiritueux", "Alcools", "Charcuterie | Porc"].map((origine) => ({
    titre: "Produit",
    origine,
    categorie: "Alimentaire",
    exclu: true,
  })),
];
