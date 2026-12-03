import {
  decisionEnPanne,
  deciderPipeline,
  deciderSauvegarde,
  MESSAGE_SECOURS,
} from "../../../.github/scripts/verrou-quotidien.mjs";
import { horsDoublons, RUNS_DOUBLONS, serieActuelle } from "../_lib/seriesSources.mjs";

let pass = 0;
let fail = 0;
function check(label, condition) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

const SOURCES = ["bringo-casablanca", "inwi", "universparadiscount", "kiabi", "carrefour", "ab-maroc", "aswakassalam"];
const runComplet = (runId, surcharge = {}) =>
  SOURCES.map((source) => ({ run_id: runId, source, cause: "deja_en_base", interrompu: false, ...surcharge }));
const pipeline = (lignes, { forcer = false, runCourant = "900" } = {}) =>
  deciderPipeline({ forcer, runCourant, sourcesAttendues: SOURCES, lignes });

console.log("verrou quotidien du pipeline (lot STAB-1)");
const deja = pipeline(runComplet("47040200023"));
check("déjà fait : run complet du jour → arrêt", deja.executer === false);
check("déjà fait : message explicite", deja.message === "::notice::run complet déjà effectué aujourd'hui (run 47040200023) : arrêt, aucune écriture");
check("pas fait : aucune ligne → exécution", pipeline([]).executer === true);
check("pas fait : run incomplet (une source manque) → exécution", pipeline(runComplet("1").slice(1)).executer === true);
check(
  "pas fait : une source injoignable → exécution",
  pipeline(runComplet("1").map((l, i) => (i === 0 ? { ...l, cause: "injoignable" } : l))).executer === true
);
check(
  "pas fait : une source interrompue → exécution",
  pipeline(runComplet("1").map((l, i) => (i === 0 ? { ...l, interrompu: true } : l))).executer === true
);
check("interrompu nul (scraper sans compteur) → compte comme terminé", pipeline(runComplet("1", { interrompu: null })).executer === false);
check("le run courant ne se bloque pas lui-même (relance)", pipeline(runComplet("900")).executer === true);
check(
  "deux runs incomplets ne font pas un run complet",
  pipeline([...runComplet("1").slice(0, 3), ...runComplet("2").slice(3)]).executer === true
);
const forcePipeline = pipeline(runComplet("47040200023"), { forcer: true });
check("forcer=true : run complet déjà fait → exécution", forcePipeline.executer === true);
check("forcer=true : message nommant le run ignoré", forcePipeline.message.includes("forcer=true") && forcePipeline.message.includes("47040200023"));

console.log("\nverrou quotidien de la sauvegarde (lot STAB-1)");
const sauvegarde = (runs, { forcer = false, evenement = "workflow_dispatch", runCourant = "900" } = {}) =>
  deciderSauvegarde({ forcer, evenement, runCourant, runs });
const faite = sauvegarde([{ id: 47025128460, backup: "success" }], { evenement: "schedule" });
check("déjà faite : backup réussi du jour → arrêt", faite.executer === false && faite.secours === false);
check("déjà faite : message explicite", faite.message === "::notice::sauvegarde déjà réussie aujourd'hui (run 47025128460) : arrêt");
check("pas faite : aucun run → exécution", sauvegarde([]).executer === true);
check("pas faite : backup en échec → exécution", sauvegarde([{ id: 1, backup: "failure" }]).executer === true);
check("pas faite : backup sauté par le verrou (skipped) → exécution", sauvegarde([{ id: 1, backup: "skipped" }]).executer === true);
check("pas faite : backup encore en cours (null) → exécution", sauvegarde([{ id: 1, backup: null }]).executer === true);
check("le run courant ne se bloque pas lui-même", sauvegarde([{ id: 900, backup: "success" }]).executer === true);
const secours = sauvegarde([{ id: 1, backup: "failure" }], { evenement: "schedule" });
check("pas faite, secours de 10:07 → exécution signalée", secours.executer && secours.secours && secours.message.includes(MESSAGE_SECOURS));
check("pas faite, pg_cron (dispatch) → exécution sans signal de secours", sauvegarde([]).secours === false);
const forceSauvegarde = sauvegarde([{ id: 47025128460, backup: "success" }], { forcer: true });
check("forcer=true : sauvegarde déjà faite → exécution", forceSauvegarde.executer && forceSauvegarde.message.includes("forcer=true"));

const panne = decisionEnPanne(new Error("HTTP 503\ndétail"));
check("verrou illisible → exécution AVEC avertissement", panne.executer && panne.message.startsWith("::warning::") && panne.message.includes("HTTP 503") && !panne.message.includes("détail"));

console.log("\nséries d'échecs hors runs doublons (lot STAB-1)");
const ab = [
  { run_id: "47040200023", cause: "deja_en_base" },
  { run_id: "47036712395", cause: "deja_en_base" },
  ...Array.from({ length: 13 }, (_, i) => ({ run_id: String(100 - i), cause: "deja_en_base" })),
  { run_id: "50", cause: "ok" },
];
check("run doublon déclaré : 47036712395 (03/12)", RUNS_DOUBLONS.some((r) => r.runId === "47036712395" && r.jour === "2026-12-03"));
check("ab-maroc : 15 avec le doublon", serieActuelle(ab.map((r) => r.cause)).serie === 15);
check("ab-maroc : 14 hors doublon", serieActuelle(horsDoublons(ab).map((r) => r.cause)).serie === 14);
check("aucune ligne retirée hors doublon", horsDoublons(ab.filter((r) => r.run_id !== "47036712395")).length === ab.length - 1);
check("run_id numérique reconnu", horsDoublons([{ run_id: 47036712395, cause: "ok" }]).length === 0);
check("série : dernier 'ok' → aucune", serieActuelle(["ok", "deja_en_base"]) === null);

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
