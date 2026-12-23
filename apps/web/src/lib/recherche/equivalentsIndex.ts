import { ANNEXE_EQUIVALENTS } from "./equivalents.js";
import { normaliserTexte } from "./normalisation.js";

/**
 * Lecture de la liste d'équivalents et index « mot tapé → groupes ».
 * Fonctions pures : `construireIndex()` accepte n'importe quelle liste de
 * groupes, donc d'autres mots (venant de la base, RECH-2) pourront s'ajouter
 * plus tard sans réécrire la liste du dépôt.
 */

/** Un groupe tel qu'écrit dans la liste, avant normalisation. */
export interface Groupe {
  nom: string;
  /** Mots cherchés dans les titres (après « > »). */
  titres: string[];
  /** Rayon facultatif : les offres de ce rayon correspondent aussi. */
  rayon: string | null;
  /** Mots tapés par le visiteur (après « < »). */
  tapes: string[];
}

export interface GroupeNormalise {
  nom: string;
  /** Expressions normalisées, sans doublon, sans vide. */
  titres: string[];
  rayon: string | null;
}

export interface IndexEquivalents {
  /** Mot (ou expression) tapé, normalisé → groupes qu'il déclenche. */
  cles: Map<string, GroupeNormalise[]>;
  /** Tous les mots (un par un) de la liste, normalisés — pour le niveau « faute de frappe ». */
  mots: Set<string>;
  /** Nombre maximal de mots d'une clé. */
  maxMots: number;
}

export function lireEquivalents(texte: string): Groupe[] {
  const groupes: Groupe[] = [];
  for (const brut of texte.split("\n")) {
    const ligne = brut.trim();
    if (ligne === "") continue;
    const g = ligne.indexOf(" > ");
    const d = ligne.indexOf(" < ", g + 3);
    if (g < 0 || d < 0) throw new Error(`Ligne d'équivalents illisible : « ${ligne.slice(0, 60)} »`);
    const nom = ligne.slice(0, g).trim();
    let milieu = ligne.slice(g + 3, d).trim();
    let rayon: string | null = null;
    const m = /\s*\[([^\]]+)\]\s*$/.exec(milieu);
    if (m) {
      rayon = (m[1] as string).trim();
      milieu = milieu.slice(0, m.index).trim();
    }
    const liste = (s: string): string[] =>
      s
        .split(",")
        .map((x) => x.trim())
        .filter((x) => x !== "");
    const titres = liste(milieu);
    const tapes = liste(ligne.slice(d + 3));
    if (!nom || titres.length === 0 || tapes.length === 0) {
      throw new Error(`Ligne d'équivalents incomplète : « ${ligne.slice(0, 60)} »`);
    }
    groupes.push({ nom, titres, rayon, tapes });
  }
  return groupes;
}

function sansDoublon(valeurs: string[]): string[] {
  return [...new Set(valeurs.filter((v) => v !== ""))];
}

export function construireIndex(groupes: readonly Groupe[]): IndexEquivalents {
  const cles = new Map<string, GroupeNormalise[]>();
  const mots = new Set<string>();
  let maxMots = 1;

  for (const g of groupes) {
    const titres = sansDoublon(g.titres.map((t) => normaliserTexte(t)));
    const groupe: GroupeNormalise = { nom: g.nom, titres, rayon: g.rayon };
    const premier = titres[0];
    const declencheurs = sansDoublon([...g.tapes.map((t) => normaliserTexte(t)), ...(premier ? [premier] : [])]);
    for (const cle of declencheurs) {
      const existants = cles.get(cle) ?? [];
      if (!existants.includes(groupe)) existants.push(groupe);
      cles.set(cle, existants);
      maxMots = Math.max(maxMots, cle.split(" ").length);
    }
    for (const phrase of [...titres, ...declencheurs]) {
      for (const mot of phrase.split(" ")) if (mot) mots.add(mot);
    }
  }
  return { cles, mots, maxMots };
}

let parDefaut: IndexEquivalents | null = null;

/** Index de la liste du dépôt (construit une fois). */
export function indexParDefaut(): IndexEquivalents {
  parDefaut ??= construireIndex(lireEquivalents(ANNEXE_EQUIVALENTS));
  return parDefaut;
}
