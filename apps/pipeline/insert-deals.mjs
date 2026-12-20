// ============================================================
// FIDWASTAFID — Insertion des deals extraits en base (schéma v2) — MODE DIRECT
// Usage : node insert-deals.mjs deals-extraits.json
//
// Depuis DATA-3a, la logique vit dans le module partagé @fidwastafid/ingestion
// (traiterDepot), appelé aussi par l'API d'ingestion. Ce script ne garde que ce
// qui est propre au pipeline : lire l'archive et sa trace, ouvrir la base, exécuter
// les effets immédiatement (image chez l'enseigne puis stockage, description de la
// fiche Bringo), budget du run dans RUNNER_TEMP, purge à 30 jours des écartés.
//
// Prérequis : variable d'env DATABASE_URL (connection string Postgres).
// ============================================================

import { readFileSync } from "node:fs";
import pg from "pg";
import { traiterImage, storageDisponible, bilanImages } from "./images.mjs";
import { extraireDescription } from "./fiche-produit.mjs";
import { resoudreFichierArgument } from "./argv.mjs";
import { sourceDepuisFichier } from "./_lib/pipelineRuns.mjs";
import { lireTrace } from "./_lib/traceScraper.mjs";
import { creerBudget } from "./_lib/plafondInsertion.mjs";
import { noterResume } from "./_lib/resumeRun.mjs";
import { traiterDepot } from "@fidwastafid/ingestion/lib/traiterDepot.mjs";

const THROTTLE_FICHE_MS = 500;
let dernierFetchFiche = 0;

/** Throttle 500ms minimum entre deux requêtes de fiche produit (politesse). */
async function attendreThrottleFiche() {
  const attente = THROTTLE_FICHE_MS - (Date.now() - dernierFetchFiche);
  if (attente > 0) await new Promise((r) => setTimeout(r, attente));
  dernierFetchFiche = Date.now();
}

/** Effets du mode direct : exécutés immédiatement, comme avant DATA-3a. */
export function creerEffetsDirects(client) {
  return {
    image: storageDisponible() ? (photoUrl, publicId) => traiterImage({ photo_url: photoUrl }, publicId, client) : undefined,
    async description(lien) {
      await attendreThrottleFiche();
      return { texte: await extraireDescription(lien) };
    },
    bilanImages,
  };
}

const USAGE = "Usage : node insert-deals.mjs deals-extraits.json";
const resolution = resoudreFichierArgument(process.argv.slice(2), USAGE);
if (!resolution.ok) {
  console.error(`Erreur : ${resolution.message}`);
  process.exit(1);
}
const { fichier } = resolution;

if (!process.env.DATABASE_URL) {
  console.error("Erreur : variable d'environnement DATABASE_URL manquante.");
  process.exit(1);
}

const deals = JSON.parse(readFileSync(fichier, "utf8"));
// Trace de passage du scraper (lot SEO-2e) : exigée, sans elle le run échoue.
const trace = lireTrace(fichier);

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  // Supabase exige SSL ; un Postgres local sur VPS n'en aura pas forcément.
  ssl: process.env.DATABASE_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
});

try {
  await client.connect();
  const effets = creerEffetsDirects(client);
  const dealsAvecPhoto = deals.filter((d) => d.photo_url).length;
  if (dealsAvecPhoto > 0 && !effets.image) {
    console.log(
      `⚠️  SUPABASE_URL et/ou SUPABASE_SECRET_KEY manquant(s) — ` +
        `traitement image sauté pour les ${dealsAvecPhoto} deal(s) avec photo_url (image_key restera NULL).`
    );
  }
  await traiterDepot(client, {
    source: sourceDepuisFichier(fichier),
    runId: Number(process.env.GITHUB_RUN_ID) || 0,
    archive: deals,
    trace,
    budget: ({ actifs, enseigne }) => creerBudget({ enseigne, actifs, dossier: process.env.RUNNER_TEMP || null }),
    effets,
    purgerEcartes: true,
    noter: noterResume,
  });
} catch (err) {
  console.error("❌ Échec :", err.message);
  if (err.message.includes("check constraint")) {
    console.error(
      "\n💡 Une contrainte CHECK a bloqué l'insertion (probablement 'statut')." +
        "\nVérifie tes contraintes avec la requête fournie, puis étends-les."
    );
  }
  process.exit(1);
} finally {
  await client.end();
}
