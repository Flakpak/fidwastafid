// ============================================================
// FIDWASTAFID — Sources du lot SRC-6 (CONTRAT-V1 §3, 65ᵉ amendement)
//
// Decathlon (reprise), iStyle, Playstore, Le Mobilier et Mojaa. Même rôle que sourcesSrc5.mjs : le slug est
// le nom de la source ET celui de l'enseigne en base (« lemobilier » existait déjà en base : réutilisé).
//
// Catégorie : `rayons`, règle propre à chaque enseigne, lue sur le rayon du site. Il n'y a volontairement PAS de
// `categorieDefaut` : un rayon inconnu passe par les règles communes puis tombe en « Autre », donc se voit.
//
// `unParModele` : une seule offre par modèle (même titre), la plus remisée en stock, jamais une par coloris ni par taille.
//
// `stockSurFiche` : la liste ne donne pas un stock fiable, le stock est lu sur la fiche avant l'insertion.
// ============================================================

/** Bornes de la lecture des fiches : les meilleures remises, puis une tranche des suivantes qui change chaque jour. */
export const FICHES_PAR_RUN = Object.freeze({ meilleures: 100, rotation: 50 });

/**
 * Budget de lecture par source : 17 min au plus pour les cinq. Avec les 17 min mesurées pour les 18 autres (23/12/2026) et
 * une dizaine de minutes d'insertion le premier jour, le job reste sous sa limite (85 min). Budget épuisé : ce qui est lu est gardé,
 * le reste passe les jours suivants.
 */
const MINUTE_MS = 60_000;

export const SOURCES_SRC6 = {
  decathlon: {
    nom: "Decathlon",
    methode: "decathlon",
    domaine: "decathlon.ma",
    // Mono-domaine : tout le catalogue est du sport, la liste ne donne aucun rayon.
    rayons: [],
    entrees: ["https://www.decathlon.ma/5080-promotions"],
    budgetMs: 6 * MINUTE_MS,
    stockSurFiche: true,
  },
  istyle: {
    nom: "iStyle",
    methode: "shopify",
    domaine: "istyle.ma",
    budgetMs: 2 * MINUTE_MS,
    rayons: [[/^(mac|iphone|ipad|watch|airpods|homepod|apple tv|accessoires?|audio|smart home|macbook|imac)\b/, "High-Tech"]],
  },
  playstore: {
    nom: "Playstore",
    methode: "prestashop",
    domaine: "playstore.ma",
    budgetMs: 2 * MINUTE_MS,
    // /fr/promo ne porte pas toutes les baisses : l'accueil et les rayons consoles en montrent d'autres (23/12/2026).
    entrees: [
      "https://playstore.ma/fr/promo",
      "https://playstore.ma/",
      "https://playstore.ma/fr/consoles-ps5",
      "https://playstore.ma/fr/consoles-ps4",
      "https://playstore.ma/fr/console-nintendo-switch-2",
    ],
    stockSurFiche: true,
    rayons: [
      // « lite » : rayon des Nintendo Switch Lite.
      [/^lite$/, "Gaming"],
      [/\b(consoles?|jeux?|manettes?|gamer|gaming|ps[1-5]|psp|playstation|xbox|nintendo|switch|steam|wii|psn|roblox|fortnite|valorant|razer|casques?)\b/, "Gaming"],
      [/\b(telephones?|televisions?|tv|usb|carte de developpement|informatique|souris|claviers?|stockage|logiciels?|itunes)\b/, "High-Tech"],
    ],
  },
  lemobilier: {
    nom: "Le Mobilier",
    methode: "presta16",
    domaine: "lemobilier.ma",
    budgetMs: 5 * MINUTE_MS,
    // Une seule requête : la page porte toutes les promotions, le paramètre de page est sans effet (SRC-HT-2).
    entrees: ["https://lemobilier.ma/399-promotions"],
    stockSurFiche: true,
    rayons: [
      [
        /\b(canapes?|tables?|buffets?|meubles?|fauteuils?|cuisines?|armoires?|bibliotheques?|commodes?|transats?|consoles?|poufs?|assises|miroirs?|chaises?|luminaires?|tabourets?|tapis|bureaux?|outdoor|exterieur|linge|bougies?|vases?|deco|coussins?|packs? promo|lits?|matelas|rangements?|rideaux?)\b/,
        "Maison",
      ],
    ],
  },
  mojaa: {
    nom: "Mojaa",
    methode: "shopify",
    domaine: "ma.mojaa.com",
    budgetMs: 2 * MINUTE_MS,
    unParModele: true,
    rayons: [
      [
        /\b(t shirts?|baskets?|brassieres?|sacs?|ceintures?|claquettes?|chaussures?|chaussettes?|leggings?|joggings?|sabots?|sweatshirts?|sweat|sandales?|shorts?|vestes?|bonnets?|tongs?|casquettes?|trousses?|bobs?|polos?|boxers?|echarpes?|portefeuilles?|chemises?|sous vetements?|soutiens?|survetements?|porte documents|debardeurs?|mocassins?|pantalons?|jeans?|robes?|jupes?|pulls?|manteaux?|doudounes?|bottes?|bottines?|maillots?|pyjamas?|gants?|lunettes?|montres?|slips?|culottes?|espadrilles?|combinaisons?|ensembles?)\b/,
        "Mode",
      ],
    ],
  },
};

export const SLUGS_SRC6 = Object.keys(SOURCES_SRC6);

/** Rayon normalisé : minuscules, sans accents, mots séparés par une espace. */
const normaliserRayon = (t) =>
  String(t ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Catégorie d'après les rayons du site et la règle de l'enseigne, ou null si le rayon n'est pas connu. */
export function categorieParRayon(cfg, origines) {
  for (const o of origines) {
    const r = normaliserRayon(o);
    const regle = (cfg.rayons ?? []).find(([motif]) => motif.test(r));
    if (regle) return regle[1];
  }
  return null;
}
