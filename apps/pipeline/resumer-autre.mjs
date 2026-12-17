// Dimanche (UTC) : origines absentes de categories-origine.mjs qui ont produit
// des « Autre » sur 7 jours, dans le résumé Discord du run (lot CLS-1).

import { compterOrigines, messageOrigines } from "./_lib/categories-origine.mjs";
import { lireAutres } from "@fidwastafid/ingestion/lib/lectures.mjs";
import { noterResume } from "./_lib/resumeRun.mjs";
import { demarrer } from "./_lib/acces.mjs";
import { lireAutres as lireAutresApi } from "./_lib/collecteApi.mjs";

if (new Date().getUTCDay() !== 0) {
  console.log("Résumé des « Autre » : le dimanche seulement.");
  process.exit(0);
}
const acces = demarrer();
acces.exigerBase();
let client = null;
try {
  let rows;
  if (acces.mode === "api") rows = await lireAutresApi(acces.api());
  else {
    client = await acces.ouvrirBase();
    rows = await lireAutres(client);
  }
  const message = messageOrigines(compterOrigines(rows));
  if (message) noterResume({ autre: message });
  else console.log(`${rows.length} « Autre » sur 7 jours, rien à signaler.`);
} catch (err) {
  console.error("❌ Échec :", err.message);
  process.exitCode = 1;
} finally {
  await client?.end();
}
