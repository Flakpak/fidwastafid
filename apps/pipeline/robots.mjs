// ============================================================
// FIDWASTAFID — client HTTP unique du pipeline (lots SRC-1 et BOT-1)
//
// Le client lui-même (robots.txt, User-Agent, délai d'une seconde par hôte,
// signature Web Bot Auth) est le module partagé packages/robot/client.mjs ;
// ce fichier crée l'instance du pipeline (cache et incidents dans
// RUNNER_TEMP, clé WEB_BOT_AUTH_PRIVATE_KEY) et produit l'alerte de fin de run.
// ============================================================

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { creerClient } from "@fidwastafid/robot";

export { USER_AGENT, DELAI_ROBOTS_MS, DELAI_MIN_PAR_HOTE_MS, REESSAIS_MAX, RefusRobots, HoteSuspendu, SignatureImpossible, delaiRetryAfter, creerClient, analyserCrawlDelay, creerBudgetTemps, BUDGET_SOURCE_MS } from "@fidwastafid/robot";

/** Résultat du contrôle de la clé en début de run (controler-cle-robot.mjs), dans RUNNER_TEMP. */
export const fichierControleCle = (dossier) => join(dossier, "fidwastafid-robots", "controle-cle.json");

/**
 * Motif d'arrêt de la collecte, ou null (64ᵉ amendement). Dans les workflows de collecte
 * (CONTROLE_CLE_EXIGE=oui), aucun envoi tant que le contrôle de la clé n'a pas RÉUSSI : un contrôle
 * en échec, interrompu ou jamais lancé arrête tout, quelle que soit la condition de l'étape suivante.
 */
export function arretCollecte(env = process.env) {
  if (env.CONTROLE_CLE_EXIGE !== "oui") return null;
  const fichier = env.RUNNER_TEMP && fichierControleCle(env.RUNNER_TEMP);
  if (!fichier || !existsSync(fichier)) return "contrôle de la clé du robot non effectué";
  const { ok, motif } = JSON.parse(readFileSync(fichier, "utf8"));
  return ok === true ? null : `contrôle de la clé du robot en échec : ${motif}`;
}

// ROBOTS_DOSSIER : dossier propre à une étape dont les incidents ne doivent pas figurer dans le message
// de fin de run (contrôle quotidien des sources retirées, 51ᵉ amendement).
// Les sites laissés et les derniers envois restent communs à toutes les étapes du run.
const client = creerClient({
  dossier: process.env.ROBOTS_DOSSIER || process.env.RUNNER_TEMP || null,
  dossierHotes: process.env.RUNNER_TEMP || null,
  cleSignature: process.env.WEB_BOT_AUTH_PRIVATE_KEY,
  arret: arretCollecte,
});
export const autorise = client.autorise;
export const requeter = client.requeter;
/** Crawl-delay déclaré et intervalle appliqué par hôte (journal du run, 52ᵉ amendement). */
export const delais = client.delais;

/** Incidents de tous les processus du run. */
export function lireIncidents(dossier) {
  const fichier = join(dossier, "fidwastafid-robots", "incidents.jsonl");
  if (!existsSync(fichier)) return [];
  return readFileSync(fichier, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

/** Message Discord, ou null si rien à signaler. */
export function messageIncidents(incidents, run = "") {
  if (incidents.length === 0) return null;
  const nombre = (type) => incidents.filter((i) => i.type === type).length;
  const uniques = [...new Set(incidents.map((i) => `• ${i.type} : ${i.detail}`))];
  return [
    `⚠️ fidwastafid — collecte : ${nombre("refus")} requête(s) refusée(s), ${nombre("injoignable")} robots.txt injoignable(s), ${nombre("blocage")} domaine(s) suspendu(s)` +
      (nombre("signature") ? `, signature impossible (Web Bot Auth), aucune requête envoyée dans ${nombre("signature")} étape(s)` : ""),
    run,
    ...uniques,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2000);
}
