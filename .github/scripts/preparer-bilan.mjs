// preparer-bilan.mjs — SRC-8 : ce que le message de fin de collecte doit savoir d'un job, rangé dans un dossier transmis ensuite
// par artefact (.github/actions/bilan-job). Lu par apps/pipeline/_lib/bilansJobs.mjs. Aucune dépendance : il tourne aussi quand
// l'installation du job a échoué. Aucun secret : des étapes, seul le résultat est gardé, jamais les sorties.
//
// usage : STEPS_JSON=<toJSON(steps)> RUNNER_TEMP=<dossier du job> node preparer-bilan.mjs <dossier du bilan>
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Fichiers écrits par les étapes de la collecte : résumé, alertes, photos, machine, rattrapage, incidents du robot. */
export const FICHIERS = ["fidwastafid-resume.json", "fidwastafid-alertes.json", "fidwastafid-photos-causes.json", "fidwastafid-photos-nombres.json", "fidwastafid-machine.json", "fidwastafid-muettes.json", "fidwastafid-rattrapage.json", "fidwastafid-robots/incidents.jsonl"];

const { STEPS_JSON, RUNNER_TEMP } = process.env;
const dossier = process.argv[2];
if (!dossier || !RUNNER_TEMP || !STEPS_JSON) {
  console.error("::error::preparer-bilan : dossier, RUNNER_TEMP et STEPS_JSON sont obligatoires.");
  process.exit(1);
}
const etapes = Object.fromEntries(Object.entries(JSON.parse(STEPS_JSON)).map(([id, e]) => [id, { outcome: e?.outcome ?? null }]));
rmSync(dossier, { recursive: true, force: true });
mkdirSync(dossier, { recursive: true });
for (const f of FICHIERS) {
  if (!existsSync(join(RUNNER_TEMP, f))) continue;
  mkdirSync(dirname(join(dossier, f)), { recursive: true });
  copyFileSync(join(RUNNER_TEMP, f), join(dossier, f));
}
// En dernier : sans ce fichier, le bilan est tenu pour illisible.
writeFileSync(join(dossier, "etapes.json"), JSON.stringify(etapes));
console.log(`Bilan du job : ${Object.keys(etapes).length} étape(s) suivie(s).`);
