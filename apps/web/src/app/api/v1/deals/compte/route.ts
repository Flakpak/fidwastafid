import { NextResponse } from "next/server";
import { query } from "@fidwastafid/db";
import { lireFiltres } from "../../_lib/dealsFilters.js";
import { requeteTotal, type TotalDeals } from "../../_lib/dealsTotal.js";
import { idsEvenement } from "../../_lib/hubs.js";
import { totalListeEvenement } from "../../_lib/listeEvenement.js";

export const runtime = "nodejs";

/**
 * GET /api/v1/deals/compte — public, sans auth.
 *
 * Septième amendement conscient de la liste fermée d'endpoints
 * (CONTRAT-V1 §4). Mêmes paramètres de filtre que `GET /api/v1/deals`
 * (statut, enseigne, ville, categorie, type, q), aucune pagination : la
 * réponse est le nombre de deals que CETTE liste renverrait.
 *
 * Endpoint séparé et non champ ajouté à `GET /api/v1/deals` : la feuille de
 * filtres annonce le nombre de résultats pendant que l'utilisateur compose sa
 * sélection, AVANT de l'appliquer — donc sans recharger la liste. Le coller à
 * la liste imposerait de télécharger une page de deals à chaque option cochée.
 *
 * Segment statique sous `/deals` : il prime sur `[publicId]` dans le routeur
 * Next, et ne peut de toute façon pas entrer en collision avec un public_id
 * (nanoid de 10 caractères — CONTRAT-V1 §1).
 */
export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const filtres = lireFiltres(searchParams);

  const compter = async (parmi: string[] | null): Promise<number> => {
    const { text, values } = requeteTotal(filtres, parmi);
    const rows = await query<TotalDeals>(text, values);
    return rows[0]?.total ?? 0;
  };

  if (!filtres.evenement) return NextResponse.json({ total: await compter(null) } satisfies TotalDeals);

  // Page événement (amendement 54) : nombre de cartes que la liste affichera.
  const { annonces, autres } = await idsEvenement(filtres.evenement);
  const rattachees = await compter(annonces);
  return NextResponse.json({ total: totalListeEvenement(rattachees, await compter(autres)) } satisfies TotalDeals);
}
