// ============================================================
// FIDWASTAFID — Contrôle quotidien des sources retirées (lot CONF-1b, 51ᵉ amendement)
//
// Fonctions pures et injectables (aucun réseau ni base ici) ; l'orchestration est dans
// controler-sources-retirees.mjs. Deux requêtes au plus par source : robots.txt, puis la page
// de référence si robots.txt l'autorise — toutes deux par le client signé du robot.
// ============================================================

import { RefusRobots } from "../robots.mjs";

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
    res = await requeter(def.url, { ...def.options, signal: AbortSignal.timeout(DELAI_REQUETE_MS) });
  } catch (err) {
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

/** Enregistre l'état du jour ; `change_le` ne bouge que si l'état change. */
export const SQL_ENREGISTRER_ETAT = `
  insert into public.sources_retirees_etat (source, accessible, change_le, verifie_le, detail)
  values ($1, $2, now(), now(), $3)
  on conflict (source) do update set
    accessible = excluded.accessible,
    change_le = case when public.sources_retirees_etat.accessible is distinct from excluded.accessible then now() else public.sources_retirees_etat.change_le end,
    verifie_le = now(),
    detail = excluded.detail`;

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
