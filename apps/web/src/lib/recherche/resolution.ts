import { corpusCourant } from "./corpus.js";
import { indexParDefaut } from "./equivalentsIndex.js";
import { trouverIds } from "./memoire.js";
import { motsDeSaisie } from "./normalisation.js";
import { avecMotsCollés, planDebut, planFautes, planMots, type Morceau, type Niveau } from "./plan.js";
import type { Resolue } from "./sql.js";

/**
 * UNE SEULE fonction décide du niveau et des mots (amendement 61) : la liste,
 * le total et le rendu serveur passent tous par `resoudreRecherche`.
 *
 * Niveaux, dans l'ordre, en passant au suivant SEULEMENT si aucune offre
 * publiée ne correspond (calcul sans les autres filtres) :
 *   a) mots entiers et équivalents ; b) début de mot ; c) faute de frappe.
 * Le curseur de pagination porte le niveau retenu (`imposer`) : la page 2
 * suit toujours la règle de la page 1.
 *
 * RECH-1b : la comparaison se fait sur le corpus en mémoire (`corpus.ts`).
 * Pour les offres publiées (le cas du site), la liste et le total reçoivent
 * les identifiants trouvés. Pour un autre statut (API publique : `expire`),
 * le NIVEAU est choisi de la même façon sur le corpus, mais les offres sont
 * comparées en SQL avec les mêmes plans (`ids` absent) : au plus une requête
 * lente.
 */

async function resoudre(mots: string[], imposer?: Niveau): Promise<Resolue> {
  const corpus = await corpusCourant();
  const index = indexParDefaut();
  const evaluer = (niveau: Niveau, plans: Morceau[][]): Resolue => ({
    niveau,
    plans,
    vide: false,
    ids: trouverIds(corpus, plans),
  });

  const a = (): Resolue => evaluer("a", avecMotsCollés(mots, (m) => planMots(m, index)));
  const b = (): Resolue => evaluer("b", avecMotsCollés(mots, (m) => planDebut(m)));
  const c = (): Resolue | null => {
    const plans = avecMotsCollés(mots, (m) => planFautes(m, index, corpus.vocabulaire));
    return plans.length > 0 ? evaluer("c", plans) : null;
  };

  if (imposer === "a") return a();
  if (imposer === "b") return b();
  if (imposer === "c") return c() ?? a();

  const ra = a();
  if (ra.ids && ra.ids.length > 0) return ra;
  const rb = b();
  if (rb.ids && rb.ids.length > 0) return rb;
  const rc = c();
  if (rc?.ids && rc.ids.length > 0) return rc;
  // Aucun niveau ne donne d'offre : le niveau a, qui renvoie 0 (jamais une approximation).
  return ra;
}

/**
 * `imposer` : niveau lu dans un curseur de pagination — aucune décision
 * n'est refaite. `null` si aucune recherche n'est demandée.
 */
export async function resoudreRecherche(
  saisie: string | null,
  imposer?: Niveau,
  statut = "publie"
): Promise<Resolue | null> {
  if (saisie === null) return null;
  const mots = motsDeSaisie(saisie);
  if (mots.length === 0) return { niveau: "a", plans: [], vide: true, ids: [] };
  const r = await resoudre(mots, imposer);
  if (statut === "publie") return r;
  // Autre statut : mêmes plans, comparés en SQL (le corpus ne contient que des offres publiées).
  return { niveau: r.niveau, plans: r.plans, vide: false };
}
