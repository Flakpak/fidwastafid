// Alerte Discord de fin de run : requêtes refusées, robots.txt injoignables,
// domaines suspendus (lot SRC-1). Sort en code 1 si l'alerte ne part pas.

import { envoyerAlerte } from "./_lib/verifierDisparus.mjs";
import { lireIncidents, messageIncidents } from "./robots.mjs";

const { RUNNER_TEMP, RUN_URL, DISCORD_ALERTE_WEBHOOK } = process.env;
if (!RUNNER_TEMP) {
  console.error("Erreur : RUNNER_TEMP absent, incidents illisibles.");
  process.exit(1);
}
const message = messageIncidents(lireIncidents(RUNNER_TEMP), RUN_URL);
if (!message) {
  console.log("✅ Aucune requête refusée, aucun robots.txt injoignable, aucun domaine suspendu.");
} else {
  console.log(message);
  try {
    await envoyerAlerte(message, DISCORD_ALERTE_WEBHOOK);
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exitCode = 1;
  }
}
