import { decider } from "../../../.github/scripts/garde-cron.mjs";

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

const MAINTENANT = new Date("2026-12-02T11:30:00Z");
const run = (surcharge = {}) => ({
  id: 42,
  event: "workflow_dispatch",
  conclusion: "success",
  created_at: "2026-12-02T03:07:04Z",
  ...surcharge,
});
const sur = (runs) => decider("schedule", MAINTENANT, () => runs);

console.log("garde anti-doublon des workflows planifiés (lot CRON-1)");
const trouve = sur([run()]);
check("dispatch du jour trouvé → run planifié ignoré", trouve.executer === false);
check("message de notice exact", trouve.message === "::notice::Déjà déclenché par pg_cron (run 42) : run planifié ignoré");

const absent = sur([]);
check("aucun dispatch → exécution", absent.executer === true);
check(
  "message d'avertissement exact",
  absent.message === "::warning::Aucun déclenchement pg_cron trouvé aujourd'hui : exécution par le cron GitHub"
);

check("dispatch annulé → exécution", sur([run({ conclusion: "cancelled" })]).executer === true);
check("dispatch annulé puis dispatch valide → ignoré", sur([run({ conclusion: "cancelled" }), run({ id: 43 })]).message.includes("run 43"));
check("dispatch encore en cours (conclusion null) → ignoré", sur([run({ conclusion: null })]).executer === false);
check("dispatch de la veille → exécution", sur([run({ created_at: "2026-12-01T23:59:59Z" })]).executer === true);
check("dispatch à 00:00:00 UTC → ignoré", sur([run({ created_at: "2026-12-02T00:00:00Z" })]).executer === false);
check("run planifié du jour (schedule) → exécution", sur([run({ event: "schedule" })]).executer === true);

let appels = 0;
const dispatch = decider("workflow_dispatch", MAINTENANT, () => {
  appels++;
  return [run()];
});
check("événement workflow_dispatch → exécution, sans recherche", dispatch.executer && dispatch.message === null && appels === 0);

const panne = decider("schedule", MAINTENANT, () => {
  throw new Error("HTTP 503");
});
check("API indisponible → exécution AVEC avertissement", panne.executer && panne.message.startsWith("::warning::") && panne.message.includes("HTTP 503"));

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
