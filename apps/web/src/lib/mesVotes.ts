import { MES_VOTES_MAX_IDS, type VoteSens } from "@fidwastafid/schemas";

/**
 * Votes du visiteur connecté pour ces offres, demandés par lots de MES_VOTES_MAX_IDS au plus : une liste retrouvée
 * (RETOUR-FIL-1) dépasse cette limite. `null` = connu et non voté ; un identifiant ABSENT du résultat n'a pas pu être lu
 * (lot refusé ou coupure) et peut être redemandé. Confort, jamais une erreur bloquante.
 */
export async function lireMesVotes(ids: readonly string[]): Promise<Record<string, VoteSens | null>> {
  const lots: (readonly string[])[] = [];
  for (let i = 0; i < ids.length; i += MES_VOTES_MAX_IDS) lots.push(ids.slice(i, i + MES_VOTES_MAX_IDS));
  const lus = await Promise.all(
    lots.map(async (lot): Promise<Record<string, VoteSens | null>> => {
      try {
        const res = await fetch(`/api/v1/deals/mes-votes?ids=${lot.join(",")}`);
        if (!res.ok) return {};
        const { votes } = (await res.json()) as { votes: Record<string, VoteSens> };
        return Object.fromEntries(lot.map((id) => [id, votes[id] ?? null]));
      } catch {
        return {};
      }
    })
  );
  return Object.assign({}, ...lus) as Record<string, VoteSens | null>;
}
