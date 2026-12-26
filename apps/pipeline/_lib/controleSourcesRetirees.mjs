// ============================================================
// FIDWASTAFID — Contrôle quotidien des sources retirées (lot CONF-1b, 51ᵉ amendement)
//
// Fonctions pures et injectables (aucun réseau ni base ici) ; l'orchestration est dans
// controler-sources-retirees.mjs. Deux requêtes au plus par source : robots.txt, puis la page
// de référence si robots.txt l'autorise — toutes deux par le client signé du robot.
// ============================================================

import { RefusRobots, SignatureImpossible } from "../robots.mjs";

export const DELAI_REQUETE_MS = 15_000;

/**
 * « Accessible » : robots.txt lisible, page autorisée, réponse 200 et au moins un produit reconnu
 * par le scraper de la source. Toute autre issue est « inaccessible », avec sa cause.
 * @param {{ source: string, domaine: string, url: string, options: RequestInit }} def
 * @param {{ requeter: (url: string, options: RequestInit) => Promise<Response>, reconnaitre: (texte: string) => number }} deps
 * @returns {Promise<{ accessible: boolean, detail: string }>}
 */
export async function evaluerAccessibilite(def, { requeter, reconnaitre }) {
  let res;
  try {
    res = await requeter(def.url, { ...def.options, delaiMs: DELAI_REQUETE_MS });
  } catch (err) {
    if (err instanceof SignatureImpossible) throw err; // rien n'a été demandé : aucun état à écrire
    if (err instanceof RefusRobots) return { accessible: false, detail: err.raison };
    return { accessible: false, detail: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message ?? "erreur réseau") };
  }
  if (res.status !== 200) {
    await res.body?.cancel();
    return { accessible: false, detail: `HTTP ${res.status}` };
  }
  let produits = 0;
  try {
    produits = reconnaitre(await res.text());
  } catch {
    produits = 0; // contenu illisible (JSON invalide, page de challenge…) : pas exploitable
  }
  return produits >= 1
    ? { accessible: true, detail: `HTTP 200, ${produits} produit(s) reconnu(s)` }
    : { accessible: false, detail: "HTTP 200 sans produit reconnu" };
}

/**
 * Décision pour une source, d'après son état mémorisé et son état du jour.
 * - jamais vue : l'état du jour est enregistré, aucun message (rien ne « revient ») ;
 * - inaccessible → accessible : UN message, et c'est le seul cas ;
 * - tout autre cas : l'état est mis à jour, jamais de message.
 * @param {{ accessible: boolean } | null} precedent
 * @param {{ accessible: boolean }} courant
 */
export function decider(precedent, courant) {
  if (!precedent) return { action: "creer", alerter: false, changement: true };
  const changement = precedent.accessible !== courant.accessible;
  return { action: "maj", alerter: !precedent.accessible && courant.accessible, changement };
}

export const messageRetour = (source, detail = "") =>
  `🔔 fidwastafid — Source retirée de nouveau accessible : ${source} — à réexaminer${detail ? ` (${detail})` : ""}`;

// Requête partagée avec l'API (PUT /sources-retirees/{source}) : packages/ingestion/lib/lectures.mjs.
export { SQL_ENREGISTRER_ETAT } from "@fidwastafid/ingestion/lib/lectures.mjs";

/**
 * Contrôle d'une source : état du jour, décision, message éventuel, état mémorisé.
 * Le message part AVANT l'écriture de l'état : s'il échoue, l'état « inaccessible » reste et
 * l'alerte est retentée au contrôle suivant — elle n'est jamais perdue.
 * @param {{ source: string, domaine: string, url: string, options: RequestInit }} def
 */
export async function controlerSource(def, { requeter, reconnaitre, lireEtat, ecrireEtat, alerter }) {
  const courant = await evaluerAccessibilite(def, { requeter, reconnaitre });
  const decision = decider(await lireEtat(def.source), courant);
  if (decision.alerter) await alerter(messageRetour(def.source, courant.detail));
  await ecrireEtat(def.source, courant);
  return { courant, decision };
}
