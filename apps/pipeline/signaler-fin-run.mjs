// ============================================================
// FIDWASTAFID — Message Discord unique de fin de run (lot CONF-1, 50ᵉ amendement)
// Remplace signaler-robots.mjs et signaler-run.mjs dans le workflow : un seul
// message, toujours envoyé (« run complet / partiel / échoué »), construit par
// _lib/messageFinRun.mjs. Code 1 si l'envoi échoue.
//
// Entrées : RUNNER_TEMP (incidents du robot, résumé du run), RUN_ID et RUN_URL,
// DATABASE_URL (lignes pipeline_runs du run), SOURCES_ATTENDUES, STEPS_JSON
// (toJSON(steps) du job), DISCORD_ALERTE_WEBHOOK.
// Base illisible : le message part quand même, avec la mention de l'erreur.
// ============================================================

import { lireBilanRun } from "@fidwastafid/ingestion/lib/lectures.mjs";
import { analyserIncidents, etapesAvalEnEchec, evaluerSources, lireSourcesAttendues, messageFinRun, separerEditions } from "./_lib/messageFinRun.mjs";
import { ligneAnomalie } from "./_lib/plafondInsertion.mjs";
import { lignesPhotosNonLues } from "./_lib/photosNonLues.mjs";
import { lireAlertes, lireResume } from "./_lib/resumeRun.mjs";
import { envoyerAlerte } from "./_lib/verifierDisparus.mjs";
import { lireIncidents } from "./robots.mjs";
import { creerAcces, ErreurConfiguration } from "./_lib/acces.mjs";
import { lireBilanRun as lireBilanApi } from "./_lib/collecteApi.mjs";

const { RUNNER_TEMP, RUN_ID, RUN_URL, DISCORD_ALERTE_WEBHOOK, DATABASE_URL, SOURCES_ATTENDUES, STEPS_JSON } = process.env;
if (!RUNNER_TEMP) {
  console.error("Erreur : RUNNER_TEMP absent, incidents illisibles.");
  process.exit(1);
}

const attendues = lireSourcesAttendues(SOURCES_ATTENDUES);
const notes = [];

// Le message de fin de run part toujours : une configuration d'accès invalide est signalée dedans, pas par un arrêt.
let acces = null;
try {
  acces = creerAcces();
} catch (err) {
  if (!(err instanceof ErreurConfiguration)) throw err;
  notes.push(`⚠️ accès aux données : ${err.message}`);
}

let etapes = {};
try {
  etapes = STEPS_JSON ? JSON.parse(STEPS_JSON) : {};
} catch (err) {
  notes.push(`⚠️ résultats des étapes illisibles : ${err.message}`);
}

if (etapes.sources_retirees?.outcome === "failure") notes.push("⚠️ contrôle quotidien des sources retirées en échec (voir le journal du run)");

let lignes = [];
if (!acces) {
  // configuration invalide : déjà signalée ci-dessus
} else if (acces.mode === "api" ? !RUN_ID : !DATABASE_URL || !RUN_ID) {
  notes.push(acces.mode === "api" ? "⚠️ pipeline_runs non lu : RUN_ID absent." : "⚠️ pipeline_runs non lu : DATABASE_URL ou RUN_ID absent.");
} else if (acces.mode === "api") {
  try {
    lignes = await lireBilanApi(acces.api(), Number(RUN_ID));
  } catch (err) {
    notes.push(`⚠️ pipeline_runs illisible : ${err.message}`);
  }
} else {
  let client = null;
  try {
    client = await acces.ouvrirBase();
    lignes = await lireBilanRun(client, RUN_ID);
  } catch (err) {
    notes.push(`⚠️ pipeline_runs illisible : ${err.message}`);
  } finally {
    await client?.end().catch(() => {});
  }
}

// Amendement 56 : alerte d'anomalie, sans arrêt (total des insertions de toutes les sources du run).
const anomalie = ligneAnomalie(lignes.reduce((n, l) => n + (Number(l.inseres) || 0), 0));
if (anomalie) notes.push(anomalie);

const incidents = analyserIncidents(lireIncidents(RUNNER_TEMP));
const sources = evaluerSources({ attendues, lignes, etapes, incidents });
const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
const { editions, reste } = separerEditions(lireResume(RUNNER_TEMP));
const message = messageFinRun({
  jour,
  run: RUN_URL,
  sources,
  incidents,
  aval: etapesAvalEnEchec(etapes),
  alertes: lireAlertes(RUNNER_TEMP),
  photos: lignesPhotosNonLues(RUNNER_TEMP),
  resume: [...notes, ...reste],
  mode: acces?.mode ?? "configuration invalide",
});
for (const texte of [message, ...editions]) {
  console.log(texte);
  try {
    await envoyerAlerte(texte, DISCORD_ALERTE_WEBHOOK);
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exitCode = 1;
  }
}
