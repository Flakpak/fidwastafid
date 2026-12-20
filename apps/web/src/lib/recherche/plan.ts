import type { IndexEquivalents } from "./equivalentsIndex.js";

/**
 * Plan de recherche : fonctions pures, sans base. Un plan est une liste de
 * MORCEAUX ; chacun doit correspondre (ET), dans n'importe quel ordre ; à
 * l'intérieur d'un morceau, une seule alternative suffit (OU).
 */

export type Niveau = "a" | "b" | "c";

export interface Morceau {
  /** Expressions normalisées (un mot, ou plusieurs mots côte à côte). */
  phrases: string[];
  /** Rayons dont les offres correspondent aussi. */
  rayons: string[];
  /** `true` : début de mot (niveau b) ; sinon mots entiers. */
  prefixe: boolean;
  /** Mot tapé isolé, hors liste : seul candidat à une correction (niveau c). */
  libre: string | null;
}

/** Longueur maximale d'une expression de la liste, en mots. */
export const EXPRESSION_MAX_MOTS = 5;
export const DEBUT_MIN_LETTRES = 3;
export const FAUTE_MIN_LETTRES = 5;
export const CANDIDATS_MAX = 30;

function unique(valeurs: string[]): string[] {
  return [...new Set(valeurs)];
}

/** Niveau a : découpage de gauche à droite, plus longue expression d'abord. */
export function planMots(mots: readonly string[], index: IndexEquivalents): Morceau[] {
  const morceaux: Morceau[] = [];
  const plafond = Math.min(EXPRESSION_MAX_MOTS, index.maxMots);
  let i = 0;
  while (i < mots.length) {
    let trouve = false;
    for (let n = Math.min(plafond, mots.length - i); n >= 1; n--) {
      const cle = mots.slice(i, i + n).join(" ");
      const groupes = index.cles.get(cle);
      if (!groupes) continue;
      morceaux.push({
        phrases: unique([cle, ...groupes.flatMap((g) => g.titres)]),
        rayons: unique(groupes.flatMap((g) => (g.rayon ? [g.rayon] : []))),
        prefixe: false,
        libre: null,
      });
      i += n;
      trouve = true;
      break;
    }
    if (!trouve) {
      const mot = mots[i] as string;
      morceaux.push({ phrases: [mot], rayons: [], prefixe: false, libre: mot });
      i += 1;
    }
  }
  return morceaux;
}

/**
 * Variantes « collées » : pour chaque paire de mots voisins, la saisie où ces
 * deux mots sont collés en un seul (une enseigne reste trouvable collée ou
 * séparée). `construire` donne le plan d'une liste de mots ; `null` = sans plan.
 */
export function avecMotsCollés(mots: readonly string[], construire: (m: readonly string[]) => Morceau[] | null): Morceau[][] {
  const plans: Morceau[][] = [];
  const base = construire(mots);
  if (base) plans.push(base);
  for (let i = 0; i + 1 < mots.length; i++) {
    const collee = [...mots.slice(0, i), (mots[i] as string) + (mots[i + 1] as string), ...mots.slice(i + 2)];
    const plan = construire(collee);
    if (plan && !plans.some((p) => JSON.stringify(p) === JSON.stringify(plan))) plans.push(plan);
  }
  return plans;
}

/** Niveau b : chaque mot tapé, début de mot à partir de 3 lettres, sans équivalents. */
export function planDebut(mots: readonly string[]): Morceau[] {
  return mots.map((mot) => ({
    phrases: [mot],
    rayons: [],
    prefixe: [...mot].length >= DEBUT_MIN_LETTRES,
    libre: null,
  }));
}

/**
 * Distance de Levenshtein bornée (sur les unités UTF-16 : les mots normalisés
 * ne contiennent que des lettres latines, des chiffres et des lettres arabes,
 * toutes dans le plan de base). Renvoie `max + 1` dès que la borne est dépassée.
 */
let ligneA = new Int32Array(128);
let ligneB = new Int32Array(128);
export function distance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  if (m + 1 > ligneA.length) {
    ligneA = new Int32Array(m + 1);
    ligneB = new Int32Array(m + 1);
  }
  let prec = ligneA;
  let cour = ligneB;
  for (let j = 0; j <= m; j++) prec[j] = j;
  for (let i = 1; i <= n; i++) {
    cour[0] = i;
    let minLigne = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j++) {
      const cout = ca === b.charCodeAt(j - 1) ? 0 : 1;
      let v = (prec[j] as number) + 1;
      const ins = (cour[j - 1] as number) + 1;
      if (ins < v) v = ins;
      const sub = (prec[j - 1] as number) + cout;
      if (sub < v) v = sub;
      cour[j] = v;
      if (v < minLigne) minLigne = v;
    }
    if (minLigne > max) return max + 1;
    const t = prec;
    prec = cour;
    cour = t;
  }
  return prec[m] as number;
}

/** Écart permis : 1 lettre pour 5 à 7 lettres, 2 à partir de 8 ; aucun sous 5 lettres. */
export function ecartPermis(mot: string): number {
  const n = mot.length;
  if (n < FAUTE_MIN_LETTRES) return 0;
  return n >= 8 ? 2 : 1;
}

/**
 * Vocabulaire du niveau c : mot → fréquence, rangé par longueur (seuls les
 * mots dont la longueur est proche du mot tapé sont comparés).
 */
export interface Vocabulaire {
  has(mot: string): boolean;
  /** Mots (et fréquences) d'une longueur donnée. */
  parLongueur(longueur: number): readonly (readonly [string, number])[];
}

export function vocabulaireDepuis(mots: ReadonlyMap<string, number>): Vocabulaire {
  const groupes = new Map<number, [string, number][]>();
  for (const [mot, n] of mots) {
    const l = groupes.get(mot.length);
    if (l) l.push([mot, n]);
    else groupes.set(mot.length, [[mot, n]]);
  }
  return {
    has: (mot) => mots.has(mot),
    parLongueur: (longueur) => groupes.get(longueur) ?? [],
  };
}

/**
 * Candidats d'un mot tapé : mots du vocabulaire à la plus petite distance
 * (dans l'écart permis) ; à égalité, tous. Nombres et références (un chiffre
 * dans le mot) ne sont jamais corrigés.
 */
export function candidats(mot: string, vocabulaire: Vocabulaire): string[] {
  const max = ecartPermis(mot);
  if (max === 0 || /\d/.test(mot) || vocabulaire.has(mot)) return [];
  let meilleur = max + 1;
  let trouves: { mot: string; n: number }[] = [];
  for (let l = mot.length - max; l <= mot.length + max; l++) {
    for (const [cand, n] of vocabulaire.parLongueur(l)) {
      if (/\d/.test(cand)) continue;
      const d = distance(mot, cand, Math.min(max, meilleur));
      if (d > max || d === 0) continue;
      if (d < meilleur) {
        meilleur = d;
        trouves = [];
      }
      if (d === meilleur) trouves.push({ mot: cand, n });
    }
  }
  return trouves
    .sort((p, q) => q.n - p.n || (p.mot < q.mot ? -1 : 1))
    .slice(0, CANDIDATS_MAX)
    .map((t) => t.mot);
}

/**
 * Niveau c : les mots tapés isolés, inconnus, sont remplacés par leurs
 * candidats (eux-mêmes étendus par la liste). `null` si rien n'est corrigé.
 */
export function planFautes(
  mots: readonly string[],
  index: IndexEquivalents,
  vocabulaire: Vocabulaire
): Morceau[] | null {
  let modifie = false;
  const morceaux = planMots(mots, index).map((m): Morceau => {
    if (!m.libre) return m;
    const cands = candidats(m.libre, vocabulaire);
    if (cands.length === 0) return m;
    modifie = true;
    const phrases: string[] = [m.libre];
    const rayons: string[] = [];
    for (const c of cands) {
      const groupes = index.cles.get(c);
      if (groupes) {
        phrases.push(c, ...groupes.flatMap((g) => g.titres));
        rayons.push(...groupes.flatMap((g) => (g.rayon ? [g.rayon] : [])));
      } else {
        phrases.push(c);
      }
    }
    return { phrases: unique(phrases), rayons: unique(rayons), prefixe: false, libre: null };
  });
  return modifie ? morceaux : null;
}
