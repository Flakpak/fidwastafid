import type { Categorie } from "@fidwastafid/schemas";

/**
 * Textes des pages hub (lot SEO-3, CONTRAT-V1 §3 vingt-deuxième amendement).
 * Contenu éditorial définitif, fourni par Kamel : à modifier ici seulement,
 * jamais généré.
 *
 * `darija` : bloc rendu dans un élément `lang="ar-MA" dir="rtl"` sous le H1
 * (règle de langue de l'amendement). `null` = pas de bloc.
 */

export interface HubCategorie {
  slug: string;
  categorie: Categorie;
  h1: string;
  intro: string;
  darija: string | null;
}

export const HUBS_CATEGORIES: readonly HubCategorie[] = [
  {
    slug: "maison",
    categorie: "Maison",
    h1: "Promos maison au Maroc",
    intro:
      "Vaisselle, rangement, linge, produits d'entretien : les réductions repérées chez les enseignes au Maroc, triées par remise. Chaque offre affiche le prix d'origine indiqué par l'enseigne.",
    darija: "عروض الدار فالمغرب: الأواني (الماعن)، الديكور والزرابي",
  },
  {
    slug: "electromenager",
    categorie: "Électroménager",
    h1: "Promos électroménager au Maroc",
    intro:
      "Machine à laver, réfrigérateur, four, robot de cuisine, chauffage : les promotions électroménager en cours au Maroc, avec le prix d'origine et la remise.",
    darija: "عروض الثلاجة (التلاجة) والغسالة (ماكينة الصابون) والفران فالمغرب",
  },
  {
    slug: "mode",
    categorie: "Mode",
    h1: "Promos mode au Maroc",
    intro:
      "Vêtements, chaussures et accessoires en promotion chez les enseignes présentes au Maroc. La date de fin est indiquée quand l'enseigne la communique.",
    darija: "عروض الملابس (الحوايج) والأحذية (الصبابط) فالمغرب",
  },
  {
    slug: "sport",
    categorie: "Sport",
    h1: "Promos sport au Maroc",
    intro:
      "Fitness, camping, natation, vélo d'appartement : les bons plans sport repérés au Maroc, de la plus forte à la plus faible remise.",
    darija: "عروض الرياضة والتخييم فالمغرب",
  },
  {
    slug: "high-tech",
    categorie: "High-Tech",
    h1: "Promos high-tech au Maroc",
    intro:
      "Téléviseurs, écouteurs, enceintes et accessoires en promotion au Maroc. Un même produit revient souvent à des prix différents d'une enseigne à l'autre : comparez avant d'acheter.",
    darija: "عروض التلفاز (التلفزة) والسماعات فالمغرب",
  },
  {
    slug: "beaute",
    categorie: "Beauté",
    h1: "Promos beauté au Maroc",
    intro:
      "Soins du visage, protection solaire, parfums et hygiène : les réductions beauté et parapharmacie disponibles au Maroc.",
    darija: "عروض الكريم والعطر (الريحة) والمكياج فالمغرب",
  },
  {
    slug: "fournitures-scolaires",
    categorie: "Fournitures scolaires",
    h1: "Fournitures scolaires en promo au Maroc",
    intro:
      "Crayons, trousses, cahiers et petit matériel de bureau en promotion au Maroc, utiles toute l'année et indispensables à la rentrée.",
    darija: "عروض الأدوات المدرسية فالمغرب",
  },
  {
    slug: "bricolage-jardin",
    categorie: "Bricolage & Jardin",
    h1: "Promos bricolage et jardin au Maroc",
    intro: "Outillage, compresseurs, barbecue et équipement de jardin : les promotions bricolage repérées au Maroc.",
    darija: "عروض البريكولاج والجردة فالمغرب",
  },
  {
    slug: "enfants-jouets",
    categorie: "Enfants & Jouets",
    h1: "Promos jouets et enfants au Maroc",
    intro: "Jouets, jeux d'éveil et équipement pour enfants en promotion au Maroc.",
    darija: null,
  },
  {
    slug: "telephonie-internet",
    categorie: "Téléphonie & Internet",
    h1: "Promos téléphonie au Maroc",
    intro: "Smartphones, forfaits et offres internet en promotion au Maroc.",
    darija: null,
  },
  {
    slug: "alimentaire",
    categorie: "Alimentaire",
    h1: "Promos alimentaires au Maroc",
    intro: "Épicerie, boissons et produits du quotidien en promotion dans les supermarchés marocains.",
    darija: null,
  },
  {
    slug: "gaming",
    categorie: "Gaming",
    h1: "Promos gaming au Maroc",
    intro: "Consoles, jeux et accessoires gaming en promotion au Maroc.",
    darija: null,
  },
  {
    slug: "voyages",
    categorie: "Voyages",
    h1: "Promos voyages au Maroc",
    intro: "Billets, séjours et offres de voyage au départ ou à destination du Maroc.",
    darija: null,
  },
];

export type SlugEvenement = "black-friday" | "ramadan" | "aid" | "rentree" | "soldes-ete" | "soldes-hiver";

/** Une édition datée d'un événement. Dates au jour de Casablanca, AAAA-MM-JJ. */
export interface EditionEvenement {
  debut: string;
  /** null : édition constatée chez les enseignes, dont la fin n'est pas connue ; aucune date n'est alors affichée. */
  fin: string | null;
  jourJ: string | null;
  darija: string | null;
  /** Affiché sous l'intro quand l'édition compte moins de SEUIL_INDEXATION_CATEGORIE deals ; null = pas de phrase. */
  messagePeuDeDeals: string | null;
  /** Édition ouverte et fermée automatiquement (amendement 63), lue en base : jamais écrite dans ce fichier. */
  automatique?: {
    /** Année de l'édition (« Soldes d'hiver 2027 » peuvent commencer fin décembre 2026). */
    annee: number;
    fermee: boolean;
    /** Dernier jour possible, jamais affiché. */
    finFenetre: string;
  };
}

/** Jour J affiché au calendrier (trente-quatrième amendement). N'ouvre ni édition, ni page indexable. */
export interface JourJ {
  /** Nom propre à cette date ; absent = nom de l'événement. */
  nom?: string;
  date: string;
  /** Date lunaire : affichée « vers le ». */
  lunaire: boolean;
}

export interface HubEvenement {
  slug: SlugEvenement;
  nom: string;
  /** Éditions configurées, constatées chez les enseignes. Vide = aucune édition. */
  editions: readonly EditionEvenement[];
  /** Vide = aucune date connue : absent du calendrier. */
  joursJ: readonly JourJ[];
  /** Textes propres à l'événement ; null = textes génériques et page en noindex (amendement 54). Années calculées dans lib/hubs.ts. */
  textes: TextesEvenement | null;
  /**
   * Fin habituelle (MM-JJ), sans édition déclarée : sert au seul calcul de l'année de la prochaine
   * édition. Jamais affichée, ni au calendrier, ni comme date d'édition.
   */
  finHabituelle?: string;
  /** Le titre principal (H1) est le titre validé, et non le nom de l'événement (soldes d'hiver, lot EV-PAGES). */
  titreEnH1?: boolean;
  /** Offres rattachées (amendement 63) : badge des cartes et titre du bloc des enseignes ; absent = éléments masqués. */
  rattachement?: { badge: string; titreEnseignes: string };
  /** Questions fréquentes propres à l'événement, sous la liste (lot EV-CONTENU-a) ; null = pas de bloc. */
  faq: readonly QuestionFrequente[] | null;
}

export interface QuestionFrequente {
  question: string;
  reponse: string;
}

/** Titre du bloc de questions fréquentes (validé le 16/12/2026). */
export const TITRE_BLOC_FAQ = "Questions fréquentes";

/** Textes validés mot pour mot par Kamel le 16/12/2026. */
const FAQ_SOLDES_HIVER: readonly QuestionFrequente[] = [
  {
    question: "Quand commencent les soldes d'hiver au Maroc ?",
    reponse:
      "Il n'y a pas de date officielle au Maroc : chaque enseigne fixe la sienne. Les soldes d'hiver commencent en général début janvier, juste après les fêtes de fin d'année.",
  },
  {
    question: "Quelles enseignes font les soldes d'hiver ?",
    reponse:
      "Il n'y a pas de liste officielle : chaque enseigne décide de faire des soldes ou non. Quand une enseigne présente une offre comme soldes, elle apparaît en premier sur cette page.",
  },
  {
    question: "Les offres de cette page sont-elles toutes des soldes ?",
    reponse:
      "Non. Quand des enseignes annoncent des offres comme soldes, elles apparaissent en premier. Les autres bons plans du moment complètent la page ; ils ne sont pas présentés comme des soldes.",
  },
  {
    question: "D'où viennent les prix ?",
    reponse:
      "Chaque offre affiche le prix d'origine indiqué par l'enseigne et la remise. Les prix sont relevés chaque jour sur le site de l'enseigne.",
  },
];

/** Titres des deux blocs d'une page événement (amendement 54, validés le 16/12/2026). */
export const TITRE_BLOC_ANNONCES = "Offres annoncées par les enseignes";
export const TITRE_BLOC_AUTRES = "Autres bons plans du moment";

/** `titre` sert de title et de H1 ; `intro` de meta description et d'intro visible (lot EV-0). */
export interface TextesEvenement {
  enSaison: { titre: (annee: number) => string; intro: string };
  horsSaison: { titre: string | ((anneeProchaine: number) => string); intro: (anneeProchaine: number) => string };
}

/** Intro de toute page événement hors de la fenêtre d'une édition. */
export const INTRO_HORS_SAISON =
  "La prochaine édition arrive bientôt. En attendant, voici les meilleures promotions du moment.";

export function h1HorsSaison(nom: string): string {
  return `Bons plans ${nom} au Maroc`;
}

export const HUBS_EVENEMENTS: readonly HubEvenement[] = [
  {
    slug: "black-friday",
    nom: "Black Friday",
    joursJ: [{ date: "2027-11-26", lunaire: false }],
    editions: [
      {
        debut: "2026-11-01",
        fin: "2026-11-30",
        jourJ: "2026-11-27",
        messagePeuDeDeals: "Les offres arrivent au fil du mois : revenez avant le 27 novembre.",
        darija: "بلاك فرايدي فالمغرب: عروض نونبر",
      },
    ],
    faq: null,
    textes: {
      enSaison: {
        titre: (annee) => `Black Friday Maroc ${annee} : les meilleures promos`,
        intro:
          "Maison, électroménager, high-tech, mode : les offres Black Friday repérées chez les enseignes au Maroc, mises à jour chaque jour.",
      },
      horsSaison: {
        titre: "Black Friday Maroc",
        intro: (anneeProchaine) =>
          `Le prochain Black Friday aura lieu fin novembre ${anneeProchaine}. En attendant, voici les meilleures promos du moment.`,
      },
    },
  },
  { slug: "ramadan", nom: "Ramadan", editions: [], joursJ: [{ date: "2027-02-08", lunaire: true }], textes: null, faq: null },
  {
    slug: "aid",
    nom: "Aïd",
    editions: [],
    joursJ: [
      { nom: "Aïd el-Fitr", date: "2027-03-09", lunaire: true },
      { nom: "Aïd al-Adha", date: "2027-05-16", lunaire: true },
    ],
    textes: null,
    faq: null,
  },
  { slug: "rentree", nom: "Rentrée", editions: [], joursJ: [], textes: null, faq: null },
  { slug: "soldes-ete", nom: "Soldes d'été", editions: [], joursJ: [], textes: null, faq: null },
  {
    slug: "soldes-hiver",
    nom: "Soldes d'hiver",
    editions: [],
    joursJ: [],
    finHabituelle: "01-31",
    titreEnH1: true,
    // Textes validés mot pour mot par Kamel le 23/12/2026.
    rattachement: { badge: "Soldes", titreEnseignes: "Enseignes qui proposent des soldes" },
    faq: FAQ_SOLDES_HIVER,
    textes: {
      enSaison: {
        titre: (annee) => `Soldes d'hiver ${annee} au Maroc : les bonnes affaires`,
        intro: "Les soldes d'hiver repérés chez les enseignes au Maroc, mis à jour chaque jour.",
      },
      horsSaison: {
        // Validé par Kamel le 29/12/2026 (SOLDES-2) : même année que dans l'introduction.
        titre: (anneeProchaine) => `Soldes d'hiver ${anneeProchaine} au Maroc`,
        intro: (anneeProchaine) =>
          `Les soldes d'hiver commencent en général début janvier ${anneeProchaine}, à des dates fixées par chaque enseigne. En attendant, voici les bons plans du moment.`,
      },
    },
  },
];
