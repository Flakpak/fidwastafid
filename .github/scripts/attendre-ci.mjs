// attendre-ci.mjs — CI-ECO : avant de publier une image depuis main, attend que ci.yml ait réussi pour CE commit.
// Cas courant (arbre déjà prouvé par la PR) : ci.yml finit en une minute, avant la construction de l'image. Sinon le passage
// complet de main doit réussir d'abord. Échec, annulation, absence ou attente trop longue : rien n'est publié.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** État du verdict (job openapi-check) de la dernière exécution : "oui", "non" ou "attente". */
export function etat(execution, jobs) {
  if (!execution) return "attente";
  const verdict = jobs.find((j) => j.name === "openapi-check");
  if (verdict?.status === "completed") return verdict.conclusion === "success" ? "oui" : "non";
  return execution.status === "completed" ? "non" : "attente";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY: depot, GITHUB_SHA: commit } = process.env;
  const api = (c) => JSON.parse(execFileSync("gh", ["api", c], { encoding: "utf8", maxBuffer: 1 << 28 }));
  const fin = Date.now() + 40 * 60_000;
  let erreurs = 0;
  for (;;) {
    try {
      const x = api(`repos/${depot}/actions/workflows/ci.yml/runs?head_sha=${commit}&event=push&per_page=20`).workflow_runs.sort((a, b) => b.id - a.id)[0];
      const e = etat(x, x ? api(`repos/${depot}/actions/runs/${x.id}/jobs?per_page=100`).jobs : []);
      if (e === "oui") { console.log(`essais réussis ou déjà prouvés pour ${commit} (exécution ${x.id})`); break; }
      if (e === "non") { console.error(`::error::essais de main en échec pour ${commit} (exécution ${x.id}) : rien n'est publié`); process.exit(1); }
      erreurs = 0;
    } catch (e) {
      if (++erreurs >= 5) { console.error(`::error::résultat des essais illisible : rien n'est publié (${String(e.message).split("\n")[0]})`); process.exit(1); }
    }
    if (Date.now() > fin) { console.error("::error::essais de main non terminés après 40 minutes : rien n'est publié"); process.exit(1); }
    await new Promise((r) => setTimeout(r, 15_000));
  }
}
