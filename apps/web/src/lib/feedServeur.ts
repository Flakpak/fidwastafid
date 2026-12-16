import type { Deal } from "@fidwastafid/schemas";
import { GET as getDealsHandler } from "../app/api/v1/deals/route.js";
import { GET as getCompteHandler } from "../app/api/v1/deals/compte/route.js";
import { construireParamsCompte, construireParamsFeed } from "./feedPagination.js";
import type { EtatFiltres } from "./filtresFeed.js";
import { DUREE_LISTE, NonMisEnCache, TAGS, enCache } from "./cacheDonnees.js";

/**
 * Premier rendu serveur du feed — extrait de app/page.tsx (lot SEO-3b) pour
 * être partagé avec /categorie/[slug], qui affiche le même feed et le même
 * filtre.
 *
 * Appel direct des handlers de route plutôt qu'un fetch HTTP vers soi-même :
 * pas de base URL à deviner (dev/Docker/Vercel ont des origines
 * différentes), et ça reste la même API que le web/mobile consomment
 * (CONTRAT-V1 : une seule porte d'entrée /api/v1).
 */
export interface DealsPage {
  data: Deal[];
  nextCursor: string | null;
}

/**
 * Tags du flux (lot CPU-1) : la catégorie filtrée, sinon l'accueil. Le flux
 * ne contient jamais de donnée propre à l'utilisateur (requête synthétique,
 * sans cookie) ; l'état voté est lu à part, hors cache.
 */
function tagsFlux(filtres: EtatFiltres): string[] {
  return [filtres.categorie ? TAGS.categorie(filtres.categorie) : TAGS.accueil];
}

export const fetchFeed = enCache(
  async (filtres: EtatFiltres): Promise<DealsPage> => {
    const params = construireParamsFeed(filtres);
    const response = await getDealsHandler(new Request(`http://localhost/api/v1/deals?${params.toString()}`));
    const body = (await response.json()) as DealsPage;
    const page = { data: body.data, nextCursor: body.nextCursor };
    if (!response.ok) throw new NonMisEnCache(page);
    return page;
  },
  "flux",
  { revalidate: DUREE_LISTE, tags: tagsFlux }
);

export const fetchTotal = enCache(
  async (filtres: EtatFiltres): Promise<number | null> => {
    const params = construireParamsCompte(filtres);
    const response = await getCompteHandler(new Request(`http://localhost/api/v1/deals/compte?${params.toString()}`));
    if (!response.ok) throw new NonMisEnCache(null);
    return ((await response.json()) as { total: number }).total;
  },
  "flux-total",
  { revalidate: DUREE_LISTE, tags: tagsFlux }
);

/** Les valeurs répétées (`?ville=A&ville=B`) sont réduites à la première :
 *  l'interface ne peut en produire qu'une, et les filtres restent à choix
 *  unique. */
export function versSearchParams(brut: Record<string, string | string[] | undefined>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(brut)) {
    const premiere = Array.isArray(valeur) ? valeur[0] : valeur;
    if (typeof premiere === "string") params.set(cle, premiere);
  }
  return params;
}
