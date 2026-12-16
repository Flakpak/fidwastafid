import { TAILLE_PAGE } from "../../../../lib/feedPagination.js";

/**
 * Les deux parties de la liste d'une page événement (amendement 54) : les
 * offres rattachées, paginées par TAILLE_PAGE ; si elles sont moins nombreuses
 * pour les filtres choisis, un complément d'offres non rattachées jusqu'à ce
 * total. `lire` porte les filtres : les mêmes pour les deux parties.
 */
export async function partiesListeEvenement<T>(
  ids: { annonces: string[]; autres: string[] },
  suite: boolean,
  lire: (parmi: string[], limit: number, premiere: boolean) => Promise<{ data: T[]; nextCursor: string | null }>
): Promise<{ data: T[]; nextCursor: string | null; complement: T[] }> {
  const page = await lire(ids.annonces, TAILLE_PAGE, !suite);
  const manque = !suite && !page.nextCursor ? TAILLE_PAGE - page.data.length : 0;
  const complement = manque > 0 ? (await lire(ids.autres, manque, true)).data : [];
  return { ...page, complement };
}

/** Nombre de cartes affichables : les rattachées, complétées jusqu'à TAILLE_PAGE. */
export function totalListeEvenement(rattachees: number, autres: number): number {
  return rattachees >= TAILLE_PAGE ? rattachees : Math.min(TAILLE_PAGE, rattachees + autres);
}
