// Garde anti-doublon des workflows déclenchés par pg_cron (lot CRON-1).
//
// Sur un run planifié, cherche un run du même workflow déclenché aujourd'hui
// par workflow_dispatch et non annulé. Trouvé : le run planifié est ignoré.
// Sur tout autre événement, rien n'est cherché : le run s'exécute.
//
// Si l'API GitHub ne répond pas, le run s'exécute AVEC un avertissement :
// mieux vaut un run en double qu'une sauvegarde manquante.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** @param {{ id: number, event: string, conclusion: string | null, created_at: string }[]} runs */
export function runDeclenche(runs, jour) {
  return (
    runs.find(
      (r) => r.event === "workflow_dispatch" && r.conclusion !== "cancelled" && r.created_at >= `${jour}T00:00:00Z`
    ) ?? null
  );
}

/** Décision pure : `lister(jour)` renvoie les runs, ou lève. */
export function decider(evenement, maintenant, lister) {
  if (evenement !== "schedule") return { executer: true, message: null };
  const jour = maintenant.toISOString().slice(0, 10);
  let run;
  try {
    run = runDeclenche(lister(jour), jour);
  } catch (err) {
    return {
      executer: true,
      message: `::warning::Garde anti-doublon indisponible (${String(err.message).split("\n")[0]}) : exécution par le cron GitHub`,
    };
  }
  return run
    ? { executer: false, message: `::notice::Déjà déclenché par pg_cron (run ${run.id}) : run planifié ignoré` }
    : { executer: true, message: "::warning::Aucun déclenchement pg_cron trouvé aujourd'hui : exécution par le cron GitHub" };
}

function listerRuns(depot, workflow) {
  return (jour) => {
    const chemin = `repos/${depot}/actions/workflows/${workflow}/runs?event=workflow_dispatch&per_page=100&created=${encodeURIComponent(`>=${jour}T00:00:00Z`)}`;
    return JSON.parse(execFileSync("gh", ["api", chemin], { encoding: "utf8" })).workflow_runs;
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { DEPOT, WORKFLOW, EVENEMENT, GITHUB_OUTPUT } = process.env;
  const { executer, message } = decider(EVENEMENT, new Date(), listerRuns(DEPOT, WORKFLOW));
  if (message) console.log(message);
  appendFileSync(GITHUB_OUTPUT, `executer=${executer ? "oui" : "non"}\n`);
}
