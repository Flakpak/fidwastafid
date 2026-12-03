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

import pg from "pg";
import { decisionEnPanne, deciderPipeline, ecrireSortie } from "../../.github/scripts/verrou-quotidien.mjs";

/** Lignes du jour marocain, tous runs confondus. */
export const SQL_LIGNES_DU_JOUR = `select run_id::text, source, cause, interrompu
  from public.pipeline_runs
  where (cree_le at time zone 'UTC')::date = public.jour_maroc()`;

async function lireLignes() {
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL?.includes("supabase.co") ? { rejectUnauthorized: false } : false,
  });
  await client.connect();
  try {
    return (await client.query(SQL_LIGNES_DU_JOUR)).rows;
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
