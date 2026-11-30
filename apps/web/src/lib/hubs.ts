/**
 * Règles PURES des pages hub (lot SEO-3, CONTRAT-V1 §3 vingt-deuxième
 * amendement) — aucune base, aucun réseau : testées dans tests/unit.ts.
 * Les accès base vivent dans app/api/v1/_lib/hubs.ts.
 */
import {
  HUBS_CATEGORIES,
  HUBS_EVENEMENTS,
  INTRO_HORS_SAISON,
  h1HorsSaison,
  type EditionEvenement,
  type HubCategorie,
  type HubEvenement,
} from "../../content/hubs.js";
import { SITE_URL } from "./siteUrl.js";

/** Une page catégorie est indexable à partir de ce nombre de deals publiés actifs. */
export const SEUIL_INDEXATION_CATEGORIE = 8;

/** Plafonds de liste (amendement + lot SEO-3). */
export const LIMITE_DEALS_EVENEMENT_EN_COURS = 60;
export const LIMITE_DEALS_HORS_SAISON = 12;
/** Remise minimale d'un deal listé pendant la fenêtre d'un événement. */
export const REMISE_MIN_EVENEMENT = 0.2;
/** Remise maximale, incluse, sur toute page événement (vingt-septième amendement). */
export const REMISE_MAX_EVENEMENT = 0.8;

/** Slug hors liste, ou « autre » (sans page) → null. */
export function hubParSlug(slug: string): HubCategorie | null {
  return HUBS_CATEGORIES.find((h) => h.slug === slug) ?? null;
}

/** Catégorie d'un deal → son hub. « Autre » n'a pas de page → null. */
export function hubParCategorie(categorie: string): HubCategorie | null {
  return HUBS_CATEGORIES.find((h) => h.categorie === categorie) ?? null;
}

export function estCategorieIndexable(nombreDealsActifs: number): boolean {
  return nombreDealsActifs >= SEUIL_INDEXATION_CATEGORIE;
}

/** Directive robots d'une page catégorie : rien (indexable) ou `noindex, follow`. */
export function robotsCategorie(nombreDealsActifs: number): { robots?: { index: false; follow: true } } {
  return estCategorieIndexable(nombreDealsActifs) ? {} : { robots: { index: false, follow: true } };
}

export function nomMinuscule(hub: HubCategorie): string {
  return hub.categorie.toLowerCase();
}

/** Canonical d'une page catégorie : le chemin seul, jamais de paramètre (tri, ville, recherche). */
export function canonicalCategorie(hub: HubCategorie): string {
  return `/categorie/${hub.slug}`;
}

export function titreCategorie(hub: HubCategorie): string {
  return `Promo ${nomMinuscule(hub)} au Maroc : bons plans du jour`;
}

export function descriptionCategorie(hub: HubCategorie, nombre: number): string {
  return `${nombre} promos ${nomMinuscule(hub)} en cours au Maroc, avec prix d'origine et remise. Mis à jour chaque jour.`;
}

export function evenementParSlug(slug: string): HubEvenement | null {
  return HUBS_EVENEMENTS.find((e) => e.slug === slug) ?? null;
}

/**
 * Édition dont la fenêtre contient `aujourdhui` (AAAA-MM-JJ, jour de
 * Casablanca fourni par Postgres — jamais calculé côté Node, cf. PR #190).
 */
export function editionEnCours(evenement: HubEvenement, aujourdhui: string): EditionEvenement | null {
  return evenement.editions.find((ed) => ed.debut <= aujourdhui && aujourdhui <= ed.fin) ?? null;
}

/** Année d'une édition, déduite de sa date de début. */
export function anneeEdition(edition: EditionEvenement): number {
  return Number(edition.debut.slice(0, 4));
}

/**
 * Année de la prochaine édition : celle de `aujourdhui`, ou la suivante si la
 * fin de fenêtre (mois et jour de la dernière édition configurée) est passée.
 * null sans édition configurée.
 */
export function anneeProchaineEdition(evenement: HubEvenement, aujourdhui: string): number | null {
  const derniere = evenement.editions.at(-1);
  if (!derniere) return null;
  const annee = Number(aujourdhui.slice(0, 4));
  return aujourdhui.slice(5) > derniere.fin.slice(5) ? annee + 1 : annee;
}

/** `titre` = title et H1 ; `intro` = meta description et intro visible. */
export function textesEvenement(evenement: HubEvenement, aujourdhui: string): { titre: string; intro: string } {
  const generiques = { titre: h1HorsSaison(evenement.nom), intro: INTRO_HORS_SAISON };
  if (!evenement.textes) return generiques;
  const { enSaison, horsSaison } = evenement.textes;
  const edition = editionEnCours(evenement, aujourdhui);
  if (edition) return { titre: enSaison.titre(anneeEdition(edition)), intro: enSaison.intro };
  const annee = anneeProchaineEdition(evenement, aujourdhui);
  return annee === null ? generiques : { titre: horsSaison.titre, intro: horsSaison.intro(annee) };
}

export interface EtatEvenement {
  edition: EditionEvenement | null;
  /** Indexable si au moins une édition est configurée (en ou hors fenêtre). */
  indexable: boolean;
}

export function etatEvenement(evenement: HubEvenement, aujourdhui: string): EtatEvenement {
  return {
    edition: editionEnCours(evenement, aujourdhui),
    indexable: evenement.editions.length > 0,
  };
}

/** Phrase sous l'intro d'une édition en cours qui compte encore peu de deals ; null sinon. */
export function noteEdition(edition: EditionEvenement, nombreDeals: number): string | null {
  return nombreDeals < SEUIL_INDEXATION_CATEGORIE ? edition.messagePeuDeDeals : null;
}

/** Même seuil que les catégories (vingt-deuxième amendement, lot SEO-3). */
export function robotsEnseigne(nombreDealsActifs: number): { robots?: { index: false; follow: true } } {
  return robotsCategorie(nombreDealsActifs);
}

export interface MaillonAriane {
  nom: string;
  /** Chemin absolu sur le site ; absent pour le dernier maillon (page courante). */
  chemin?: string;
}

/** JSON-LD BreadcrumbList (schema.org). Le dernier maillon n'a pas d'URL. */
export function breadcrumbJsonLd(maillons: readonly MaillonAriane[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: maillons.map((m, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: m.nom,
      ...(m.chemin ? { item: new URL(m.chemin, SITE_URL).toString() } : {}),
    })),
  };
}
