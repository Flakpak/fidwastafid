import { query } from "@fidwastafid/db";
import { indexParDefaut } from "./equivalentsIndex.js";
import { normaliserTexte } from "./normalisation.js";
import { vocabulaireDepuis, type Vocabulaire } from "./plan.js";

/**
 * Corpus de la recherche, en mémoire (RECH-1b) : pour chaque offre publiée et
 * non supprimée, son identifiant, son rayon et son texte normalisé (titre,
 * puis enseigne : nom et slug, séparés et collés — le même contenu que celui
 * calculé en SQL par `JOINTURE_RECHERCHE`). Les mots sont indexés : un mot
 * entier se trouve par une lecture, une expression par ses premiers mots.
 *
 * Fraîcheur : relu seulement quand une recherche arrive et que le corpus a
 * plus de 60 secondes ; une seule relecture à la fois, partagée par les
 * recherches simultanées ; un titre inchangé n'est pas renormalisé. Le
 * premier chargement se fait par lots de 1 000, en rendant la main entre deux
 * lots. Les conditions statut, suppression, ville, rayon et type restent
 * évaluées en SQL au moment de la requête : une offre retirée disparaît
 * immédiatement, même si le corpus est un peu ancien.
 */

export const CORPUS_DUREE_MS = 60_000;
export const CORPUS_LOT = 1_000;
export const CORPUS_MAX_OFFRES = 30_000;
export const VOCABULAIRE_MAX_MOTS = 40_000;

export interface Corpus {
  /** Nombre d'offres. */
  n: number;
  /** Identifiants des offres (bigint, en texte), dans l'ordre croissant. */
  ids: string[];
  /** Texte normalisé de chaque offre : « titre | enseigne », espaces aux bords. */
  h: string[];
  /** Mot normalisé → positions des offres qui le contiennent (croissantes). */
  mots: Map<string, number[]>;
  /** Rayon → positions. */
  rayons: Map<string, number[]>;
  /** Vocabulaire du niveau c (les mêmes mots que le corpus, plus ceux de la liste). */
  vocabulaire: Vocabulaire;
  chargeLe: number;
}

interface Ancien {
  titre: string;
  enseigne: string;
  h: string;
}

let courant: Corpus | null = null;
let anciens = new Map<string, Ancien>();
let enCours: Promise<Corpus> | null = null;
let duree = CORPUS_DUREE_MS;
let limite = CORPUS_MAX_OFFRES;
let tailleLot = CORPUS_LOT;
let relectures = 0;

/** Pour les tests et les mesures. */
export function etatCorpus(): { relectures: number; presente: boolean; offres: number } {
  return { relectures, presente: courant !== null, offres: courant?.n ?? 0 };
}
export function perimerCorpus(): void {
  if (courant) courant.chargeLe = 0;
}
export function reglerDureeCorpus(ms: number): void {
  duree = ms;
}
export function reglerLotCorpus(n: number): void {
  tailleLot = n;
}
export function reglerLimiteCorpus(n: number): void {
  limite = n;
}
export function oublierCorpus(): void {
  courant = null;
  anciens = new Map();
}

function rendreLaMain(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Texte de recherche d'une enseigne : nom et slug, séparés ET collés. */
function texteEnseigne(nom: string, slug: string): string {
  const n = normaliserTexte(nom);
  const s = normaliserTexte(slug);
  return ` ${n} ${s} ${n.replace(/ /g, "")} ${s.replace(/ /g, "")} `;
}

interface LigneDeal {
  id: string;
  titre: string;
  categorie: string;
  enseigne_id: string | null;
}

async function relire(): Promise<Corpus> {
  relectures++;
  const enseignes = new Map<string, string>();
  for (const e of await query<{ id: string; nom: string; slug: string }>(
    "select id::text as id, nom, slug from enseignes"
  )) {
    enseignes.set(e.id, texteEnseigne(e.nom, e.slug));
  }

  const ids: string[] = [];
  const h: string[] = [];
  const mots = new Map<string, number[]>();
  const rayons = new Map<string, number[]>();
  const nouveaux = new Map<string, Ancien>();
  let apres = "0";

  for (;;) {
    const lot = await query<LigneDeal>(
      // `d.id` (et non `id`) : sans l'alias, ORDER BY prendrait la colonne de sortie, qui est du texte.
      `select d.id::text as id, d.titre, d.categorie, d.enseigne_id::text as enseigne_id
       from deals d
       where d.statut = 'publie' and d.supprime_le is null and d.id > $1::bigint
       order by d.id
       limit $2`,
      [apres, tailleLot]
    );
    if (lot.length === 0) break;
    for (const d of lot) {
      if (ids.length >= limite) {
        // Jamais une recherche partielle en silence : erreur explicite, journalisée.
        console.error(`[recherche] corpus refusé : plus de ${limite} offres publiées`);
        throw new Error(`Recherche indisponible : plus de ${limite} offres publiées.`);
      }
      const enseigne = d.enseigne_id !== null ? (enseignes.get(d.enseigne_id) ?? " ") : " ";
      const ancien = anciens.get(d.id);
      let texte: string;
      if (ancien && ancien.titre === d.titre && ancien.enseigne === enseigne) {
        texte = ancien.h;
      } else {
        texte = ` ${normaliserTexte(d.titre)} | ${enseigne}`;
      }
      nouveaux.set(d.id, { titre: d.titre, enseigne, h: texte });
      const position = ids.length;
      ids.push(d.id);
      h.push(texte);
      for (const mot of new Set(texte.split(" "))) {
        if (mot === "" || mot === "|") continue;
        const liste = mots.get(mot);
        if (liste) liste.push(position);
        else mots.set(mot, [position]);
      }
      const r = rayons.get(d.categorie);
      if (r) r.push(position);
      else rayons.set(d.categorie, [position]);
    }
    apres = (lot[lot.length - 1] as LigneDeal).id;
    if (lot.length < tailleLot) break;
    await rendreLaMain();
  }

  // Vocabulaire : mots du corpus par fréquence (40 000 au plus), puis mots de la liste.
  const frequences = [...mots].map(([mot, l]) => [mot, l.length] as const).sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1));
  const vocab = new Map<string, number>(frequences.slice(0, VOCABULAIRE_MAX_MOTS));
  for (const m of indexParDefaut().mots) if (!vocab.has(m)) vocab.set(m, 0);

  anciens = nouveaux;
  return { n: ids.length, ids, h, mots, rayons, vocabulaire: vocabulaireDepuis(vocab), chargeLe: Date.now() };
}

/**
 * Corpus à jour (au plus `duree` ms). Les recherches simultanées partagent la
 * même relecture ; une relecture qui échoue renvoie l'erreur à toutes.
 */
export async function corpusCourant(): Promise<Corpus> {
  if (courant && Date.now() - courant.chargeLe <= duree) return courant;
  enCours ??= relire()
    .then((c) => {
      courant = c;
      return c;
    })
    .finally(() => {
      enCours = null;
    });
  return enCours;
}
