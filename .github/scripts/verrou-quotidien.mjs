// Verrous de run quotidien (lot STAB-1, 03/12/2026, trente-neuvième amendement).
//
// Remplace la garde anti-doublon de CRON-1 (garde-cron.mjs). Le 03/12, le cron
// de secours GitHub du pipeline est parti à 04:38, avant pg_cron (05:07) : la
// garde ne cherchait qu'un déclenchement pg_cron déjà fait, pas un run déjà
// effectué, et le pipeline a tourné deux fois. Un verrou regarde ce qui a été
// FAIT ce jour-là, quel que soit le déclencheur.
//
//   - pipeline : un run complet réussi existe-t-il déjà pour le jour marocain
//     (pipeline_runs) ? Lu par apps/pipeline/verrou-pipeline.mjs.
//   - sauvegarde : un run de db-backup.yml dont le job `backup` a réussi
//     existe-t-il déjà aujourd'hui ? Lu ici, par l'API GitHub.
//
// Jour marocain = jour UTC (GMT permanent, public.jour_maroc()).
// `forcer=true` (workflow_dispatch) passe outre le verrou.
// Verrou illisible (base ou API en panne) : le run s'exécute AVEC un
// avertissement — mieux vaut un doublon qu'un run manquant.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const MESSAGE_PIPELINE = "run complet déjà effectué aujourd'hui";
const MESSAGE_SAUVEGARDE = "sauvegarde déjà réussie aujourd'hui";
export const MESSAGE_SECOURS = "sauvegarde faite par le secours de 10:07";

/**
 * Run complet réussi : une ligne pipeline_runs pour CHAQUE source attendue,
 * aucune 'injoignable', aucune interrompue. Le run courant ne compte pas
 * (une relance du même run reste possible).
 *
 * @param {{ forcer: boolean, runCourant: string | null, sourcesAttendues: string[],
 *   lignes: { run_id: string, source: string, cause: string, interrompu: boolean | null }[] }} p
 */
export function deciderPipeline({ forcer, runCourant, sourcesAttendues, lignes }) {
  const parRun = new Map();
  for (const l of lignes) {
    const id = String(l.run_id);
    if (id === String(runCourant)) continue;
    if (!parRun.has(id)) parRun.set(id, []);
    parRun.get(id).push(l);
  }
  const complet = [...parRun].find(
    ([, ls]) =>
      sourcesAttendues.every((s) => ls.some((l) => l.source === s)) &&
      ls.every((l) => l.cause !== "injoignable" && l.interrompu !== true)
  );
  if (forcer) {
    return {
      executer: true,
      message: `::notice::forcer=true : verrou ignoré${complet ? ` (run complet ${complet[0]} déjà fait aujourd'hui)` : ""}`,
    };
  }
  if (complet) return { executer: false, message: `::notice::${MESSAGE_PIPELINE} (run ${complet[0]}) : arrêt, aucune écriture` };
  return { executer: true, message: "::notice::Aucun run complet aujourd'hui : exécution" };
}

/**
 * @param {{ forcer: boolean, evenement: string, runCourant: string | null,
 *   runs: { id: number | string, backup: string | null }[] }} p
 *   `runs` : runs de db-backup.yml créés aujourd'hui, avec la conclusion de leur job `backup`.
 */
export function deciderSauvegarde({ forcer, evenement, runCourant, runs }) {
  const faite = runs.find((r) => String(r.id) !== String(runCourant) && r.backup === "success");
  if (forcer) {
    return {
      executer: true,
      secours: false,
      message: `::notice::forcer=true : verrou ignoré${faite ? ` (sauvegarde ${faite.id} déjà réussie aujourd'hui)` : ""}`,
    };
  }
  if (faite) return { executer: false, secours: false, message: `::notice::${MESSAGE_SAUVEGARDE} (run ${faite.id}) : arrêt` };
  if (evenement === "schedule") {
    return { executer: true, secours: true, message: `::warning::Aucune sauvegarde réussie aujourd'hui : ${MESSAGE_SECOURS}` };
  }
  return { executer: true, secours: false, message: "::notice::Aucune sauvegarde réussie aujourd'hui : exécution" };
}

/** Lecture en panne : exécution avec avertissement. */
export function decisionEnPanne(err) {
  return {
    executer: true,
    secours: false,
    message: `::warning::Verrou quotidien illisible (${String(err?.message ?? err).split("\n")[0]}) : exécution`,
  };
}

function runsSauvegardeDuJour(depot, workflow, jour) {
  const gh = (chemin) => JSON.parse(execFileSync("gh", ["api", chemin], { encoding: "utf8" }));
  const runs = gh(
    `repos/${depot}/actions/workflows/${workflow}/runs?per_page=100&created=${encodeURIComponent(`>=${jour}T00:00:00Z`)}`
  ).workflow_runs;
  return runs.map((r) => {
    const job = gh(`repos/${depot}/actions/runs/${r.id}/jobs?per_page=100`).jobs.find((j) => j.name === "backup");
    return { id: r.id, backup: job?.conclusion ?? null };
  });
}

/** Écrit la décision dans $GITHUB_OUTPUT. */
export function ecrireSortie(fichier, { executer, secours = false, message }) {
  if (message) console.log(message);
  appendFileSync(fichier, `executer=${executer ? "oui" : "non"}\nsecours=${secours ? "oui" : "non"}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { DEPOT, WORKFLOW, EVENEMENT, FORCER, GITHUB_RUN_ID, GITHUB_OUTPUT } = process.env;
  const forcer = FORCER === "true";
  let decision;
  try {
    const jour = new Date().toISOString().slice(0, 10);
    decision = deciderSauvegarde({
      forcer,
      evenement: EVENEMENT,
      runCourant: GITHUB_RUN_ID ?? null,
      runs: forcer ? [] : runsSauvegardeDuJour(DEPOT, WORKFLOW, jour),
    });
  } catch (err) {
    decision = decisionEnPanne(err);
  }
  ecrireSortie(GITHUB_OUTPUT, decision);
}
