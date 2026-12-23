import { sqlNormaliser } from "./normalisation.js";
import type { Morceau, Niveau } from "./plan.js";

/**
 * Construction du SQL de recherche. Toute valeur issue de la saisie (ou de la
 * liste) passe en PARAMÈTRE LIÉ ; les seules chaînes interpolées sont des
 * constantes de ce module (alias, expressions de normalisation).
 *
 * Mots entiers : les titres et enseignes sont normalisés puis comparés mot à
 * mot (tableau de mots, ou sous-chaîne bornée par des espaces pour une
 * expression). Aucune expression régulière construite avec la saisie.
 */

/**
 * Recherche résolue : le niveau retenu et ses plans. Un plan est une liste de
 * morceaux (ET) ; plusieurs plans sont des variantes (OU) : la saisie telle
 * quelle, puis chaque paire de mots voisins collée (« mon jouet » → « monjouet »,
 * pour une enseigne écrite en un seul mot).
 */
export interface Resolue {
  niveau: Niveau;
  plans: Morceau[][];
  /** Saisie sans aucun mot exploitable (symboles, émojis) : ne correspond à rien. */
  vide: boolean;
  /**
   * Identifiants des offres trouvées en mémoire (RECH-1b) : la liste et le
   * total les reçoivent en un seul paramètre lié. Absent : comparaison SQL.
   */
  ids?: string[];
}

/** Enseigne : nom et slug, séparés ET collés (« mon jouet », « monjouet »), calculés une fois par enseigne. */
const HAY_ENSEIGNE =
  `' ' || ${sqlNormaliser("nom")} || ' ' || ${sqlNormaliser("slug")} || ' ' || ` +
  `replace(${sqlNormaliser("nom")}, ' ', '') || ' ' || replace(${sqlNormaliser("slug")}, ' ', '') || ' '`;

/**
 * Jointures à ajouter APRÈS `deals d left join enseignes e` quand une
 * recherche est active. `offset 0` empêche le planificateur de recopier
 * l'expression à chaque usage : le texte normalisé d'une offre est calculé
 * une seule fois par ligne.
 */
export const JOINTURE_RECHERCHE = `
  left join (select id, ${HAY_ENSEIGNE} as h from enseignes offset 0) rech_e on rech_e.id = d.enseigne_id
  cross join lateral (
    select x.h, string_to_array(x.h, ' ') as w
    from (select (' ' || ${sqlNormaliser("d.titre")} || ' | ' || coalesce(rech_e.h, ' ')) as h offset 0) x
  ) rech
`;

export type Lieur = (valeur: unknown) => string;

function conditionMorceau(m: Morceau, lier: Lieur): string {
  const alternatives: string[] = [];
  if (m.prefixe) {
    for (const p of m.phrases) alternatives.push(`strpos(rech.h, ${lier(` ${p}`)}) > 0`);
  } else {
    const mots = m.phrases.filter((p) => !p.includes(" "));
    const expressions = m.phrases.filter((p) => p.includes(" "));
    if (mots.length > 0) alternatives.push(`rech.w && ${lier(mots)}::text[]`);
    for (const e of expressions) alternatives.push(`strpos(rech.h, ${lier(` ${e} `)}) > 0`);
  }
  for (const r of m.rayons) alternatives.push(`d.categorie = ${lier(r)}`);
  return alternatives.length > 0 ? `(${alternatives.join(" or ")})` : "false";
}

/** Condition WHERE d'une recherche résolue (suppose JOINTURE_RECHERCHE présente). */
export function conditionRecherche(r: Resolue, lier: Lieur): string {
  // Comparaison en mémoire : un seul paramètre lié (tableau d'identifiants) ; zéro identifiant = zéro résultat.
  if (r.ids) return r.ids.length === 0 ? "false" : `d.id = any(${lier(r.ids)}::bigint[])`;
  const plans = r.plans.filter((p) => p.length > 0);
  if (r.vide || plans.length === 0) return "false";
  const ou = plans.map((p) => `(${p.map((m) => conditionMorceau(m, lier)).join(" and ")})`);
  return ou.length === 1 ? (ou[0] as string) : `(${ou.join(" or ")})`;
}
