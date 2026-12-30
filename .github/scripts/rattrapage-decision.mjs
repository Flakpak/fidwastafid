// rattrapage-decision.mjs — RATTRAPAGE-1 (77ᵉ amendement) : parmi les sources muettes des jobs de collecte, lesquelles ce job
// peut relire. Une source n'est relue que d'une machine d'un AUTRE fournisseur que celle de l'échec ; sinon elle passe au
// job suivant, sans aucune requête. Fournisseur inconnu, d'un côté ou de l'autre : jamais tenu pour différent.
//
// Env : MUETTES (une liste JSON par ligne, une par job de collecte), LIMITE (échéance du premier job, en ms, ou vide).
// Sorties : a_lire, reste (listes JSON), limite (heure, en ms, après laquelle plus aucune lecture ne commence ni ne continue).
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FICHIER_MACHINE, INCONNU } from "./machine.mjs";

/** Temps de lecture et d'insertion, pour les deux jobs ensemble : le reste des 25 minutes va à l'installation et à la publication. */
export const DUREE_LECTURES_MS = 18 * 60_000;

export function lireMuettes(texte) {
  const vues = new Map();
  for (const ligne of String(texte ?? "").split("\n").map((l) => l.trim()).filter(Boolean)) {
    for (const m of JSON.parse(ligne)) if (!vues.has(m.source)) vues.set(m.source, m);
  }
  return [...vues.values()];
}

export function decider(muettes, machine) {
  const autre = (m) => machine.fournisseur !== INCONNU && m.fournisseur !== INCONNU && m.fournisseur !== machine.fournisseur;
  return { aLire: muettes.filter(autre), reste: muettes.filter((m) => !autre(m)) };
}

export const echeance = (limite, maintenant) => Math.min(Number(limite) || Infinity, maintenant + DUREE_LECTURES_MS);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const machine = JSON.parse(readFileSync(join(process.env.RUNNER_TEMP, FICHIER_MACHINE), "utf8"));
  const { aLire, reste } = decider(lireMuettes(process.env.MUETTES), machine);
  const noms = (l) => l.map((m) => `${m.source} (${m.fournisseur})`).join(", ") || "aucune";
  console.log(`Machine : ${machine.fournisseur}, ${machine.region}. À relire ici : ${noms(aLire)}. Non relues ici, même fournisseur ou fournisseur inconnu : ${noms(reste)}.`);
  appendFileSync(process.env.GITHUB_OUTPUT, `a_lire=${JSON.stringify(aLire)}\nreste=${JSON.stringify(reste)}\nlimite=${echeance(process.env.LIMITE, Date.now())}\n`);
}
