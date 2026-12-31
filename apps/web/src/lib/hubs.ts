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

/** Titres SEO (title et og:title, sans suffixe ajouté) : accueil, catégories, enseignes (lot SEO-10). */
export const TITRE_ACCUEIL = "Promos et prix au Maroc aujourd'hui | Fidwastafid";

export function titreCategorie(hub: HubCategorie): string {
  return `Promos ${nomMinuscule(hub)} au Maroc : prix du jour`;
}

export function titreEnseigne(nom: string): string {
  return `Promos ${nom} Maroc : prix et remises du jour`;
}

export function descriptionCategorie(hub: HubCategorie, nombre: number): string {
  return `${nombre} promos ${nomMinuscule(hub)} en cours au Maroc, avec prix d'origine et remise. Mis à jour chaque jour.`;
}

export function evenementParSlug(slug: string, evenements: readonly HubEvenement[] = HUBS_EVENEMENTS): HubEvenement | null {
  return evenements.find((e) => e.slug === slug) ?? null;
}

/** Édition ouverte ou fermée automatiquement (amendement 63), telle que lue en base. */
export interface EditionConstatee {
  evenement: string;
  annee: number;
  /** Premier jour constaté chez une enseigne. */
  debut: string;
  finFenetre: string;
  fermee: boolean;
}

/** Les événements du site, complétés des éditions constatées. Aucune date de fin, aucun texte n'est ajouté. */
export function avecEditionsConstatees(
  constatees: readonly EditionConstatee[],
  evenements: readonly HubEvenement[] = HUBS_EVENEMENTS
): readonly HubEvenement[] {
  return evenements.map((e) => {
    const siennes = constatees.filter((c) => c.evenement === e.slug).sort((a, b) => a.debut.localeCompare(b.debut));
    if (siennes.length === 0) return e;
    return {
      ...e,
      editions: [
        ...e.editions,
        ...siennes.map(
          ({ annee, debut, finFenetre, fermee }): EditionEvenement => ({
            debut,
            fin: null,
            jourJ: null,
            darija: null,
            messagePeuDeDeals: null,
            automatique: { annee, fermee, finFenetre },
          })
        ),
      ],
    };
  });
}

/** Dernier jour où une édition peut compter ; "" si elle est fermée. Jamais affiché pour une édition automatique. */
export const dernierJourEdition = (ed: EditionEvenement): string =>
  ed.automatique ? (ed.automatique.fermee ? "" : ed.automatique.finFenetre) : (ed.fin ?? "");

/**
 * Édition dont la fenêtre contient `aujourdhui` (AAAA-MM-JJ, jour de
 * Casablanca fourni par Postgres — jamais calculé côté Node, cf. PR #190).
 */
export function editionEnCours(evenement: HubEvenement, aujourdhui: string): EditionEvenement | null {
  return evenement.editions.find((ed) => ed.debut <= aujourdhui && aujourdhui <= dernierJourEdition(ed)) ?? null;
}

/** Année d'une édition : la sienne si elle est automatique, sinon celle de sa date de début. */
export function anneeEdition(edition: EditionEvenement): number {
  return edition.automatique?.annee ?? Number(edition.debut.slice(0, 4));
}

/**
 * Année de la prochaine édition : celle de `aujourdhui`, ou la suivante si la
 * fin de fenêtre (mois et jour de la dernière édition configurée, sinon
 * `finHabituelle`) est passée. null sans l'une ni l'autre. Une édition
 * automatique déjà fermée n'est jamais annoncée comme la prochaine.
 */
export function anneeProchaineEdition(evenement: HubEvenement, aujourdhui: string): number | null {
  const fin = evenement.editions.findLast((ed) => ed.fin !== null)?.fin?.slice(5) ?? evenement.finHabituelle;
  if (!fin) return null;
  const annee = Number(aujourdhui.slice(0, 4));
  const calculee = aujourdhui.slice(5) > fin ? annee + 1 : annee;
  const passees = evenement.editions.flatMap((ed) => (ed.automatique?.fermee && ed.debut <= aujourdhui ? [ed.automatique.annee + 1] : []));
  return Math.max(calculee, ...passees);
}

/** `titre` = title et H1 ; `intro` = meta description et intro visible. */
export function textesEvenement(evenement: HubEvenement, aujourdhui: string): { titre: string; intro: string } {
  const generiques = { titre: h1HorsSaison(evenement.nom), intro: INTRO_HORS_SAISON };
  if (!evenement.textes) return generiques;
  const { enSaison, horsSaison } = evenement.textes;
  const edition = editionEnCours(evenement, aujourdhui);
  if (edition) return { titre: enSaison.titre(anneeEdition(edition)), intro: enSaison.intro };
  const annee = anneeProchaineEdition(evenement, aujourdhui);
  if (annee === null) return generiques;
  return { titre: typeof horsSaison.titre === "function" ? horsSaison.titre(annee) : horsSaison.titre, intro: horsSaison.intro(annee) };
}

/** Titre principal (H1) d'une page événement : le nom, ou le titre validé quand le hub le demande. */
export function h1Evenement(evenement: HubEvenement, aujourdhui: string): string {
  return evenement.titreEnH1 ? textesEvenement(evenement, aujourdhui).titre : evenement.nom;
}

export interface EtatEvenement {
  edition: EditionEvenement | null;
  /** Indexable si la page a des textes validés, en saison comme hors saison (amendement 54). */
  indexable: boolean;
}

export function etatEvenement(evenement: HubEvenement, aujourdhui: string): EtatEvenement {
  return {
    edition: editionEnCours(evenement, aujourdhui),
    indexable: evenement.textes !== null,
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
