// ============================================================
// FIDWASTAFID — Catégorie d'origine chez l'enseigne → catégorie Fidwastafid
// (lot CLS-1)
//
// SOURCE UNIQUE. Appliquée quand les mots-clés du titre ne donnent rien
// (categoriser.mjs). Clés déjà normalisées par normaliserOrigine : sans casse,
// accents ni ponctuation, sans numéro final. Un rayon Bringo
// (« boites-alimentaires-28 ») et son libellé (« Boîtes alimentaires »)
// donnent donc la même clé.
//
// null : origine connue, sans catégorie dans l'enum ; le deal reste « Autre »
// et n'est pas signalé. Origine absente : signalée dans le log du run.
// Un libellé qui mélange deux familles n'a rien à faire ici (« Petit déjeuner »
// est à la fois de l'épicerie et du petit électroménager chez Bringo). De même « Monde bébé » (compotes et bains), « Piscine
// et spa », « Librairie, jouets », « Sac à dos, trousses », « Soins hydratants » (bébé et adulte), « Préparation culinaire ».
// ============================================================

export function normaliserOrigine(libelle) {
  return String(libelle ?? "")
    .replace(/&amp;/gi, "&")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/ \d+$/, "");
}

const vers = (categorie, libelles) => Object.fromEntries(libelles.map((l) => [normaliserOrigine(l), categorie]));

export const CATEGORIES_ORIGINE = {
  // `primaryCategory` de l'API carrefour.ma (relevé du 01/12/2026).
  carrefour: {
    ...vers("Alimentaire", ["SURGELE", "EPICERIE", "CREMERIE", "LIQUIDE", "FROMAGERIE", "BISCUITERIE", "CHARCUTERIE"]),
    ...vers("Maison", ["ENTRETIEN", "MAISON"]),
    ...vers("Beauté", ["BEAUTE-SANTE"]),
    ...vers("Électroménager", ["PEM", "GEM"]), // petit et gros électroménager
    ...vers("High-Tech", ["Image et son"]),
    ...vers("Fournitures scolaires", ["FOURNITURES SCOLAIRES"]),
  },
  // Rayons Bringo (slug ou fil d'Ariane de la fiche).
  bringo: {
    ...vers("Maison", [
      // Noël
      "ambiance-cadeaux-de-fete",
      "boules-eclats-de-noel",
      "guirlandes-couronnes-festives",
      "parures-accessoires-du-sapin",
      "lumieres-scintillantes",
      "sapins-enchantes",
      "cadeaux-looks-de-fete",
      "personnages-deco-de-noel",
      "la-magie-des-fetes",
      "guirlandes-lumieres",
      "sapins-parures-de-fete",
      "magie-dhiver",
      // Salle de bain et linge
      "accessoires-salle-de-bain",
      "serviettes-gants",
      "draps-peignoirs",
      "draps-couettes",
      "oreillers-parures-de-lit",
      "linge-de-maison",
      "linge-de-lit",
      "textiles-de-bain",
      // Cuisine et table
      "glacieres-conteneurs-isothermes",
      "boites-alimentaires",
      "verrerie",
      "vaisselle",
      "vaisselle-jetable",
      "art-de-table",
      "couverts-menageres",
      "ustensiles-de-cuisine",
      "ma-cuisine",
      // Entretien et décoration
      "lessives-liquide",
      "lessives-poudre",
      "lessives-tablettes",
      "lessives-soin-du-linge",
      "produits-nettoyants",
      "sacs-poubelles",
      "decoration",
      "accessoires-de-maison",
      // Relevés dans toutes les archives du 27/11 au 27/12/2026 (OFFRES-1)
      "sacs-de-courses", // sacs en tissu, cabas, sacs pliables
      "sacs-de-congelation",
      "kasa-by-carrefour",
      "lingettes-plumeaux",
      "pates-lavantes",
      "soin-du-linge", // étendoirs, pinces
    ]),
    ...vers("Beauté", [
      "deodorants-hommes",
      "deodorants-femmes",
      "cremes-gels-tout-usage",
      "masques-huiles",
      "mousse-gel-a-raser",
      "soins-des-levres",
      "soins-du-corps",
      "soins-du-visage",
      "visage-lumineux",
      "soins-capillaires",
      "soins-des-cheveux",
      "coloration-des-cheveux",
      "eaux-de-cologne-parfums",
      "laits-corporels",
      "laits-huiles-bains-moussants",
      "savon-liquide",
      "rasoirs", // jetables et à lames ; les électriques ont leur rayon
      "serviettes-hygieniques", // hygiène, comme « HYGIÈNE & BEAUTÉ » d'Aswak
      "proteges-slips",
    ]),
    ...vers("Électroménager", ["appareils-de-coiffure", "seche-cheveux", "lisseurs-brosses-fers-a-boucler", "fer-a-repasser-defroisseurs", "pese-personne", "tondeuses-rasoirs-electriques", "cafetieres-moulins-a-cafe", "presse-agrumes"]),
    ...vers("Alimentaire", [
      "gateaux-tartes", "eaux-gazeuses", "mexicain", "emmental-comte-gouda", "fromages-a-la-coupe", "poulet", "produits-festifs",
      "coffrets-et-calendriers-de-lavent", "delices-glaces", "patisserie", "patisseries-surgeles", "viennoiseries-brioches", "pains-baguettes", "muesli-granola",
      "dinde", "mortadelle-saucisson", "salami-chorizo-pastrami", "mon-marche", "poissonnerie", "poisson-emballe", "poisson-fruits-de-mer-au-kg", "poissons-fruits-de-mer-surgeles", "traiteur-de-la-mer",
      "fromages", "fromage-fondu-en-portions", "raclette-fondue", "produits-laitiers-oeufs", "oeufs",
      "legumes", "legumes-condimentaires", "legumes-prepares", "salades-herbes", "surgele",
      "pates", "pates-riz-feculents", "pates-riz-feculents-en-vrac", "riz-risotto",
      "olives-condiments", "pulpes-coulis-concentres-de-tomates", "sauces", "sauces-chaudes", "sauces-froides", "saveurs-du-monde", "sel", "sel-epices-bouillons", "vinaigres-condiments", "vinaigres-jus-de-citron",
      "jus-dorange-agrumes", "pur-jus", "sodas-aux-fruits", "soif-de-fraicheur", "thes-glaces",
    ]),
    ...vers("Mode", ["bagagerie", "pulls", "pyjamas", "sous-vetement-chaussettes", "t-shirt", "vetements-enfants", "vetements-femme", "vetements-homme"]),
    ...vers("Enfants & Jouets", [
      "pampers", "dodot", "puericultures", "vetements-accessoires-bebe", // couches, puériculture
      "jouets-filles", "jouets-garcons", "peluches",
      "zoko-exclusive", // marque de jouets : les 20 titres lus en sont
    ]),
    ...vers("Fournitures scolaires", ["papeterie"]),
    ...vers("Bricolage & Jardin", ["piles-alcalines"]), // comme « AUTO, BRICO » / « PILES » d'Aswak
    // Pas de catégorie « Animaux » dans l'enum.
    ...vers(null, ["accessoires-pour-chiens", "accessoires-pour-chats", "chiens", "chats", "animaux"]),
  },
  // `categories[].name` de la Store API WooCommerce.
  aswakassalam: {
    ...vers("Fournitures scolaires", ["FOURNITURES SCOLAIRES"]),
    ...vers("Bricolage & Jardin", ["AUTO, BRICO", "PILES"]),
    ...vers("Électroménager", [
      "PETIT ÉLECTROMÉNAGER",
      "GROS ÉLECTROMÉNAGER",
      "PACK ÉLECTROMÉNAGER",
      "FROID",
      "LAVAGE - SÉCHAGE",
      "CUISSON",
      "CUISSON CONVIVIALE",
      "PREPARATION ALIMENTS",
      "CHAUFFAGE & CLIMATISATION",
      "TRAITEMENT DU LINGE",
      "ENTRETIEN DU SOL", // aspirateurs
    ]),
    ...vers("High-Tech", ["MULTIMÉDIA", "IMAGE", "SON", "SMARTPHONES & TABLETTES"]),
    ...vers("Beauté", ["HYGIÈNE & BEAUTÉ", "BEAUTÉ", "BEAUTÉ & HYGIÈNE"]),
    ...vers("Sport", ["SPORT"]),
    ...vers("Maison", ["ART DE LA TABLE", "MAISON & CUISINE", "ENTRETIEN", "LESSIVE & SOIN DU LINGE", "PRODUITS NETTOYANTS", "ACCESSOIRES DE MÉNAGE", "MATELAS"]),
    ...vers("Alimentaire", [
      "BISCUITERIE & CONFISERIE",
      "APÉRITIFS & CHIPS",
      "BOISSONS CHAUDES",
      "BISCUIT, AIDE À LA PÂTISSERIE, DESSERT À PRÉPARER",
      "BOISSON GAZEUSE & SODA",
      "BOISSONS",
      "BOISSON DE FRUITS OU DE LÉGUMES",
      "ÉPICERIE",
      "HUILES, SAUCES & CONDIMENTS",
      "BEURRE & MARGARINE",
      "CRÈMERIE",
      "LAIT & BOISSON VÉGÉTALE",
      "CONSERVES",
      "FROMAGE",
      "YAOURT, DESSERT & COMPOTE",
      "CRÈMES & AIDES CULINAIRES",
      "PETIT DÉJEUNER",
      "EAU",
    ]),
    // Ambigus ou sans équivalent : jamais devinés.
    ...vers(null, ["ANIMALERIE"]),
  },
  // `subCategory.subCategoryName` de l'API Biougnach (lot SRC-HT-1, relevé du 05/12/2026).
  // Sous-rayons lus : voir SOUS_RAYONS de scraper-biougnach.mjs.
  biougnach: {
    ...vers("High-Tech", [
      "TV",
      "GSM",
      "TABLETTE",
      "SMART WATCH",
      "CHARGEUR & ALIMENTATION",
      "CASQUE & ECOUTEUR",
      "PC PORTABLE",
      "PC BUREAU",
      "IMPRIMANTE",
      "SOURIS",
      "CLAVIER",
      "STOCKAGE",
    ]),
    ...vers("Gaming", ["CONSOL"]),
    ...vers("Électroménager", [
      // Gros électroménager
      "PLAQUE DE CUISSON",
      "CUISINIERE",
      "FOUR",
      "HOTTE ASPIRANTE",
      "COMBINE",
      "CONGELATEUR",
      "REFRIGERATEUR",
      "SECHE-LINGE",
      "LAVE-VAISSELLES",
      "MACHINE A LAVER",
      // Confort maison, soin du linge, beauté
      "CLIMATISEUR",
      "VENTILATEUR",
      "CHAUFFE-EAU",
      "CHAUFFAGE",
      "ASPIRATEUR",
      "FER A REPASSER",
      "DEFROISSEUR",
      "SECHE CHEVEUX",
      "LISSEUR ET FER A CHEVEUX",
      "RASOIR & TENDEUSE",
      // Petit électroménager
      "PRESSE AGRUME",
      "TOASTER",
      "EXTRACTEUR",
      "CENTRIFIGEUSE",
      "BLENDER & MOULINETTE",
      "CAFETIERE",
      "BOUILLOIR",
      "FRITEUSE",
      "RECHAUD",
      "POP CORN",
      "BARBECCUE",
      "PETRIN",
      "PANINI CROQUE CREPIERE",
      "MIXEUR PLENGEANT",
      "BATTEUR",
      "MICRO-ONDES",
      "MINI FOUR",
      "HACHOIR",
      "MINI HACHOIR",
      "ROBOT",
      "MOULIN",
      "CUISEUR A VAPEUR",
    ]),
  },
};

const table = (source) => CATEGORIES_ORIGINE[source === "bringo-casablanca" ? "bringo" : source] ?? {};

/**
 * Catégorie des origines, ou null. Origines qui se contredisent (Aswak : « HYGIÈNE
 * & BEAUTÉ » et « PETIT ÉLECTROMÉNAGER ») : null, le motif du rayon tranche.
 */
export function categorieOrigine(source, origines) {
  const t = table(source);
  const trouvees = new Set(origines.map((o) => t[normaliserOrigine(o)]).filter(Boolean));
  return trouvees.size === 1 ? [...trouvees][0] : null;
}

/** Séparateur des origines multiples dans `deals.rayon`. */
export const SEPARATEUR_ORIGINES = " | ";

/**
 * Libellé à signaler pour un deal resté « Autre », ou null si l'une de ses
 * origines est connue de la table (y compris « sans catégorie »).
 */
export function origineASignaler(source, rayon) {
  const origines = (rayon ?? "").split(SEPARATEUR_ORIGINES).filter(Boolean);
  if (origines.length === 0) return "(sans origine)";
  return origines.some((o) => normaliserOrigine(o) in table(source)) ? null : origines.join(SEPARATEUR_ORIGINES);
}

/** Ligne du log pour un « Autre » inséré : titre, source et libellé d'origine. */
export function ligneAutre(source, { titre, rayon }) {
  const origine = (rayon ?? "").trim() || "(sans origine)";
  return `   - ${titre} — ${source}, origine « ${origine} »`;
}

/** [{ source, libelle, nombre }] des « Autre » à signaler, par nombre décroissant. */
export function compterOrigines(deals) {
  const comptes = new Map();
  for (const { source, rayon } of deals) {
    const libelle = origineASignaler(source, rayon);
    if (libelle === null) continue;
    const cle = `${source}\u0000${libelle}`;
    comptes.set(cle, { source, libelle, nombre: (comptes.get(cle)?.nombre ?? 0) + 1 });
  }
  return [...comptes.values()].sort((a, b) => b.nombre - a.nombre);
}

export const SEUIL_RESUME_AUTRE = 10;

/** Ligne du résumé Discord du dimanche, ou null si le total ne dépasse pas 10. */
export function messageOrigines(comptes) {
  const total = comptes.reduce((n, c) => n + c.nombre, 0);
  if (total <= SEUIL_RESUME_AUTRE) return null;
  const detail = comptes.slice(0, 15).map((c) => `${c.libelle} (${c.source}) ${c.nombre}`);
  return `🗂️ « Autre » sur 7 jours, origine absente de la table : ${total}. ${detail.join(" ; ")}`.slice(0, 1000);
}
