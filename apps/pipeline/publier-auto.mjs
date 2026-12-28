// ============================================================
// FIDWASTAFID — Publication automatique des deals scrapés (lot SEO-2g)
// Usage : node publier-auto.mjs
//
// Étape de pipeline-quotidien.yml : après toutes les insertions (donc après
// la mise à jour de vu_le), avant expirer-auto-draft. Règles :
// _lib/publicationAuto.mjs et CONTRAT-V1 §3, vingt-quatrième amendement.
//
// Interrupteur : variable de dépôt AUTO_PUBLICATION. Toute valeur autre que
// « on » (absente comprise) : aucune écriture, et c'est journalisé.
//
// Aucun repli silencieux : toute erreur annule la transaction et fait sortir
// en code 1 (échec du job).
//
// Prérequis : variable d'env DATABASE_URL.
// ============================================================

import { appendFileSync } from "node:fs";
import { VERSION_REGLES } from "./_lib/publicationAuto.mjs";
import { etapePublierAuto } from "@fidwastafid/ingestion/lib/etapes.mjs";
import { demarrer } from "./_lib/acces.mjs";
import { lancerEtape, runDepuis } from "./_lib/collecteApi.mjs";
import { noterNonPubliees } from "./_lib/photosNonLues.mjs";

const interrupteur = process.env.AUTO_PUBLICATION;
if (interrupteur !== "on") {
  console.log(
    `::notice::Publication automatique désactivée (AUTO_PUBLICATION=${interrupteur ?? "non définie"}) — aucune écriture.`
  );
  process.exit(0);
}

const acces = demarrer();
acces.exigerBase();
let client = null;

function libelleMotifs(motifs) {
  const entrees = Object.entries(motifs);
  return entrees.length ? entrees.map(([m, n]) => `${m} ${n}`).join(", ") : "—";
}

let exitCode = 0;
try {
  let total;
  let nbProgrammes;
  let parVague = {};
  let resume;
  if (acces.mode === "api") {
    // L'activation explicite (AUTO_PUBLICATION=on) est déjà vérifiée ci-dessus et rappelée à l'API.
    const r = await lancerEtape(acces.api(), runDepuis(process.env.GITHUB_RUN_ID), "publier-auto", { auto_publication: "on" });
    total = r.total;
    nbProgrammes = r.programmes;
    parVague = r.par_vague;
    resume = r.resume;
  } else {
    client = await acces.ouvrirBase();
    const { decisions, resume: resumeBase } = await etapePublierAuto(client);
    const programmes = decisions.filter((d) => d.programme);
    for (const d of programmes) parVague[d.vague] = (parVague[d.vague] ?? 0) + 1;
    total = decisions.length;
    nbProgrammes = programmes.length;
    resume = resumeBase;
  }
  console.log(`✅ Publication automatique (règles ${VERSION_REGLES}) : ${nbProgrammes} programmé(s) sur ${total} brouillon(s).`);
  for (const [vague, n] of Object.entries(parVague).sort()) console.log(`   vague ${vague} : ${n} deal(s)`);
  for (const l of resume) {
    console.log(`   ${l.source} : ${l.programmes} programmé(s), ${l.ecartes} écarté(s) (${libelleMotifs(l.motifs)})`);
  }
  console.log(`RESUME_PUBLICATION_JSON=${JSON.stringify(resume)}`);
  noterNonPubliees(resume);

  if (process.env.GITHUB_STEP_SUMMARY) {
    const lignes = resume.map((l) => `| ${l.source} | ${l.programmes} | ${l.ecartes} | ${libelleMotifs(l.motifs)} |`);
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [`### Publication automatique (règles ${VERSION_REGLES})`, "", "| Source | Programmés | Écartés | Motifs |", "|---|---|---|---|", ...lignes, ""].join("\n")
    );
  }
} catch (err) {
  console.error("❌ Échec :", err.message);
  exitCode = 1;
} finally {
  await client?.end();
}
process.exit(exitCode);
