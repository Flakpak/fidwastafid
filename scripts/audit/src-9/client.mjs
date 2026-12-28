// SRC-9 — lecture polie d'un site (audit, NON BRANCHÉ AU PIPELINE). Tout envoi passe par packages/robot, signé.
//   - robots.txt avant tout ; budget par site, robots.txt, redirections et échecs compris ;
//   - 2 s au moins entre deux requêtes d'un même site, ou son Crawl-delay s'il est plus long ;
//   - premier 401, 403, 429 ou défi : plus rien vers ce site ; délai dépassé : un seul nouvel essai, puis arrêt du site ;
//   - seul le domaine du site est joint, même par redirection ; adresses interdites par le prompt refusées ici aussi.
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { creerClient, analyserCrawlDelay, RefusRobots, HoteSuspendu, SignatureImpossible } from "../../../packages/robot/client.mjs";
import { arretCollecte } from "../../../apps/pipeline/robots.mjs";
import { cleSite, corpsRefus, natureBlocage, reponseDe } from "../src-ht-2/commun.mjs";

export { SignatureImpossible };
export const PLAFOND = 60;
export const DELAI_MIN_MS = 2000;
const TIMEOUT_MS = 25_000;
class Arret extends Error {}
class Budget extends Error {}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

export function ouvrirSite({ nom, accueil, budget, interdit = null, dossier, envoyer, delaiMs = DELAI_MIN_MS, cle = process.env.WEB_BOT_AUTH_PRIVATE_KEY ?? "", arret = arretCollecte }) {
  const pages = join(dossier, nom);
  mkdirSync(pages, { recursive: true });
  const domaine = cleSite(accueil);
  const refuse = interdit ? new RegExp(interdit, "i") : null;
  const etat = { requetes: 0, budget: Math.min(budget, PLAFOND), arret: null, latences: [], derniere: null };
  let intervalle = delaiMs;
  let dernier = -Infinity;
  let envoi = 0;
  const observateur = {
    async avant(url) {
      const u = new URL(url);
      if (cleSite(url) !== domaine) throw new Arret(`autre domaine : ${u.hostname}`);
      if (refuse?.test(u.pathname + u.search)) throw new Arret(`adresse interdite par le prompt : ${u.pathname}${u.search}`);
      if (etat.arret) throw new Arret(`site arrêté : ${etat.arret}`);
      if (etat.requetes >= etat.budget) throw new Budget(`budget de ${etat.budget} requêtes épuisé`);
      etat.requetes++;
      const attente = dernier + intervalle - Date.now();
      if (attente > 0) await dormir(attente);
      dernier = envoi = Date.now();
    },
    apres(url, r) {
      const vue = reponseDe(url);
      etat.derniere = { url, statut: r.statut ?? null };
      etat.latences.push(Date.now() - envoi);
      if ([401, 403, 429].includes(r.statut) || /challenge/i.test(vue?.entetes["cf-mitigated"] ?? "")) etat.arret ??= `${r.statut} sur ${url}`;
      appendFileSync(join(dossier, "journal.jsonl"), JSON.stringify({ t: new Date().toISOString(), site: nom, n: etat.requetes, url, ...r }) + "\n");
    },
  };
  const nouveau = () => creerClient({ cleSignature: cle, delaiMinMs: delaiMs, observateur, arret, budgetMs: 60_000, plafondAttentesMs: 60_000, ...(envoyer ? { envoyer } : {}) });
  let client = nouveau();
  const garder = (r) => (writeFileSync(join(pages, createHash("sha256").update(r.url).digest("hex").slice(0, 24) + ".json"), JSON.stringify(r)), r);
  const nature = () => {
    const vue = etat.derniere && reponseDe(etat.derniere.url);
    return vue ? natureBlocage(vue.statut, vue.entetes, corpsRefus(vue)) : null;
  };

  /** Règles de robots.txt, ou null si illisible : le site est alors laissé. */
  async function robots() {
    const o = new URL(accueil).origin;
    let r = await client.regles(o);
    if (r.injoignable === "délai dépassé") {
      client = nouveau();
      r = await client.regles(o);
    }
    if (r.contenu === undefined) {
      etat.arret ??= `robots.txt : ${r.injoignable}`;
      garder({ url: `${o}/robots.txt`, statut: etat.derniere?.statut ?? null, erreur: r.injoignable, nature: nature() });
      return null;
    }
    const d = analyserCrawlDelay(r.contenu);
    if (d) intervalle = Math.max(delaiMs, d * 1000);
    garder({ url: `${o}/robots.txt`, statut: etat.derniere?.statut ?? null, corps: r.contenu, crawlDelay: d ?? null });
    return r.contenu;
  }
  /** Page gardée : { url, finale, statut, entetes, corps } ou { url, erreur, type }. Ne lève jamais, sauf signature. */
  async function lire(url, { accept = "text/html,application/xhtml+xml", corps: avecCorps = true } = {}, essai = 1) {
    try {
      const res = await client.requeter(url, { headers: { Accept: accept, "Accept-Language": "fr-FR,fr;q=0.9" }, delaiMs: TIMEOUT_MS });
      if (!avecCorps) await res.body?.cancel();
      return garder({ url, finale: etat.derniere?.url ?? url, statut: res.status, entetes: Object.fromEntries([...res.headers].filter(([k]) => k !== "set-cookie")), corps: avecCorps ? await res.text() : "" });
    } catch (err) {
      if (err instanceof SignatureImpossible) throw err;
      const depasse = err?.name === "TimeoutError";
      if (depasse && essai === 1 && !etat.arret) return lire(url, { accept, corps: avecCorps }, 2);
      if (depasse) etat.arret ??= `délai dépassé deux fois sur ${url}`;
      const type = err instanceof Budget ? "budget" : err instanceof RefusRobots ? "robots" : err instanceof Arret || err instanceof HoteSuspendu ? "arret" : "reseau";
      const r = { url, statut: err.statut ?? null, erreur: depasse ? "délai dépassé" : (err?.cause?.code ?? err?.message), type, ...(etat.arret ? { nature: nature() } : {}) };
      return type === "budget" ? r : garder(r);
    }
  }
  return { nom, etat, robots, lire, reste: () => (etat.arret ? 0 : etat.budget - etat.requetes) };
}
