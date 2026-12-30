// ============================================================
// FIDWASTAFID — Clôture du rattrapage (lot RATTRAPAGE-1, 77ᵉ amendement)
//
// Une source muette dont l'échec a été mis de côté par la collecte ne doit jamais rester sans résultat : si le rattrapage n'a
// pas eu lieu, a échoué ou a été coupé, son échec « injoignable » est enregistré ici, avant l'examen des séries
// (verifier-sources-mortes.mjs). Une source qui a déjà son résultat n'est pas touchée. Aucune requête vers une enseigne.
//
// Env : BILANS_DOSSIER (un sous-dossier par job de collecte), GITHUB_RUN_ID.
// ============================================================
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { creerAcces } from "./_lib/acces.mjs";
import { enregistrerEchec, lireBilanRun, runDepuis } from "./_lib/collecteApi.mjs";
import { lireMuettes } from "./_lib/rattrapage.mjs";

/** @returns {Promise<string[]>} sources dont l'échec vient d'être enregistré */
export async function cloturer({ muettes, lignes, enregistrer }) {
  const faites = new Set(lignes.map((l) => l.source));
  const aFaire = [...new Set(muettes.map((m) => m.source))].filter((s) => !faites.has(s));
  for (const source of aFaire) await enregistrer(source);
  return aFaire;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const racine = process.env.BILANS_DOSSIER;
  const muettes = racine && existsSync(racine) ? readdirSync(racine).flatMap((job) => lireMuettes(join(racine, job))) : [];
  if (muettes.length === 0) {
    console.log("Aucune source muette mise de côté par la collecte.");
    process.exit(0);
  }
  try {
    const run = runDepuis(process.env.GITHUB_RUN_ID);
    const api = creerAcces().api();
    const faites = await cloturer({ muettes, lignes: await lireBilanRun(api, run), enregistrer: (s) => enregistrerEchec(api, run, s, "injoignable") });
    console.log(`Muettes de la collecte : ${muettes.map((m) => m.source).join(", ")}. Échec enregistré ici : ${faites.join(", ") || "aucun, toutes ont leur résultat"}.`);
  } catch (err) {
    console.error(`::error::clôture du rattrapage : ${err.message}`);
    process.exit(1);
  }
}
