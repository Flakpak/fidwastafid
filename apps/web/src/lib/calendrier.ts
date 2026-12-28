/**
 * Calendrier des promos (lot EV-1a, trente-quatrième amendement) — règles
 * PURES : aucune base, aucun réseau, jour marocain (AAAA-MM-JJ) fourni par
 * l'appelant. Testées dans tests/unit.ts.
 *
 * Le jour J est distinct des éditions : il n'ouvre ni période, ni page
 * indexable. « En cours » ne vient que d'une édition.
 */
import { HUBS_EVENEMENTS, type HubEvenement } from "../../content/hubs.js";
import { dernierJourEdition, editionEnCours, type MaillonAriane } from "./hubs.js";

export const CHEMIN_CALENDRIER = "/bons-plans";
export const NOM_CALENDRIER = "Calendrier des promos";
/** Fenêtre « bientôt », en jours avant la date de début. */
export const JOURS_BIENTOT = 21;

export interface LigneEnCours {
  /** Hub de l'événement : choisit le décor (fête ou Black Friday, lot EV-1b). */
  slug: string;
  nom: string;
  chemin: string;
  debut: string;
  /** null : édition constatée chez les enseignes, fin inconnue (amendement 63). */
  fin: string | null;
}

export interface LigneProchaine {
  slug: string;
  nom: string;
  chemin: string;
  /** Jour J, date affichée sur le calendrier. */
  date: string;
  lunaire: boolean;
  /** Début de l'édition si elle existe, sinon jour J : c'est la date de la fenêtre et de la carte. */
  debut: string;
}

/** Jours entiers de `de` à `a` (AAAA-MM-JJ, jours marocains) : J-{n}. */
export const jours = (de: string, a: string) => Math.round((Date.parse(a) - Date.parse(de)) / 86_400_000);
const cheminEvenement = (e: HubEvenement) => `${CHEMIN_CALENDRIER}/${e.slug}`;

export function lignesEnCours(aujourdhui: string, evenements: readonly HubEvenement[] = HUBS_EVENEMENTS): LigneEnCours[] {
  return evenements
    .flatMap((e) => {
      const edition = editionEnCours(e, aujourdhui);
      return edition ? [{ slug: e.slug, nom: e.nom, chemin: cheminEvenement(e), debut: edition.debut, fin: edition.fin }] : [];
    })
    .sort((a, b) => a.debut.localeCompare(b.debut));
}

/** Jours J à venir (aujourd'hui compris), hors édition en cours, du plus proche au plus lointain. */
export function lignesProchaines(
  aujourdhui: string,
  evenements: readonly HubEvenement[] = HUBS_EVENEMENTS
): LigneProchaine[] {
  return evenements
    .flatMap((e) =>
      e.joursJ
        .filter((j) => j.date >= aujourdhui)
        .flatMap((j) => {
          const edition = e.editions.find((ed) => ed.debut <= j.date && j.date <= dernierJourEdition(ed));
          if (edition && edition.debut <= aujourdhui) return [];
          return [
            {
              slug: e.slug,
              nom: j.nom ?? e.nom,
              chemin: cheminEvenement(e),
              date: j.date,
              lunaire: j.lunaire,
              debut: edition ? edition.debut : j.date,
            },
          ];
        })
    )
    .sort((a, b) => a.debut.localeCompare(b.debut));
}

export type EvenementEnVue = ({ etat: "en-cours" } & LigneEnCours) | ({ etat: "bientot" } & LigneProchaine);

/** Événement du lien dynamique et de la carte : en cours d'abord, sinon le plus proche sous 21 jours. */
export function evenementEnVue(
  aujourdhui: string,
  evenements: readonly HubEvenement[] = HUBS_EVENEMENTS
): EvenementEnVue | null {
  const enCours = lignesEnCours(aujourdhui, evenements)[0];
  if (enCours) return { etat: "en-cours", ...enCours };
  const prochain = lignesProchaines(aujourdhui, evenements)[0];
  return prochain && jours(aujourdhui, prochain.debut) <= JOURS_BIENTOT ? { etat: "bientot", ...prochain } : null;
}

/** Lien dynamique : l'événement en vue, sinon le calendrier. */
export function lienDynamique(
  aujourdhui: string,
  evenements: readonly HubEvenement[] = HUBS_EVENEMENTS
): { libelle: string; href: string } {
  const e = evenementEnVue(aujourdhui, evenements);
  return e
    ? { libelle: e.nom, href: e.chemin }
    : { libelle: NOM_CALENDRIER, href: CHEMIN_CALENDRIER };
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « 8 février » ; le premier du mois s'écrit « 1er ». */
export function jourMois(date: string): string {
  const jour = Number(date.slice(8, 10));
  return `${jour === 1 ? "1er" : jour} ${MOIS[Number(date.slice(5, 7)) - 1]}`;
}

const prefixe = (lunaire: boolean) => (lunaire ? "vers le" : "le");

export function dateProchaine(l: Pick<LigneProchaine, "date" | "lunaire">): string {
  return `${prefixe(l.lunaire)} ${jourMois(l.date)}`;
}

/** null si la fin n'est pas connue : aucune date n'est alors affichée. */
export function dateEnCours(l: Pick<LigneEnCours, "debut" | "fin">): string | null {
  return l.fin === null ? null : `du ${jourMois(l.debut)} au ${jourMois(l.fin)}`;
}

export const nombrePromos = (n: number) => `${n} promos`;

/** Texte de la carte d'accueil ; `nombre` : deals affichés sur la page de l'événement (en cours seulement). */
export function texteCarte(e: EvenementEnVue, nombre: number): string {
  return e.etat === "en-cours"
    ? `${e.nom} : ${nombrePromos(nombre)} en ce moment`
    : `${e.nom} commence ${prefixe(e.lunaire)} ${jourMois(e.debut)}`;
}

/** Année du prochain événement listé ; à défaut celle de l'événement en cours, puis du jour. */
export function anneeCalendrier(aujourdhui: string, evenements: readonly HubEvenement[] = HUBS_EVENEMENTS): string {
  const date =
    lignesProchaines(aujourdhui, evenements)[0]?.date ?? lignesEnCours(aujourdhui, evenements)[0]?.debut ?? aujourdhui;
  return date.slice(0, 4);
}

export const titreCalendrier = (annee: string) => `Calendrier des promos au Maroc ${annee} : Ramadan, Aïd, Black Friday`;
export const h1Calendrier = (annee: string) => `${NOM_CALENDRIER} ${annee}`;
export const DESCRIPTION_CALENDRIER =
  "Les dates des grands moments de promos au Maroc, Ramadan, Aïd, soldes, Black Friday, et les offres repérées pour chacun.";

/** Fil d'Ariane de toute page événement. */
export const maillonsEvenement = (nom: string): MaillonAriane[] => [
  { nom: "Accueil", chemin: "/" },
  { nom: NOM_CALENDRIER, chemin: CHEMIN_CALENDRIER },
  { nom },
];
