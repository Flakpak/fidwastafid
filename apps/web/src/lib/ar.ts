/**
 * Règles PURES de la page /ar (CONTRAT-V1 amendement 59) : aucune base,
 * aucun réseau. Testées dans tests/pageArabe.tsx.
 */
import { NOMS_EVENEMENTS_AR } from "../../content/ar.js";
import { HUBS_EVENEMENTS, type HubEvenement } from "../../content/hubs.js";
import { evenementEnVue } from "./calendrier.js";
import { evenementParSlug } from "./hubs.js";

export const CHEMIN_AR = "/ar";

/** Fenêtre de repli : soldes d'hiver, du 15 décembre au 31 janvier (MM-JJ, bornes comprises). */
export function dansFenetreSoldesHiver(jour: string): boolean {
  const md = jour.slice(5);
  return md >= "12-15" || md <= "01-31";
}

export interface EvenementAr {
  slug: string;
  /** Nom arabe, lien vers `chemin`. */
  nom: string;
  chemin: string;
  /** Vrai seulement pendant une édition : les offres annoncées par l'enseigne peuvent alors s'afficher. */
  enEdition: boolean;
}

/**
 * Événement du bloc « عروض المناسبة » : celui de evenementEnVue(jour), à défaut
 * les soldes d'hiver du 15 décembre au 31 janvier, sinon null (bloc masqué).
 * Un événement sans nom arabe validé donne aussi null : rien n'est inventé.
 */
export function evenementAr(jour: string, evenements: readonly HubEvenement[] = HUBS_EVENEMENTS): EvenementAr | null {
  const vue = evenementEnVue(jour, evenements);
  if (vue) {
    const nom = NOMS_EVENEMENTS_AR[vue.slug === "aid" ? `aid:${vue.nom}` : vue.slug];
    return nom ? { slug: vue.slug, nom, chemin: vue.chemin, enEdition: vue.etat === "en-cours" } : null;
  }
  const soldes = evenementParSlug("soldes-hiver");
  const nom = NOMS_EVENEMENTS_AR["soldes-hiver"];
  if (!soldes || !nom || !dansFenetreSoldesHiver(jour)) return null;
  return { slug: soldes.slug, nom, chemin: `/bons-plans/${soldes.slug}`, enEdition: false };
}

/** Alternates hreflang réciproques de / et de /ar. */
export const LANGUES_ALTERNATES = { "fr-MA": "/", "ar-MA": CHEMIN_AR, "x-default": "/" } as const;

export type VisuelEvenementAr = "hiver" | "lunaire" | "commerce" | "neutre";

/**
 * Visuel du bandeau événement de /ar (amendements 55 et 60) : neige pour les soldes d'hiver,
 * lune et lanterne pour le Ramadan et les deux Aïd, vert et étoile pour Black Friday, étoile
 * neutre pour les autres. Jamais le visuel d'un autre événement.
 */
export function visuelEvenementAr(slug: string): VisuelEvenementAr {
  if (slug === "soldes-hiver") return "hiver";
  if (slug === "ramadan" || slug === "aid") return "lunaire";
  if (slug === "black-friday") return "commerce";
  return "neutre";
}
