import type { ProduitPrix } from "./prixLiens.js";
import type { IdTaille } from "../src/lib/pagesPrix.js";

/**
 * Textes des pages prix (CONTRAT-V1 amendement 66), validés mot pour mot par Kamel le 24/12/2026
 * (maquette SEO-9 et TEXTES-VALIDES.md). Aucun chiffre, aucune offre, aucune date ici : tout ce qui
 * bouge est calculé (src/lib/pagesPrix.ts). `{prix}` : prix le plus bas de la page.
 */

export interface TextesPrix {
  /** Titre et description Google. */
  titre: string;
  description: string;
  /** Dernier maillon du fil d'Ariane. */
  nom: string;
  /** Titre en morceaux, réunis par une espace : tous sauf le premier ne se coupent jamais. */
  h1: readonly string[];
  arabe: string;
  intro: string;
  illustration: string;
  tailles: Record<IdTaille, string>;
  /** Unité après la marque, sur une tuile. */
  unite: string;
  /** Bloc arabe après les tranches de prix (machine à laver). */
  blocArabe: { titre: string; offres: string; mini: string; maxi: string; devise: string; source: string } | null;
  foyers: readonly [string, string, string];
  conseils: readonly { titre: string; texte: string }[];
  guides: readonly { nom: string; href: string }[];
  questions: readonly { question: string; reponse: string }[];
  voirAussi: readonly ProduitPrix[];
}

export const FOYERS = ["1 ou 2 personnes", "3 ou 4 personnes", "5 personnes et plus"] as const;

const QUESTIONS_COMMUNES = [
  {
    question: "Le prix barré est-il fiable ?",
    reponse:
      "C'est le prix annoncé par l'enseigne. Quand nous avons assez de relevés, la fiche montre l'historique du prix : comparez avant d'acheter.",
  },
  {
    question: "Peut-on acheter sur Fidwastafid ?",
    reponse:
      "Non. Nous montrons les promos, l'achat se fait chez l'enseigne. Vérifiez chez elle le prix, le stock, la livraison et la garantie.",
  },
] as const;

const guides = (queChoisir: string, testachats: string) => [
  { nom: "Que Choisir (France)", href: `https://www.quechoisir.org/${queChoisir}` },
  { nom: "Testachats (Belgique)", href: `https://www.test-achats.be/electromenager/${testachats}/comment-choisir` },
];

export const TEXTES_PRIX: Record<ProduitPrix, TextesPrix> = {
  "air-fryer": {
    titre: "Air fryer : prix au Maroc et promos du jour",
    description:
      "Comparez les prix des air fryers en promo au Maroc : petite ou grande capacité, simple ou double bac, marques et enseignes. Prix relevés chaque jour.",
    nom: "Air fryer",
    h1: ["Prix des air fryers", "au Maroc"],
    arabe: "ثمن القلاية الهوائية (اير فراير) فالمغرب",
    intro:
      "Les air fryers, ou friteuses sans huile, en promo dans les enseignes marocaines : prix du jour, prix barré et remise.",
    illustration: "Illustration d'un air fryer ouvert, rempli de frites.",
    tailles: { petite: "Moins de 5 litres", moyenne: "5 à 6,9 litres", grande: "7 litres et plus" },
    unite: "L",
    blocArabe: null,
    foyers: ["3 à 4 litres", "5 à 6 litres", "7 litres et plus"],
    conseils: [
      { titre: "Double bac.", texte: "Pratique pour cuire deux plats en même temps." },
      { titre: "Bruit et place.", texte: "Le ventilateur s'entend : regardez le bruit annoncé et mesurez votre plan de travail." },
      { titre: "Nettoyage.", texte: "Vérifiez que le panier passe au lave-vaisselle." },
    ],
    guides: guides("guide-d-achat-air-fryer-n130986/", "airfryers"),
    questions: [
      {
        question: "Quelle capacité pour une famille ?",
        reponse:
          "Pour 4 personnes, visez 5 à 6 litres. À partir de 5 personnes, 7 litres ou plus évitent de cuire en plusieurs fois.",
      },
      {
        question: "Faut-il vraiment zéro huile ?",
        reponse:
          "Souvent, une cuillère suffit. Les aliments cuisent par air chaud, avec bien moins d'huile que dans une friteuse classique.",
      },
      ...QUESTIONS_COMMUNES,
    ],
    voirAussi: ["lave-vaisselle", "machine-a-laver"],
  },
  "lave-vaisselle": {
    titre: "Lave-vaisselle : prix au Maroc et promos du jour",
    description:
      "Comparez les prix des lave-vaisselle en promo au Maroc : 45 ou 60 cm, nombre de couverts, marques et enseignes. Prix relevés chaque jour.",
    nom: "Lave-vaisselle",
    h1: ["Prix des", "lave-vaisselle", "au Maroc"],
    arabe: "ثمن غسالة الأواني (ماكينة الماعن) فالمغرب",
    intro: "Les lave-vaisselle en promo dans les enseignes marocaines, au même endroit : prix du jour, prix barré et remise.",
    illustration: "Illustration d'un lave-vaisselle ouvert, rempli de vaisselle.",
    tailles: { petite: "12 et 13 couverts", moyenne: "14 couverts", grande: "15 couverts et plus" },
    unite: "couverts",
    blocArabe: null,
    foyers: ["9 à 10 couverts", "12 à 13 couverts", "14 couverts et plus"],
    conseils: [
      { titre: "Largeur.", texte: "45 ou 60 cm : mesurez la place avant d'acheter." },
      { titre: "Pose libre ou encastrable.", texte: "Un modèle encastrable demande une niche et une façade assortie." },
      { titre: "Eau calcaire.", texte: "Mettez du sel régénérant et réglez l'appareil selon la notice." },
    ],
    guides: guides("guide-d-achat-lave-vaisselle-n4675", "lave-vaisselle"),
    questions: [
      {
        question: "Combien de couverts pour une famille de 4 à 5 personnes ?",
        reponse:
          "En général, 12 à 14 couverts. Un couvert compte les assiettes, le verre et les services d'une personne, pas les casseroles.",
      },
      {
        question: "Peut-on y mettre un tajine ?",
        reponse:
          "Pas un tajine en terre cuite non émaillée : il absorbe l'eau et le détergent et peut se fendre. Pour les autres plats, suivez l'indication du fabricant.",
      },
      ...QUESTIONS_COMMUNES,
    ],
    voirAussi: ["air-fryer", "machine-a-laver"],
  },
  "machine-a-laver": {
    titre: "Machine à laver : prix au Maroc et promos du jour",
    description:
      "Comparez les prix des machines à laver en promo au Maroc : 7, 8, 9 ou 10 kg, hublot, top ou séchante, marques et enseignes. Prix relevés chaque jour.",
    nom: "Machine à laver",
    h1: ["Prix des machines", "à laver", "au Maroc"],
    arabe: "ثمن الغسالة (ماكينة الصابون) فالمغرب",
    intro:
      "Les lave-linge en promo dans les enseignes marocaines, y compris les modèles séchants : prix du jour, prix barré et remise.",
    illustration: "Illustration d'une machine à laver à hublot.",
    tailles: { petite: "Jusqu'à 7 kg", moyenne: "8 et 9 kg", grande: "10 kg et plus" },
    unite: "kg",
    blocArabe: {
      titre: "ثمن الغسالة (ماكينة الصابون) فالمغرب اليوم",
      offres: "عروض الغسالة اليوم:",
      mini: "أقل ثمن:",
      maxi: "أعلى ثمن:",
      devise: "درهم",
      source: "الأثمنة مأخوذة من مواقع المتاجر.",
    },
    foyers: ["6 à 7 kg", "8 à 9 kg", "10 kg et plus"],
    conseils: [
      { titre: "Essorage.", texte: "Plus il est rapide, moins il reste d'eau dans le linge." },
      { titre: "Hublot ou top.", texte: "Avec un hublot, prévoyez la place d'ouvrir la porte devant." },
      { titre: "Séchante.", texte: "Elle sèche moins de linge qu'elle n'en lave : regardez les deux chiffres." },
    ],
    guides: guides("guide-d-achat-lave-linge-n1829/", "machine-a-laver"),
    questions: [
      {
        question: "8 kg ou 10 kg : que choisir ?",
        reponse:
          "8 kg conviennent en général à 3 ou 4 personnes. Prenez 10 kg pour une famille plus nombreuse ou pour laver des couvertures.",
      },
      {
        question: "Que veut dire 10/7 kg sur une machine séchante ?",
        reponse: "Elle lave jusqu'à 10 kg mais n'en sèche que 7 à la fois.",
      },
      ...QUESTIONS_COMMUNES,
    ],
    voirAussi: ["lave-vaisselle", "air-fryer"],
  },
};
