/**
 * Pages prix (CONTRAT-V1 amendement 66) : ce que les AUTRES pages ont besoin de connaître
 * (adresse, libellé du lien, mots de recherche). Séparé de content/prix.ts : le flux (composant
 * client) importe ce fichier seul, jamais les textes complets des pages.
 */
export const PRODUITS_PRIX = ["air-fryer", "lave-vaisselle", "machine-a-laver"] as const;
export type ProduitPrix = (typeof PRODUITS_PRIX)[number];

export const TITRE_VOIR_AUSSI = "Voir aussi";

export const LIENS_PRIX: Record<ProduitPrix, string> = {
  "air-fryer": "Prix des air fryers",
  "lave-vaisselle": "Prix des lave-vaisselle",
  "machine-a-laver": "Prix des machines à laver",
};

export const cheminPrix = (p: ProduitPrix): string => `/prix/${p}`;

/**
 * Recherches qui correspondent à chaque produit : mots tapés de la liste d'équivalents
 * (lib/recherche/equivalents.ts, amendement 61). tests/pagesPrix.tsx vérifie que les deux listes
 * restent d'accord ; la liste complète n'est pas envoyée au navigateur.
 */
export const RECHERCHES_PRIX: Record<ProduitPrix, readonly string[]> = {
  "air-fryer": [
    "air fryer", "airfryer", "air frayer", "airfrayer", "air frier", "friteuse", "friteuse sans huile", "friteuse a air",
    "friteuse a air chaud", "قلاية", "قلاية هوائية", "قلاية بدون زيت", "القلاية الهوائية", "اير فراير",
  ],
  "lave-vaisselle": [
    "lave vaisselle", "lavevaisselle", "machine vaisselle", "machine a vaisselle", "غسالة الاواني", "غسالة الصحون",
    "ماكينة الماعن", "ماكينة المواعن",
  ],
  "machine-a-laver": [
    "machine a laver", "machine laver", "lave linge", "lavelinge", "machine a linge", "machine linge", "ghassala", "sabana",
    "ghessala", "makina sabon", "غسالة", "غسالة الملابس", "ماكينة الصابون", "ماكينة صابون", "الة الغسيل", "صبانة",
  ],
};
