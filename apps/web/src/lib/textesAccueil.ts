/**
 * Textes de la bande défilante et du bloc d'accueil (TEXTES-1, CONTRAT-V1, amendement 79) : chaque message est entièrement en
 * français ou entièrement en arabe. Validés mot pour mot par Kamel le 30/12/2026 : ne rien y changer sans son accord.
 * Recopiés dans tests/textesAccueil.tsx, qui échoue au moindre écart.
 */
export type Langue = "fr" | "ar";

export const MESSAGES_BANDE: readonly { langue: Langue; texte: string }[] = [
  { langue: "fr", texte: "Un bon plan repéré ? Partage-le." },
  { langue: "ar", texte: "لقيتي شي هميزة؟ ما تخليهاش ليك بوحدك" },
  { langue: "fr", texte: "Le prix, le magasin, la ville : c'est tout ce qu'il faut." },
  { langue: "ar", texte: "شاركها مع الناس: الثمن، المحل والمدينة" },
  { langue: "fr", texte: "Vote : les meilleurs bons plans remontent." },
  { langue: "ar", texte: "صوّت، واللي مزيانة كتطلع الفوق" },
  { langue: "fr", texte: "Partage, et fais profiter les autres." },
  { langue: "ar", texte: "فيد الناس واستفيد معاهم" },
];

export interface TextesFace {
  titre: string;
  /** Seconde ligne du titre, en couleur accent. */
  titreAccent: string;
  sousTitre: string;
  etapes: readonly { titre: string; texte: string }[];
}

export const FACES: Record<Langue, TextesFace> = {
  fr: {
    titre: "Les meilleurs bons plans du Maroc,",
    titreAccent: "du nouveau chaque jour",
    sousTitre: "Partage les tiens, profite de ceux des autres.",
    etapes: [
      {
        titre: "Tu repères un bon plan",
        texte: "En magasin ou en ligne. S'il t'a fait économiser, il peut servir à d'autres.",
      },
      {
        titre: "Tu le partages",
        texte: "Le prix, le magasin, la ville : c'est tout ce qu'il faut. On vérifie, puis on publie.",
      },
      {
        titre: "La communauté vote",
        texte: "Flèche vers le haut si ça vaut le coup, vers le bas sinon. Les mieux notés remontent.",
      },
    ],
  },
  ar: {
    titre: "أحسن العروض فالمغرب،",
    titreAccent: "كل نهار كاين الجديد",
    sousTitre: "فيد الناس واستفيد معاهم",
    etapes: [
      {
        titre: "لقيتي شي هميزة؟",
        texte: "فالمحل ولا فالأنترنت. إلا وفّرتي فيها، حتى غيرك يقدر يوفّر.",
      },
      {
        titre: "شاركها مع الناس",
        texte: "الثمن، المحل والمدينة. كنتأكدو منها ومن بعد كننشروها.",
      },
      {
        titre: "الناس كتصوّت",
        texte: "«ربح» إلا كانت كتستاهل، «خسارة» إلا ما كانتش. اللي عجبات الناس كتطلع الفوق.",
      },
    ],
  },
};

/** Bouton du bloc : il porte le nom de l'autre langue. */
export const BOUTON_LANGUE: Record<Langue, string> = { fr: "العربية", ar: "Français" };
