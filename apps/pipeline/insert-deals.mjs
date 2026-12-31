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
// Deux modes (lot DATA-3b, INGESTION_MODE lu par _lib/acces.mjs seulement) :
//   « base » (défaut) : ce qui précède, connexion directe, DATABASE_URL requis ;
//   « api »           : dépôt de la source par l'API d'ingestion (_lib/collecteApi.mjs), puis images et
//                       descriptions chez l'enseigne et dépôt de leur résultat. Aucune connexion à la base.
//
// Prérequis (mode « base ») : variable d'env DATABASE_URL (connection string Postgres).
// ============================================================

import { readFileSync } from "node:fs";
import { traiterImage, storageDisponible, bilanImages, causesImages } from "./images.mjs";
import { extraireDescription } from "./fiche-produit.mjs";
import { resoudreFichierArgument } from "./argv.mjs";
import { sourceDepuisFichier } from "./_lib/pipelineRuns.mjs";
import { lireTrace } from "./_lib/traceScraper.mjs";
import { completerTrace } from "./_lib/accueil.mjs";
import { creerBudget } from "./_lib/plafondInsertion.mjs";
import { noterCausesPhotos } from "./_lib/photosNonLues.mjs";
import { noterResume } from "./_lib/resumeRun.mjs";
import { traiterDepot } from "@fidwastafid/ingestion/lib/traiterDepot.mjs";
import { demarrer } from "./_lib/acces.mjs";
import { deposerSource, resumerDepot, runDepuis, traiterDescriptions, traiterImages } from "./_lib/collecteApi.mjs";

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

const acces = demarrer();
acces.exigerBase();

const deals = JSON.parse(readFileSync(fichier, "utf8"));
// Trace de passage du scraper (lot SEO-2e) : exigée, sans elle le run échoue.
// Accueil de l'enseigne, après son catalogue (amendement 75) : trace inchangée hors fenêtre ou marquage coupé, jamais bloquant.
const trace = await completerTrace(sourceDepuisFichier(fichier), fichier, lireTrace(fichier));

/** Mode « api » : dépôt, attente du traitement, puis images et descriptions (jamais bloquantes, toujours comptées). */
async function executerApi() {
  const api = acces.api({ journal: console.log });
  const source = sourceDepuisFichier(fichier);
  const run = runDepuis(process.env.GITHUB_RUN_ID);
  const imagesActives = acces.imagesActives();
  const dealsAvecPhoto = deals.filter((d) => d.photo_url).length;
  if (dealsAvecPhoto > 0 && !imagesActives) {
    console.log(
      `⚠️  INGESTION_IMAGES=off — traitement image sauté pour les ${dealsAvecPhoto} deal(s) avec photo_url (image_key restera NULL).`
    );
  }
  const etat = await deposerSource(api, { run, source, archive: deals, trace, imagesActives, journal: console.log });
  const descriptions = await traiterDescriptions(api, etat, { run, extraire: extraireDescription, journal: console.log });
  const { rattrapees, interrompues } = await traiterImages(api, etat, { run, journal: console.log });
  resumerDepot(etat, { source, rattrapees, noter: noterResume, journal: console.log, descriptions, interrompues });
}

let client = null;

/** Mode « base » : exactement le traitement d'avant DATA-3b. */
async function executerBase() {
  client = await acces.ouvrirBase();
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
}

try {
  if (acces.mode === "api") await executerApi();
  else await executerBase();
  noterCausesPhotos(sourceDepuisFichier(fichier), causesImages());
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
  await client?.end();
}
