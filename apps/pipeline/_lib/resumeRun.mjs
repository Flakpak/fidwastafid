// Résumé Discord du run (lot SRC-2) : les étapes sont des processus distincts,
// leurs lignes passent par un fichier de RUNNER_TEMP. Envoi : signaler-run.mjs.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { completerFichierRun, lireFichierRun } from "./fichierRun.mjs";

const chemin = (dossier) => join(dossier, "fidwastafid-resume.json");

export function lireResume(dossier) {
  return dossier && existsSync(chemin(dossier)) ? JSON.parse(readFileSync(chemin(dossier), "utf8")) : {};
}

/** Ajoute des lignes { clé: texte } ; une clé déjà présente est remplacée. */
export function noterResume(lignes, dossier = process.env.RUNNER_TEMP || null) {
  for (const texte of Object.values(lignes)) console.log(`::warning::${texte}`);
  if (dossier && Object.keys(lignes).length > 0) {
    writeFileSync(chemin(dossier), JSON.stringify({ ...lireResume(dossier), ...lignes }));
  }
}

const ALERTES = "fidwastafid-alertes.json";
/** Alertes du run : placées en tête du message de fin de run, avant ce que la limite de Discord peut couper (lot SOURCES-2). */
export function noterAlerte(cle, texte, dossier) {
  console.log(`::warning::${texte}`);
  completerFichierRun(ALERTES, { [cle]: texte }, dossier);
}
export const lireAlertes = (dossier) => Object.values(lireFichierRun(ALERTES, dossier));

/** Message Discord, ou null si rien à signaler. */
export function messageResume(lignes, run = "") {
  const textes = Object.values(lignes);
  if (textes.length === 0) return null;
  return ["📋 fidwastafid — résumé du run", run, ...textes].filter(Boolean).join("\n").slice(0, 2000);
}
