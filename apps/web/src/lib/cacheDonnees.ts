import { revalidateTag, unstable_cache } from "next/cache";
import { query } from "@fidwastafid/db";

/**
 * Cache des données publiques (lot CPU-1, option A) — les pages HTML restent
 * dynamiques (CSP à nonce par requête, CONTRAT-V1 §9 ; lien admin résolu côté
 * serveur), seules leurs LECTURES DE DONNÉES sans session sont mises en cache
 * (Data Cache de Next, persistant sur Vercel), avec des tags pour la
 * revalidation ciblée.
 *
 * Règles :
 * - jamais une donnée propre à un utilisateur (session, votes personnels) :
 *   ces lectures restent hors cache, à chaque requête ;
 * - durée 1 h au plus (fiches, enseignes), 15 min pour l'accueil et les
 *   listes : une écriture faite hors de l'application (pipeline, pg_cron)
 *   apparaît au plus tard à l'échéance, même sans revalidation explicite ;
 * - une valeur mise en cache doit être sérialisable en JSON sans perte
 *   (chaînes ISO, nombres, booléens) — jamais un Date ni un Buffer ;
 * - un échec (exception) n'est jamais mis en cache : unstable_cache ne
 *   mémorise que les retours normaux.
 */

/**
 * Hors du serveur Next (tests d'intégration et scripts qui appellent les
 * handlers directement), il n'existe ni Data Cache ni contexte de requête :
 * unstable_cache et revalidateTag y lèvent une exception. `NEXT_RUNTIME` est
 * remplacé À LA COMPILATION par Next dans tout bundle serveur ("nodejs") :
 * dans l'application construite, cette valeur est donc toujours vraie, jamais
 * lue à l'exécution — aucun repli possible en production. Hors Next, la
 * lecture est faite directement et l'invalidation n'a rien à invalider.
 */
const DANS_NEXT = Boolean(process.env.NEXT_RUNTIME);

/** Fiches deal, enseignes. */
export const DUREE_FICHE = 3600;
/** Accueil, listes, compteurs. */
export const DUREE_LISTE = 900;

export const TAGS = {
  /** Toute donnée publique mise en cache — n'est invalidé que par une action
   *  rare qui touche des données affichées partout (pseudo modifié, compte
   *  supprimé), jamais par une vague de publication ni une action d'admin. */
  tout: "publiques",
  /** Flux et compteurs de l'accueil, deals des pages événement, compteurs
   *  par catégorie et par enseigne (pied de page, filtres), chiffres du concept. */
  accueil: "accueil",
  /** Liste des enseignes (nom, slug). */
  enseignes: "enseignes",
  sitemap: "sitemap",
  deal: (publicId: string) => `deal:${publicId}`,
  enseigne: (slug: string) => `enseigne:${slug}`,
  categorie: (categorie: string) => `categorie:${categorie}`,
} as const;

/**
 * Levée par une lecture dont le résultat ne doit PAS être mis en cache
 * (réponse d'erreur d'un handler, par exemple) : `enCache` la rattrape et
 * renvoie `valeur` à l'appelant, exactement comme sans cache, sans rien
 * mémoriser.
 */
export class NonMisEnCache<T> extends Error {
  constructor(readonly valeur: T) {
    super("Résultat non mis en cache.");
  }
}

/**
 * Enveloppe une lecture publique dans le Data Cache. La clé = `cle` + les
 * arguments sérialisés ; les tags sont calculés à partir des arguments.
 * `TAGS.tout` est toujours ajouté.
 */
export function enCache<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  cle: string,
  options: { revalidate: number; tags: (...args: A) => string[] }
): (...args: A) => Promise<R> {
  return async (...args: A) => {
    try {
      if (!DANS_NEXT) return await fn(...args);
      return await unstable_cache(() => fn(...args), [cle, JSON.stringify(args)], {
        revalidate: options.revalidate,
        tags: [TAGS.tout, ...options.tags(...args)],
      })();
    } catch (err) {
      if (err instanceof NonMisEnCache) return err.valeur as R;
      throw err;
    }
  };
}

/**
 * Tags touchés par un changement sur ces deals : leur fiche, leur enseigne,
 * leur catégorie, l'accueil et les sitemaps. Lit l'état COURANT en base
 * (deal supprimé compris) : pour un changement d'enseigne ou de catégorie,
 * l'appelant combine les tags lus avant ET après l'écriture.
 */
export async function tagsDeals(publicIds: readonly string[]): Promise<string[]> {
  if (publicIds.length === 0) return [];
  const rows = await query<{ public_id: string; enseigne_slug: string | null; categorie: string | null }>(
    `select d.public_id, e.slug as enseigne_slug, d.categorie
       from deals d left join enseignes e on e.id = d.enseigne_id
      where d.public_id = any($1)`,
    [Array.from(new Set(publicIds))]
  );
  const tags = new Set<string>([TAGS.accueil, TAGS.sitemap]);
  for (const id of publicIds) tags.add(TAGS.deal(id));
  for (const r of rows) {
    if (r.enseigne_slug) tags.add(TAGS.enseigne(r.enseigne_slug));
    if (r.categorie) tags.add(TAGS.categorie(r.categorie));
  }
  return [...tags];
}

/**
 * Invalide ces tags : entrées du Data Cache ET réponses gardées par le CDN
 * Vercel sous le même tag (en-tête Vercel-Cache-Tag des sitemaps) — sur
 * Vercel, revalidateTag purge les deux.
 */
export function revaliderTags(tags: Iterable<string>): string[] {
  const uniques = [...new Set(tags)];
  if (DANS_NEXT) for (const tag of uniques) revalidateTag(tag);
  return uniques;
}

/** Raccourci : invalide tout ce qu'un changement sur ces deals touche. */
export async function revaliderDeals(publicIds: readonly string[]): Promise<string[]> {
  return revaliderTags(await tagsDeals(publicIds));
}

/**
 * À appeler par une route d'écriture juste avant de renvoyer sa réponse :
 * si elle a réussi (2xx), invalide les tags des deals touchés, plus
 * `tagsAvant` (tags lus avant l'écriture, pour un deal qui change
 * d'enseigne ou de catégorie). Renvoie la réponse telle quelle.
 */
export async function apresEcritureDeals<R extends Response>(
  reponse: R,
  publicIds: readonly string[],
  tagsAvant: readonly string[] = []
): Promise<R> {
  if (reponse.ok) revaliderTags([...tagsAvant, ...(await tagsDeals(publicIds))]);
  return reponse;
}
