/**
 * Textes de la page /ar (lot SEO-10 et SEO-11, CONTRAT-V1 amendement 59).
 * Validés mot pour mot par Kamel le 17/12/2026 : à modifier ici seulement,
 * jamais générés. Un texte absent n'est jamais inventé : l'élément est masqué.
 */

export const TITRE_AR = "عروض اليوم في المغرب: أفضل التخفيضات والأثمنة | فيدوستافيد";
export const DESCRIPTION_AR =
  "عروض وتخفيضات المتاجر في المغرب: ثلاجة، غسالة، تلفاز، ملابس، عطور وأواني. الثمن الحالي والثمن الأصلي ونسبة التخفيض، كل يوم.";
export const H1_AR = "عروض اليوم في المغرب";
export const PRESENTATION_AR =
  "فيدوستافيد موقع مغربي مجاني يجمع عروض وتخفيضات المتاجر في المغرب في مكان واحد. كل عرض يبين الثمن الحالي والثمن الأصلي الذي يعلنه المتجر ونسبة التخفيض.";
export const LIGNE_DARIJA_AR = "شوف الثمن، قارن، ومن بعد شري من عند المتجر.";

export const H2_EVENEMENT_AR = "عروض المناسبة";
export const H2_MEILLEURES_AR = "أفضل العروض دابا";
export const H2_RAYONS_AR = "العروض حسب القسم";
export const H2_FAQ_AR = "أسئلة شائعة";

export const FAQ_AR: readonly { question: string; reponse: string }[] = [
  { question: "هل يبيع فيدوستافيد المنتجات؟", reponse: "لا. نعرض العروض فقط، والشراء يكون مباشرة عند المتجر." },
  { question: "من أين تأتي الأثمنة؟", reponse: "نراجع الأثمنة كل يوم على مواقع المتاجر." },
  {
    question: "كيف أعرف أن التخفيض حقيقي؟",
    reponse: "بعض العروض فيها تاريخ الثمن: قارن ثمن اليوم مع الأثمنة السابقة قبل الشراء.",
  },
  { question: "هل الموقع مجاني؟", reponse: "نعم، مجاني بالكامل." },
];

/** Nom arabe de l'événement, lien vers sa page. Clé : slug, ou « aid:{nom} » pour les deux Aïd. */
export const NOMS_EVENEMENTS_AR: Readonly<Record<string, string>> = {
  "soldes-hiver": "تخفيضات الشتاء (الصولد)",
  ramadan: "عروض رمضان",
  "aid:Aïd el-Fitr": "عروض عيد الفطر",
  "aid:Aïd al-Adha": "عروض عيد الأضحى",
  "soldes-ete": "تخفيضات الصيف",
  rentree: "عروض الدخول المدرسي",
  "black-friday": "عروض بلاك فرايدي",
};

/** Lien d'accueil vers la page arabe, et retour (pied de page). */
export const LIBELLE_LIEN_AR = "العربية";
export const LIBELLE_LIEN_FR = "Français";
