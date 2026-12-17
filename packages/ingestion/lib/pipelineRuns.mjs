// ============================================================
// FIDWASTAFID — pipeline_runs : historique persisté du scraping quotidien
// (lot supervision du 12/08/2026, migration 0020).
//
// Partagé entre insert-deals.mjs (cause 'rien_retenu'/'deja_en_base'/'ok' —
// le script a tourné, a un client pg ouvert et les quatre compteurs) et
// enregistrer-echec-scraping.mjs (cause 'injoignable' — le scraper n'a
// produit aucun fichier, insert-deals.mjs ne s'exécute jamais dans ce cas).
// Une seule fonction d'écriture pour ne jamais faire dériver les deux
// chemins d'un même schéma.
// ============================================================

import path from "node:path";

/**
 * Source depuis le nom de fichier d'extraction — tous les scrapers écrivent
 * `extractions/AAAA-MM-JJ_HH-mm_<source>.json` (même format, documenté dans
 * l'en-tête de chacun). Dernier segment séparé par "_", extension retirée.
 */
export function sourceDepuisFichier(fichier) {
  const base = path.basename(fichier, ".json");
  const segments = base.split("_");
  return segments[segments.length - 1];
}

/**
 * Correspondance des anciens noms de source (50ᵉ amendement, lot CONF-1). Le 12/12/2026,
 * l'échec de Bringo a été enregistré sous « bringo » au lieu de « bringo-casablanca » (nom lu
 * dans l'archive par insert-deals) : sa série d'échecs et le contrôle de 06:00 ne le voyaient pas.
 * Nom canonique unique : « bringo-casablanca ». L'unique ligne historique « bringo » (run
 * 48934438817) est renommée par la migration 0050 : aucune ligne perdue.
 */
export const ALIAS_SOURCES = { bringo: "bringo-casablanca" };

/** Nom canonique d'une source (les noms déjà canoniques sont rendus tels quels). */
export const sourceCanonique = (source) => ALIAS_SOURCES[source] ?? source;

/** Classification en une cause actionnable — voir migration 0020 pour le
 *  détail de chaque valeur. */
export function classifierCause({ retenus, inseres, partielCrawlDelay = false }) {
  if (retenus === 0) return "rien_retenu";
  // 52ᵉ amendement : lecture arrêtée par le budget de temps sous Crawl-delay. Ni échec ni alerte d'erreur.
  if (partielCrawlDelay) return "partiel_crawl_delay";
  if (inseres === 0) return "deja_en_base";
  return "ok";
}

/**
 * Écrit une ligne pipeline_runs. `runId` : GITHUB_RUN_ID côté CI (fourni
 * automatiquement par GitHub Actions) — 0 en local/manuel, jamais bloquant
 * (pas une clé d'unicité, seulement une référence pour retrouver le run).
 *
 * Trace de passage (lot SEO-2e, migration 0027) : `elementsLus`,
 * `plafondAtteint`, `interrompu`, `vus`. NULL quand le scraper n'a rien
 * produit (`injoignable`, enregistrer-echec-scraping.mjs) : « non mesuré »
 * n'est pas « zéro élément lu ».
 *
 * @param {import("pg").Client | import("pg").PoolClient} client
 * @param {{ source: string, cause: string, extraits: number, retenus: number, inseres: number, doublons: number,
 *   elementsLus?: number | null, plafondAtteint?: boolean | null, interrompu?: boolean | null, vus?: number | null }} run
 */
export async function enregistrerRun(
  client,
  {
    source,
    cause,
    extraits,
    retenus,
    inseres,
    doublons,
    elementsLus = null,
    plafondAtteint = null,
    interrompu = null,
    vus = null,
    runId: runIdFourni,
    // Mode API : un dépôt rejoué (même run, même source) ne crée pas de seconde ligne.
    uneSeuleLigneParRunEtSource = false,
  }
) {
  // Mode API : identifiant du run fourni. Mode direct : GITHUB_RUN_ID.
  const runId = runIdFourni ?? (Number(process.env.GITHUB_RUN_ID) || 0);
  await client.query(
    `insert into pipeline_runs
       (source, run_id, cause, extraits, retenus, inseres, doublons, elements_lus, plafond_atteint, interrompu, vus)
     select $1::text, $2::bigint, $3::text, $4::int, $5::int, $6::int, $7::int, $8::int, $9::boolean, $10::boolean, $11::int
      where not ($12::boolean and exists (select 1 from pipeline_runs p where p.run_id = $2 and p.source = $1))`,
    [sourceCanonique(source), runId, cause, extraits, retenus, inseres, doublons, elementsLus, plafondAtteint, interrompu, vus, uneSeuleLigneParRunEtSource]
  );
}
