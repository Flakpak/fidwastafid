// Petits fichiers JSON partagés par les étapes d'un run (processus distincts), dans RUNNER_TEMP. Hors GitHub : rien n'est écrit.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function lireFichierRun(nom, dossier = process.env.RUNNER_TEMP || null) {
  const chemin = dossier && join(dossier, nom);
  return chemin && existsSync(chemin) ? JSON.parse(readFileSync(chemin, "utf8")) : {};
}

export function completerFichierRun(nom, ajout, dossier = process.env.RUNNER_TEMP || null) {
  if (dossier) writeFileSync(join(dossier, nom), JSON.stringify({ ...lireFichierRun(nom, dossier), ...ajout }));
}
