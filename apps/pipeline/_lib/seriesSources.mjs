// ============================================================
// FIDWASTAFID — Séries d'échecs par source (verifier-sources-mortes.mjs) et
// runs déclarés doublons (lot STAB-1, 03/12/2026).
//
// pipeline_runs et runs_qualite n'ont aucun champ pour marquer un doublon
// (pipeline_runs.cause est contraint, aucune colonne libre) : un run doublon
// est déclaré ICI, nommé, daté et journalisé (docs/INCIDENTS.md, 03/12/2026),
// sans qu'aucune ligne soit supprimée. Ses lignes sont retirées du calcul
// des séries : sans cela, chaque série « déjà en base » prenait +1.
// Le verrou de run quotidien (STAB-1) empêche un nouveau doublon ; cette
// liste ne doit plus s'allonger.
// Jumelle SQL : analytique.runs_doublons (migration 0047, DATA-1b), qui écarte
// ces runs de la qualité des sources ; concordance vérifiée par apps/web/tests/unit.ts.
// ============================================================

/** Runs déclarés doublons : `runId` (= pipeline_runs.run_id, run GitHub). */
export const RUNS_DOUBLONS = [
  {
    runId: "47036712395",
    jour: "2026-12-03",
    motif:
      "cron de secours GitHub parti à 04:38 UTC, avant pg_cron (run 47040200023 à 05:07) : pipeline exécuté deux fois",
  },
];

const IDS_DOUBLONS = new Set(RUNS_DOUBLONS.map((r) => r.runId));

/** Lignes hors runs doublons. */
export function horsDoublons(lignes) {
  return lignes.filter((l) => !IDS_DOUBLONS.has(String(l.run_id)));
}

/** Série de runs consécutifs (depuis le plus récent) partageant la même
 *  cause non-'ok'. `causes` déjà triées du plus récent au plus ancien. */
export function serieActuelle(causes) {
  // « partiel_crawl_delay » (52ᵉ amendement) et « coupee » (65ᵉ : source coupée exprès) ne sont pas des échecs :
  // ils remettent la série à zéro comme « ok ».
  if (causes.length === 0 || ["ok", "partiel_crawl_delay", "coupee"].includes(causes[0])) return null;
  const cause = causes[0];
  let serie = 0;
  for (const c of causes) {
    if (c !== cause) break;
    serie++;
  }
  return { cause, serie };
}
