/**
 * Mesure des clics vers les enseignes et des affichages (CLICS-1, amendement 70) — listes et règles PURES, communes au navigateur
 * et au serveur. Aucun import : ce fichier est chargé sur toutes les pages. Les mêmes listes sont contrôlées en base (migration
 * serveur 0005). Définitions : docs/DONNEES.md §9.
 */
export const PAGES_MESURE = ["accueil", "categorie", "enseigne", "bons_plans", "prix", "arabe", "fiche", "autre"] as const;
export type PageMesure = (typeof PAGES_MESURE)[number];

/** Les cinq boutons qui mènent chez une enseigne. */
export const BOUTONS_MESURE = ["carte", "fiche_principal", "fiche_details", "prix", "arabe"] as const;
export type BoutonMesure = (typeof BOUTONS_MESURE)[number];

export const APPAREILS_MESURE = ["mobile", "tablette", "ordinateur"] as const;
export type AppareilMesure = (typeof APPAREILS_MESURE)[number];

/** Affichages d'un envoi groupé. */
export const AFFICHAGES_MAX = 50;
export const URL_CLICS = "/api/v1/mesures/clics";
export const URL_AFFICHAGES = "/api/v1/mesures/affichages";

/** À poser sur le lien de l'enseigne : ni son adresse ni son apparence ne changent. */
export const attributsClic = (bouton: BoutonMesure, publicId: string) => ({ "data-clic": bouton, "data-clic-offre": publicId });

const DEBUTS: Record<string, PageMesure> = {
  "": "accueil",
  categorie: "categorie",
  enseigne: "enseigne",
  "bons-plans": "bons_plans",
  prix: "prix",
  ar: "arabe",
  deal: "fiche",
};

export function typePage(chemin: string): PageMesure {
  return DEBUTS[chemin.split("/")[1] ?? ""] ?? "autre";
}

/** Filtres, tri et recherche en cours, lus dans l'adresse ; le serveur ne garde que les valeurs qu'il connaît. */
export function contextePage(chemin: string, recherche: string) {
  const p = new URLSearchParams(recherche);
  const lire = (cle: string, max = 60) => p.get(cle)?.trim().slice(0, max) || undefined;
  const page = typePage(chemin);
  return {
    page,
    langue: page === "arabe" ? ("ar" as const) : ("fr" as const),
    filtres: {
      categorie: page === "categorie" ? chemin.split("/")[2]?.slice(0, 60) || undefined : lire("categorie"),
      ville: lire("ville"),
      type: lire("type"),
      page: lire("taille", 40) ?? lire("filtre", 40),
    },
    tri: lire("tri", 20),
    recherche: lire("q", 200),
  };
}

/** Provenance de la visite : site d'origine et campagne. Un lien ouvert dans un nouvel onglet donne le site lui-même. */
export function provenanceVisite(origine: string, recherche: string) {
  let provenance: string | undefined;
  try {
    provenance = new URL(origine).hostname.replace(/^www\./, "").slice(0, 100) || undefined;
  } catch {
    // Vide ou illisible : visite directe.
  }
  const p = new URLSearchParams(recherche);
  const lire = (cle: string) => p.get(cle)?.trim().slice(0, 60) || undefined;
  return { provenance, utm: { source: lire("utm_source"), medium: lire("utm_medium"), campaign: lire("utm_campaign") } };
}

export function typeAppareil(largeur: number, tactile: boolean): AppareilMesure {
  if (largeur < 768) return "mobile";
  return tactile ? "tablette" : "ordinateur";
}
