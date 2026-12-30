// ============================================================
// FIDWASTAFID — Sources du lot SRC-8 (CONTRAT-V1 §3, 69ᵉ amendement)
//
// De'Longhi, Skechers, Puma, Dolidol, King Jouet et Gobébé. Même rôle que sourcesSrc6.mjs : le slug est le nom de la
// source ET celui de l'enseigne en base. Options reprises de SRC-6 : `rayons` (jamais de `categorieDefaut`),
// `stockSurFiche`, `unParModele`, `budgetMs`. Ajoutées ici :
//
// `modele(texte)` : clé d'un modèle, lue sur le titre ou sur le dernier segment du lien, sans coloris ni taille. Un modèle
//   déjà en ligne n'est jamais proposé une seconde fois sous un autre coloris.
// `variantes` : 69ᵉ amendement, prix, prix barré et stock d'une MÊME variante. « fiche » : lus ensemble sur la fiche, la
//   dimension est écrite dans le titre et dans le lien. « uniformes » : la liste ne vaut que si toutes les variantes ont le
//   même prix et le même prix barré (le site n'affiche un prix barré unique que dans ce cas) ; les autres sont laissées.
// `entreesTournantes` : pages lues par tranche de `entreesParJour`, une tranche différente chaque jour.
// `pagesParJour` : liste trop longue pour une journée : la page 1, puis une tranche de pages qui change chaque jour (REPRISE-1).
// `budgetListeMs` : part du budget que la liste ne dépasse jamais, pour qu'il reste du temps aux fiches.
// `nouvellesParPassage` : nouvelles offres transmises par passage, quand chaque photo coûte un Crawl-delay entier.
// ============================================================

const MINUTE_MS = 60_000;

/** Minuscules, sans accents, mots séparés par une espace. */
const normaliser = (t) =>
  String(t ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const COLORIS = new Set(
  (
    "noir noire noirs noires blanc blanche blancs blanches gris grise grises rouge rouges bleu bleue bleus bleues vert verte verts vertes jaune jaunes " +
    "rose roses beige beiges marron marrons orange violet violette mauve lilas turquoise kaki khaki bordeaux anthracite marine creme ivoire argent argente argentee " +
    "dore doree metal inox chrome menthe mint clair claire fonce foncee"
  ).split(" ")
);

/** Titre ou lien sans ses coloris : deux coloris d'un produit donnent la même clé. */
export const sansColoris = (texte) =>
  normaliser(texte)
    .split(" ")
    .filter((m) => m !== "et" && !COLORIS.has(m))
    .join(" ");

/** De'Longhi : la référence sans son code couleur (« EC685.BK », « ec685-r » → « ec685 » ; « ECAM220.21.B » → « ecam220 21 »), à défaut le texte sans coloris. */
export function modeleDelonghi(texte) {
  const m = /\b([a-z]{2,4}\d{2,})(?: (\d{2,3})\b)?/.exec(normaliser(texte));
  return m ? [m[1], m[2]].filter(Boolean).join(" ") : sansColoris(texte);
}

/** Clé d'un modèle d'après le lien : dernier segment, sans numéro PrestaShop, sans extension ni paramètre. */
export function modeleDuLien(cfg, lien) {
  let segment = new URL(lien).pathname.split("/").filter(Boolean).at(-1) ?? "";
  try {
    segment = decodeURIComponent(segment);
  } catch {
    // segment mal encodé : gardé tel quel
  }
  return (cfg.modele ?? normaliser)(segment.replace(/\.html$/, "").replace(cfg.methode === "puma" ? /^\d+-/ : /^$/, ""));
}

const ENFANTS = "Enfants & Jouets";

export const SOURCES_SRC8 = {
  delonghi: {
    nom: "De'Longhi",
    methode: "shopify",
    domaine: "www.delonghi.ma",
    budgetMs: 1 * MINUTE_MS,
    unParModele: true,
    modele: modeleDelonghi,
    rayons: [
      [/^(machines?|bouilloires?|grille pain|moulins?|cafetieres?|accessoires?|entretien)\b/, "Électroménager"],
      [/^cafe\b/, "Alimentaire"],
    ],
  },
  puma: {
    nom: "Puma",
    methode: "puma",
    domaine: "ma.puma.com",
    budgetMs: 5 * MINUTE_MS,
    entrees: ["https://ma.puma.com/309-femme", "https://ma.puma.com/310-homme", "https://ma.puma.com/311-enfant", "https://ma.puma.com/290-promos"],
    stockSurFiche: true,
    unParModele: true,
    modele: sansColoris,
    rayons: [
      [/\b(ballons?|equipements?|gants)\b/, "Sport"],
      [
        /\b(vetements?|sneakers?|chaussures?|hyrox|running|football|training|fitness|padel|basketball|motorsport|sports?|t7|equipe|pantalons?|t shirts?|hauts?|hoodies?|sweatshirts?|survetements?|shorts?|vestes?|leggings?|brassieres?|robes?|jupes?|sandales?|tongs?|accessoires?|casquettes?|bonnets?|sacs?|promo|suede|speedcat|femme|homme|enfant|filles?|garcons?)\b/,
        "Mode",
      ],
    ],
  },
  dolidol: {
    nom: "Dolidol",
    methode: "woo",
    domaine: "dolidol.ma",
    budgetMs: 2 * MINUTE_MS,
    stockSurFiche: true,
    variantes: "fiche",
    modele: sansColoris,
    rayons: [[/\b(matelas|oreillers?|sommiers?|tetes? de lit|banquettes?|salons?|surmatelas|linge|couettes?|protege|lits?|canapes?|mousses?)\b/, "Maison"]],
  },
  "king-jouet": {
    nom: "King Jouet",
    methode: "woohtml",
    domaine: "king-jouet.ma",
    // Site lent : 12,6 s par page le 29/12/2026, 71 pages. 18 pages prennent 4 minutes, le reste va aux fiches (REPRISE-1).
    budgetMs: 15 * MINUTE_MS,
    budgetListeMs: 6 * MINUTE_MS,
    pagesParJour: 17,
    entrees: ["https://king-jouet.ma/etiquette-produit/produits-en-promotion/"],
    stockSurFiche: true,
    unParModele: true,
    modele: sansColoris,
    carte: { titre: ".product-title, .woocommerce-loop-product__title, h2, h3", lien: "a.product-images, a[href*='/categories/']" },
    // Magasin de jouets et de puériculture : tous ses rayons sont dans la même catégorie. « Non classé » reste visible.
    rayons: [[/\b(jeux|jouets?|poupees?|peluches?|deguisements?|vehicules?|circuits?|univers bebe|transport|repas|sommeil|velos?|tricycles?|plein air|loisirs?|puzzles?|eveils?|constructions?|figurines?|puericulture|bain|naissance)\b/, ENFANTS]],
  },
  gobebe: {
    nom: "Gobébé",
    methode: "woo",
    domaine: "gobebe.ma",
    budgetMs: 2 * MINUTE_MS,
    // Une photo par nouvelle offre, à deux secondes d'écart (apps/pipeline/robots.mjs) : 60 par passage, le reste les jours suivants.
    nouvellesParPassage: 60,
    unParModele: true,
    variantes: "uniformes",
    modele: sansColoris,
    rayons: [
      [
        /\b(bebes?|vetements?|allaitement|eveil|jouets?|sommeil|ensembles?|hygiene|biberons?|poussettes?|grenouilleres?|sucettes?|repas|cododos?|sieges?|bain|bodies|tire lait|couvertures?|matelas|couches?|bonnets?|transats?|balancelles?|draps?|coffrets?|puzzles?|langer|emmaillotage|trottinettes?|chaises? hautes?|babyphones?|tapis|poupees?|youpala|trotteurs?|tricycles?|pots?|porte bebe|coussins?|sterilisateurs?|hochets?|couffins?|peluches?|parcs?|velos?|fixation|groupe|sorties?|plein air|vehicules?|lingettes?|bavoirs?|parapharmacie)\b/,
        ENFANTS,
      ],
    ],
  },
  // Crawl-delay de 60 s, photos comprises : son propre job. robots.txt, 5 pages de liste puis 7 photos au plus, soit 13 minutes.
  skechers: {
    nom: "Skechers",
    methode: "woohtml",
    domaine: "skechers.ma",
    budgetMs: 6 * MINUTE_MS,
    entrees: ["https://skechers.ma/promotions/"],
    entreesTournantes: [
      "https://skechers.ma/nouveautes/",
      "https://skechers.ma/categorie/femmes/",
      "https://skechers.ma/categorie/hommes/",
      "https://skechers.ma/categorie/filles/",
      "https://skechers.ma/categorie/garcons/",
      "https://skechers.ma/categorie/accessoires/",
      "https://skechers.ma/categorie/femmes/go-walk-womens-femmes/",
      "https://skechers.ma/categorie/hommes/performance-mens-hommes/",
      "https://skechers.ma/categorie/hommes/prix-promotionnel-hommes/",
      "https://skechers.ma/categorie/femmes/prix-promotionnel/",
      "https://skechers.ma/femmes/",
      "https://skechers.ma/hommes/",
    ],
    entreesParJour: 4,
    nouvellesParPassage: 7,
    unParModele: true,
    modele: sansColoris,
    carte: { titre: "[itemprop=name]", lien: "a.product-category" },
    // Marque de chaussures : ses rayons sont des noms de gammes, tous en Mode.
    rayons: [[/./, "Mode"]],
  },
};

export const SLUGS_SRC8 = Object.keys(SOURCES_SRC8);

/**
 * Dernière page annoncée par la pagination de la page 1 : le plus grand numéro de ses liens « <entrée>page/N/ », hors
 * « suivant ». 1 si elle n'a aucun de ces liens ; null si elle n'a que « suivant » : le nombre de pages est alors inconnu.
 */
export function dernierePageAnnoncee(html, entree) {
  const debut = new URL(entree).pathname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lien = new RegExp(`href=["'][^"']*${debut}page/(\\d+)/?["'?#]`);
  const liens = [...String(html).matchAll(/<(?:a|link)\b[^>]*>/gi)].map(([balise]) => ({ n: Number(lien.exec(balise)?.[1] ?? 0), suivant: /class=["'][^"']*\bnext\b|rel=["']next/i.test(balise) })).filter((l) => l.n > 0);
  if (liens.length === 0) return 1;
  const numeros = liens.filter((l) => !l.suivant).map((l) => l.n);
  return numeros.length ? Math.max(...numeros) : null;
}

/** Pages 2 à `total` à lire aujourd'hui : une tranche de `parJour`, décalée chaque jour ; toutes passent en `tranches` jours. */
export function pagesDuJour({ total, parJour, jour }) {
  const tranches = Math.max(1, Math.ceil((total - 1) / parJour));
  const rang = jour % tranches;
  const debut = 2 + rang * parJour;
  return { tranches, rang, pages: Array.from({ length: Math.max(0, Math.min(parJour, total - debut + 1)) }, (_, i) => debut + i) };
}

/** Pages à lire aujourd'hui : les fixes, puis une tranche des tournantes, décalée chaque jour. */
export function entreesDuJour(cfg, jour) {
  const tournantes = cfg.entreesTournantes ?? [];
  const n = cfg.entreesParJour ?? tournantes.length;
  if (tournantes.length === 0) return cfg.entrees;
  const tranches = Math.ceil(tournantes.length / n);
  const debut = (jour % tranches) * n;
  return [...cfg.entrees, ...tournantes.slice(debut, debut + n)];
}
