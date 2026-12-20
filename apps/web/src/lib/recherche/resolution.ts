import { query } from "@fidwastafid/db";
import { indexParDefaut } from "./equivalentsIndex.js";
import { motsDeSaisie, sqlNormaliser } from "./normalisation.js";
import { avecMotsCollés, planDebut, planFautes, planMots, type Morceau, type Niveau } from "./plan.js";
import { conditionRecherche, JOINTURE_RECHERCHE, type Resolue } from "./sql.js";

/**
 * UNE SEULE fonction décide du niveau et des mots (amendement 61) : la liste,
 * le total et le rendu serveur passent tous par `resoudreRecherche`.
 *
 * Niveaux, dans l'ordre, en passant au suivant SEULEMENT si aucune offre
 * publiée ne correspond (calcul sans les autres filtres) :
 *   a) mots entiers et équivalents ; b) début de mot ; c) faute de frappe.
 * Le curseur de pagination porte le niveau retenu (`imposer`) : la page 2
 * suit toujours la règle de la page 1.
 */

// ---------------------------------------------------------------------------
// Vocabulaire des titres (niveau c) : lu en base, gardé 1 heure, taille bornée
// ---------------------------------------------------------------------------
export const VOCABULAIRE_DUREE_MS = 60 * 60 * 1000;
export const VOCABULAIRE_MAX_MOTS = 40_000;

let vocabulaire: { jusqua: number; mots: Map<string, number> } | null = null;
let enCours: Promise<Map<string, number>> | null = null;

async function lireVocabulaire(): Promise<Map<string, number>> {
  const mots = new Map<string, number>();
  const titres = await query<{ w: string; n: number }>(
    `select w, count(*)::int as n
     from deals d
     cross join lateral unnest(string_to_array(${sqlNormaliser("d.titre")}, ' ')) as w
     where d.statut = 'publie' and d.supprime_le is null and w <> ''
     group by w
     order by n desc, w
     limit $1`,
    [VOCABULAIRE_MAX_MOTS]
  );
  for (const t of titres) mots.set(t.w, t.n);
  const enseignes = await query<{ w: string }>(
    `select distinct w
     from enseignes
     cross join lateral unnest(string_to_array(${sqlNormaliser("nom")} || ' ' || ${sqlNormaliser("slug")}, ' ')) as w
     where w <> ''`
  );
  for (const e of enseignes) mots.set(e.w, (mots.get(e.w) ?? 0) + 1);
  // Mots de la liste d'équivalents : connus, jamais corrigés, candidats possibles.
  for (const m of indexParDefaut().mots) if (!mots.has(m)) mots.set(m, 0);
  return mots;
}

async function vocabulaireCourant(): Promise<Map<string, number>> {
  const maintenant = Date.now();
  if (vocabulaire && vocabulaire.jusqua > maintenant) return vocabulaire.mots;
  enCours ??= lireVocabulaire()
    .then((mots) => {
      vocabulaire = { jusqua: Date.now() + VOCABULAIRE_DUREE_MS, mots };
      return mots;
    })
    .finally(() => {
      enCours = null;
    });
  return enCours;
}

/** Pour les tests : oublie le vocabulaire gardé en mémoire. */
export function oublierVocabulaire(): void {
  vocabulaire = null;
}

// ---------------------------------------------------------------------------

async function existeOffrePubliee(r: Resolue): Promise<boolean> {
  if (r.vide) return false;
  const values: unknown[] = [];
  const lier = (v: unknown): string => {
    values.push(v);
    return `$${values.length}`;
  };
  const cond = conditionRecherche(r, lier);
  const lignes = await query<{ ok: boolean }>(
    `select exists (
       select 1
       from deals d
       left join enseignes e on e.id = d.enseigne_id
       ${JOINTURE_RECHERCHE}
       where d.statut = 'publie' and d.supprime_le is null and ${cond}
     ) as ok`,
    values
  );
  return lignes[0]?.ok === true;
}

function resolue(niveau: Niveau, plans: Morceau[][]): Resolue {
  return { niveau, plans, vide: false };
}

/**
 * `imposer` : niveau lu dans un curseur de pagination — aucune décision
 * n'est refaite. `null` si aucune recherche n'est demandée.
 */
export async function resoudreRecherche(saisie: string | null, imposer?: Niveau): Promise<Resolue | null> {
  if (saisie === null) return null;
  const mots = motsDeSaisie(saisie);
  if (mots.length === 0) return { niveau: "a", plans: [], vide: true };

  const index = indexParDefaut();
  const a = resolue("a", avecMotsCollés(mots, (m) => planMots(m, index)));
  if (imposer === "a") return a;
  const planB = (): Resolue => resolue("b", avecMotsCollés(mots, (m) => planDebut(m)));
  if (imposer === "b") return planB();
  if (imposer === "c") {
    const vocab = await vocabulaireCourant();
    const c = avecMotsCollés(mots, (m) => planFautes(m, index, vocab));
    return resolue("c", c.length > 0 ? c : a.plans);
  }

  if (await existeOffrePubliee(a)) return a;
  const b = planB();
  if (await existeOffrePubliee(b)) return b;
  const vocab = await vocabulaireCourant();
  const plansC = avecMotsCollés(mots, (m) => planFautes(m, index, vocab));
  if (plansC.length > 0) {
    const c = resolue("c", plansC);
    if (await existeOffrePubliee(c)) return c;
  }
  // Aucun niveau ne donne d'offre : le niveau a, qui renvoie 0 (jamais une approximation).
  return a;
}
