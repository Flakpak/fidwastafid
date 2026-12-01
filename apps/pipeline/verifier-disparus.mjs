// ============================================================
// FIDWASTAFID — Expiration des deals disparus chez l'enseigne (lot SEO-2f)
// Usage : node verifier-disparus.mjs [--dry-run]
//
// Règles et requêtes : _lib/verifierDisparus.mjs. --dry-run : vraies requêtes
// HTTP, transaction en LECTURE SEULE, aucune écriture, toutes les décisions
// en sortie (JSON), aucune alerte.
//
// Aucun repli silencieux : une erreur annule la transaction et sort en code 1 ;
// une alerte Discord qui ne part pas sort en code 1 (les écritures restent).
//
// Prérequis : DATABASE_URL ; DISCORD_ALERTE_WEBHOOK hors --dry-run.
// ============================================================

import pg from "pg";
import { jourMaroc } from "@fidwastafid/schemas";
import { noterResume } from "./_lib/resumeRun.mjs";
import {
  appliquer,
  chargerCandidats,
  creerOuvreur,
  enVigueur,
  envoyerAlerte,
  evaluer,
  messageAlerte,
  messageReportees,
  PREMIER_JOUR,
} from "./_lib/verifierDisparus.mjs";

const aBlanc = process.argv.includes("--dry-run");

// Le cron GitHub de secours peut lancer le pipeline le jour de la fusion.
if (!aBlanc && !enVigueur(jourMaroc())) {
  console.log(`::notice::Expiration des deals disparus en vigueur à partir du ${PREMIER_JOUR} : étape ignorée.`);
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error("Erreur : variable d'environnement DATABASE_URL manquante.");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
});

let code = 0;
try {
  await client.connect();
  // Lecture close avant les requêtes HTTP : aucune transaction ouverte pendant
  // plusieurs minutes.
  await client.query("begin read only");
  const selection = await chargerCandidats(client);
  await client.query("commit");
  console.log(`🔎 ${selection.candidats.length} candidat(s) sur ${selection.totalCandidats}${aBlanc ? " — à blanc" : ""}.`);

  const reportees = messageReportees(selection);
  if (reportees && !aBlanc) noterResume({ verifications: reportees });

  const { verifications, sources } = await evaluer(selection, { ouvrirUrl: creerOuvreur() });
  for (const [nom, s] of Object.entries(sources)) console.log(`   ${nom} : ${JSON.stringify(s)}`);

  if (aBlanc) {
    const decisions = verifications.map(({ deal, reponse: { texte: _texte, ...reponse }, offre, decision }) => ({
      source: deal.source,
      publicId: deal.public_id,
      titre: deal.titre,
      age: Math.round(deal.age * 10) / 10,
      url: deal.lien,
      prix: deal.prix,
      prixNormal: Number(deal.prix_normal),
      ...reponse,
      offre,
      decision,
    }));
    console.log(`DECISIONS_JSON=${JSON.stringify(decisions)}`);
  } else {
    await client.query("begin");
    const { expirations, misesAJour, revus } = await appliquer(client, verifications);
    await client.query("commit");
    console.log(`✅ ${expirations} deal(s) expiré(s), ${misesAJour} prix mis à jour, ${revus} revu(s), ${verifications.length} vérification(s) tracée(s).`);
    const message = messageAlerte(sources);
    if (message) await envoyerAlerte(message, process.env.DISCORD_ALERTE_WEBHOOK);
  }
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("❌ Échec :", err.message);
  code = 1;
} finally {
  await client.end();
}
process.exit(code);
