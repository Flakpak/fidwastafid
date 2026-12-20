// ============================================================
// FIDWASTAFID — Expiration des deals publiés dont la date de fin est passée (lot SEO-2b)
// Usage : node expirer-publies.mjs
//
// Deuxième étape du run quotidien, juste après expirer-auto-draft.mjs.
// Fait générateur (audit SEO du 22/11/2026) : aucun code ne faisait passer
// un deal `publie` en `expire` à l'échéance de sa date de fin — 18 deals
// restaient affichés comme actifs, certains depuis avril.
//
// CONTRAT-V1 §1 : un deal expiré garde son URL à vie (HTTP 200, jamais de
// suppression). Un deal passé par `publie` reste un actif SEO
// (`deals_protection.protege` = true via son historique d'audit) : il
// reste dans le sitemap, sans noindex.
//
// La requête et la règle de date vivent dans _lib/expirerPublies.mjs. Ici :
// lecture de `now()` et UPDATE dans la MÊME transaction, sans aucun calcul
// de date côté Node.
//
// Aucun repli silencieux : toute erreur annule la transaction et fait
// sortir en code 1 (échec du job).
//
// Prérequis : variable d'env DATABASE_URL (connection string Postgres).
// ============================================================

import { etapeExpirerPublies } from "@fidwastafid/ingestion/lib/etapes.mjs";
import { demarrer } from "./_lib/acces.mjs";
import { lancerEtape, runDepuis } from "./_lib/collecteApi.mjs";

const acces = demarrer();
acces.exigerBase();

let client = null;
let exitCode = 0;
try {
  let resultat;
  if (acces.mode === "api") {
    resultat = await lancerEtape(acces.api(), runDepuis(process.env.GITHUB_RUN_ID), "expirer-publies");
  } else {
    client = await acces.ouvrirBase();
    console.log("🔌 Connecté à la base.");
    // Transaction, now()::text et UPDATE : packages/ingestion/lib/etapes.mjs (partagé avec l'API).
    resultat = await etapeExpirerPublies(client);
  }
  const { instant, jour, expires } = resultat;

  console.log(`✅ ${expires.length} deal(s) publié(s) expiré(s) (instant de référence ${instant}, jour marocain ${jour}).`);
  for (const publicId of expires) console.log(`   - ${publicId}`);
} catch (err) {
  console.error("❌ Échec :", err.message);
  exitCode = 1;
} finally {
  await client?.end();
}
process.exit(exitCode);
