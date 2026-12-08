/**
 * Historique du prix d'un produit (CONTRAT-V1 §3, quarante-huitième amendement, lot SEO-5b).
 *
 * Fonction pure : reçoit les relevés du produit déjà filtrés par la lecture serveur
 * (non suspects, jours fiables seulement : `jour >= analytique.premier_jour_fiable()`,
 * docs/DONNEES.md), triés par jour croissant. Les relevés de la reprise du 02/12/2026,
 * partiels, ne comptent pas.
 *
 * Aucun chiffre extrapolé : tout se calcule entre le premier et le dernier relevé.
 * « Prix actuel » = prix du dernier relevé ; « n » est compté jusqu'à ce relevé, jamais
 * jusqu'à aujourd'hui.
 */

export interface Releve {
  /** Jour marocain, `YYYY-MM-DD`. */
  jour: string;
  prix: number;
}

export interface HistoriquePrix {
  prixMin: number;
  /** Jour du relevé au prix le plus bas (le plus récent en cas d'égalité). */
  jourMin: string;
  /** Jour du premier relevé : début du suivi. */
  premierJour: string;
  /** n ≥ 30 : prix actuel le plus bas depuis n jours ; `null` = pas de badge. */
  badgeJours: number | null;
}

export const RELEVES_MIN = 3;
export const JOURS_SUIVI_MIN = 14;
export const JOURS_BADGE_MIN = 30;

const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

function jourEnMs(jour: string): number {
  const [a, m, j] = jour.split("-").map(Number);
  return Date.UTC(a!, m! - 1, j!);
}

/** Jours entiers entre deux jours `YYYY-MM-DD` (b − a). */
export function joursEntre(a: string, b: string): number {
  return Math.round((jourEnMs(b) - jourEnMs(a)) / 86_400_000);
}

/** « 3 décembre » : jour sans zéro, mois en lettres minuscules. */
export function formatJourMois(jour: string): string {
  const [, m, j] = jour.split("-").map(Number);
  return `${j} ${MOIS[m! - 1]}`;
}

/**
 * `null` si moins de 3 relevés ou moins de 14 jours entre le premier et le dernier.
 * `badgePossible` faux (fiche expirée : plus de prix actuel) → jamais de badge.
 */
export function calculerHistorique(releves: readonly Releve[], badgePossible = true): HistoriquePrix | null {
  if (releves.length < RELEVES_MIN) return null;
  const tries = [...releves].sort((x, y) => (x.jour < y.jour ? -1 : x.jour > y.jour ? 1 : 0));
  const premier = tries[0]!;
  const dernier = tries[tries.length - 1]!;
  if (joursEntre(premier.jour, dernier.jour) < JOURS_SUIVI_MIN) return null;

  let min = premier;
  for (const r of tries) if (r.prix <= min.prix) min = r; // ≤ : le plus récent l'emporte.

  let depuis = premier.jour;
  for (const r of tries) if (r.prix < dernier.prix) depuis = r.jour; // dernier strictement inférieur.
  const n = joursEntre(depuis, dernier.jour);

  return {
    prixMin: min.prix,
    jourMin: min.jour,
    premierJour: premier.jour,
    badgeJours: badgePossible && n >= JOURS_BADGE_MIN ? n : null,
  };
}
