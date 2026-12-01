// Résumé Discord de fin de run : plafonds atteints, disjoncteur, vérifications
// reportées (lot SRC-2). Muet s'il n'y a rien. Code 1 si l'envoi échoue.

import { lireResume, messageResume } from "./_lib/resumeRun.mjs";
import { envoyerAlerte } from "./_lib/verifierDisparus.mjs";

const { RUNNER_TEMP, RUN_URL, DISCORD_ALERTE_WEBHOOK } = process.env;
if (!RUNNER_TEMP) {
  console.error("Erreur : RUNNER_TEMP absent, résumé illisible.");
  process.exit(1);
}
const message = messageResume(lireResume(RUNNER_TEMP), RUN_URL);
if (!message) {
  console.log("✅ Aucun plafond atteint, rien à signaler.");
} else {
  console.log(message);
  try {
    await envoyerAlerte(message, DISCORD_ALERTE_WEBHOOK);
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exitCode = 1;
  }
}
