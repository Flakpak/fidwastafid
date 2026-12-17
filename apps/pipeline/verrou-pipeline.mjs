// Verrou de run quotidien du pipeline (lot STAB-1, 03/12/2026).
//
// Au démarrage du workflow : un run complet réussi existe-t-il déjà dans
// pipeline_runs pour le jour marocain (public.jour_maroc()) ? Si oui, le
// workflow s'arrête sans rien écrire, sauf FORCER=true (workflow_dispatch).
// Décision pure : .github/scripts/verrou-quotidien.mjs (deciderPipeline).
//
// Lecture seule : aucune écriture, quelle que soit la décision.
// Env : DATABASE_URL, SOURCES_ATTENDUES (liste du workflow), FORCER,
// GITHUB_RUN_ID, GITHUB_OUTPUT.

import { lireLignesDuJour, SQL_LIGNES_DU_JOUR } from "@fidwastafid/ingestion/lib/lectures.mjs";
import { demarrer } from "./_lib/acces.mjs";
import { lireLignesDuJour as lireLignesApi } from "./_lib/collecteApi.mjs";
import { decisionEnPanne, deciderPipeline, ecrireSortie } from "../../.github/scripts/verrou-quotidien.mjs";

// Requête partagée avec l'API (GET /runs/jour) : packages/ingestion/lib/lectures.mjs.
export { SQL_LIGNES_DU_JOUR };

// Mode inconnu ou secrets d'ingestion absents : arrêt immédiat, message clair (jamais une décision « en panne »).
const acces = demarrer();

async function lireLignes() {
  // Mode « api » : API injoignable = même décision qu'une base injoignable (decisionEnPanne). Attente 429 bornée
  // à 1 minute : ce job a 10 minutes au total.
  if (acces.mode === "api") return lireLignesApi(acces.api({ attente429Max: 60_000 }));
  const client = await acces.ouvrirBase();
  try {
    return await lireLignesDuJour(client);
  } finally {
    await client.end();
  }
}

const forcer = process.env.FORCER === "true";
const sourcesAttendues = (process.env.SOURCES_ATTENDUES ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

let decision;
try {
  if (sourcesAttendues.length === 0) throw new Error("SOURCES_ATTENDUES vide");
  decision = deciderPipeline({
    forcer,
    runCourant: process.env.GITHUB_RUN_ID ?? null,
    sourcesAttendues,
    lignes: forcer ? [] : await lireLignes(),
  });
} catch (err) {
  decision = decisionEnPanne(err);
}

if (process.env.GITHUB_OUTPUT) ecrireSortie(process.env.GITHUB_OUTPUT, decision);
else console.log(decision.message);
