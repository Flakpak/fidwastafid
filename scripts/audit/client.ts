// ============================================================
// FIDWASTAFID — Client HTTP d'audit (lot SRC-HT-0). NON BRANCHÉ AU PIPELINE.
//
// Lecture seule, aucune écriture en base. Règles du lot :
// - User-Agent déclaré, jamais déguisé : FidwastafidBot/1.0 (+https://fidwastafid.com) ;
// - robots.txt lu AVANT toute autre requête sur un site, et respecté (chemin
//   interdit = non lu, redirections comprises) ;
// - au plus 40 requêtes par site (robots.txt compris), 1 requête toutes les
//   2 s minimum (ou le Crawl-delay déclaré s'il est plus long) ;
// - GET seulement : aucun formulaire, aucune connexion, aucun panier.
//
// Le budget et le journal survivent entre les appels (fichier d'état dans
// AUDIT_ETAT, hors dépôt) : plusieurs commandes d'exploration partagent le
// même plafond de 40 par site.
//
// Usage CLI : tsx scripts/audit/client.ts <url> [fichier-sortie]
// ============================================================

import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import robotsParser from "../../apps/pipeline/node_modules/robots-parser/index.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON non typé servi par des sites tiers (audit ponctuel).
type Json = any;

export const USER_AGENT = "FidwastafidBot/1.0 (+https://fidwastafid.com)";
/** Plafond par domaine : 40 (SRC-HT-0) ; un lot peut le fixer par AUDIT_MAX_PAR_SITE (SRC-CRF-0 : 150 sur carrefour.ma). */
export const MAX_PAR_SITE = Number(process.env.AUDIT_MAX_PAR_SITE) || 40;
export const DELAI_MIN_MS = 2000;
const TIMEOUT_MS = 25_000;

// Hors dépôt par défaut : le cache contient les pages lues, il ne se committe pas.
export const ETAT = process.env.AUDIT_ETAT ?? join(tmpdir(), "fidwastafid-audit");
mkdirSync(ETAT, { recursive: true });
const FICHIER_ETAT = join(ETAT, "etat.json");
const JOURNAL = join(ETAT, "journal.jsonl");

type Robots = { statut: number | string; contenu: string };
/** `hotes` : robots.txt par hôte exact ; le budget (requetes) est par domaine. */
type Site = { requetes: number; dernier: number; hotes?: Record<string, Robots> };
type Etat = Record<string, Site>;

const lireEtat = (): Etat => (existsSync(FICHIER_ETAT) ? JSON.parse(readFileSync(FICHIER_ETAT, "utf8")) : {});
const ecrireEtat = (e: Etat) => writeFileSync(FICHIER_ETAT, JSON.stringify(e, null, 1));

/** Clé de budget : le domaine enregistré (deux derniers labels), pas l'origine : api.x.ma et www.x.ma partagent les 40 requêtes. */
export const cleSite = (url: string) => new URL(url).hostname.split(".").slice(-2).join(".");
/** Clé du cache robots.txt : l'hôte exact (chaque hôte a son propre robots.txt). */
const cleHote = (url: string) => new URL(url).hostname;

export class Refus extends Error {}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function brut(url: string, etat: Etat, accept = "*/*"): Promise<Response> {
  const cle = cleSite(url);
  const site = (etat[cle] ??= { requetes: 0, dernier: 0 });
  if (site.requetes >= MAX_PAR_SITE) throw new Refus(`budget de ${MAX_PAR_SITE} requêtes épuisé pour ${cle}`);
  const r = site.hotes?.[cleHote(url)];
  const crawl = r ? crawlDelay(r.contenu, url) : 0;
  const attente = site.dernier + Math.max(DELAI_MIN_MS, crawl * 1000) - Date.now();
  if (attente > 0) await dormir(attente);
  site.requetes++;
  site.dernier = Date.now();
  ecrireEtat(etat);
  const debut = Date.now();
  try {
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "User-Agent": USER_AGENT, Accept: accept },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    appendFileSync(JOURNAL, JSON.stringify({ envoi: new Date(site.dernier).toISOString(), t: new Date().toISOString(), site: cle, n: site.requetes, url, statut: res.status, ms: Date.now() - debut }) + "\n");
    return res;
  } catch (err: Json) {
    const raison = err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message);
    appendFileSync(JOURNAL, JSON.stringify({ envoi: new Date(site.dernier).toISOString(), t: new Date().toISOString(), site: cle, n: site.requetes, url, erreur: raison }) + "\n");
    throw new Error(`échec réseau (${raison}) : ${url}`);
  }
}

function crawlDelay(contenu: string, url: string): number {
  const d = robotsParser(new URL("/robots.txt", url).href, contenu).getCrawlDelay(USER_AGENT);
  return typeof d === "number" && d > 0 ? d : 0;
}

/** robots.txt de l'origine : lu une fois, AVANT toute autre requête sur le site. */
async function robots(origine: string, etat: Etat) {
  const cle = cleSite(origine);
  const site = (etat[cle] ??= { requetes: 0, dernier: 0 });
  site.hotes ??= {};
  if (site.hotes[cleHote(origine)]) return site.hotes[cleHote(origine)];
  let statut: number | string;
  let contenu = "";
  let courante = `${origine}/robots.txt`;
  try {
    for (let i = 0; i < 5; i++) {
      const res = await brut(courante, etat);
      statut = res.status;
      const vers = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get("location") : null;
      if (vers) {
        await res.body?.cancel();
        courante = new URL(vers, courante).href;
        continue;
      }
      if (res.status === 200) contenu = await res.text();
      else await res.body?.cancel();
      break;
    }
  } catch (err: Json) {
    statut = `erreur : ${err.message}`;
  }
  site.hotes[cleHote(origine)] = { statut: statut!, contenu };
  ecrireEtat(etat);
  return site.hotes[cleHote(origine)];
}

/** Raison du refus, ou null si permis (robots.txt absent en 4xx = permis, 401/403/429/5xx/erreur = rien de permis). */
async function refus(url: string, etat: Etat): Promise<string | null> {
  const { origin } = new URL(url);
  const r = await robots(origin, etat);
  if (typeof r.statut === "string") return `robots.txt injoignable (${r.statut})`;
  if ([401, 403, 429].includes(r.statut) || r.statut >= 500) return `robots.txt HTTP ${r.statut} : le robot est bloqué`;
  if (r.statut !== 200) return null;
  return robotsParser(`${origin}/robots.txt`, r.contenu).isAllowed(url, USER_AGENT) ? null : "interdit par robots.txt";
}

export type Reponse = { url: string; finale: string; statut: number; entetes: Record<string, string>; corps: string; sauts: string[] };

const CACHE = join(ETAT, "cache");
mkdirSync(CACHE, { recursive: true });
const fichierCache = (url: string) => join(CACHE, createHash("sha256").update(url).digest("hex").slice(0, 32) + ".json");

/**
 * GET avec robots.txt contrôlé à chaque saut de redirection. Chaque réponse est
 * gardée dans le cache de l'audit : relire une URL déjà lue ne coûte aucune
 * requête (la simulation réutilise les pages de l'exploration).
 */
/**
 * `accept` : en-tête Accept, pour lire le JSON que le site sert à ses propres pages
 * (PrestaShop renvoie la liste en JSON sur Accept: application/json).
 */
export async function lire(url: string, accept = "*/*"): Promise<Reponse> {
  const f = fichierCache(accept === "*/*" ? url : `${accept} ${url}`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  const r = await lireReseau(url, accept);
  writeFileSync(f, JSON.stringify(r));
  return r;
}

async function lireReseau(url: string, accept: string): Promise<Reponse> {
  const etat = lireEtat();
  let courante = url;
  const sauts: string[] = [];
  for (let i = 0; i <= 8; i++) {
    const raison = await refus(courante, etat);
    if (raison) throw new Refus(`${raison} : ${courante}`);
    const res = await brut(courante, etat, accept);
    const vers = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get("location") : null;
    if (vers) {
      await res.body?.cancel();
      sauts.push(`${res.status} → ${vers}`);
      courante = new URL(vers, courante).href;
      continue;
    }
    const entetes: Record<string, string> = {};
    res.headers.forEach((v, k) => (entetes[k] = v));
    return { url, finale: courante, statut: res.status, entetes, corps: await res.text(), sauts };
  }
  throw new Error(`trop de redirections : ${url}`);
}

/** Statut sans suivre la redirection (test d'expiration SEO-2f). robots.txt contrôlé. */
export async function statutSansSuivre(url: string) {
  const etat = lireEtat();
  const raison = await refus(url, etat);
  if (raison) throw new Refus(`${raison} : ${url}`);
  const res = await brut(url, etat);
  await res.body?.cancel();
  return { statut: res.status, location: res.headers.get("location") };
}

export async function robotsDe(origine: string) {
  return robots(origine, lireEtat());
}

export const budget = (url: string) => lireEtat()[cleSite(url)]?.requetes ?? 0;

// CLI
if (process.argv[1]?.endsWith("client.ts")) {
  const [url, sortie, accept] = process.argv.slice(2);
  try {
    const r = await lire(url, accept);
    if (sortie) writeFileSync(sortie, r.corps);
    console.log(JSON.stringify({ statut: r.statut, finale: r.finale, sauts: r.sauts, taille: r.corps.length, server: r.entetes["server"], ct: r.entetes["content-type"], cf: r.entetes["cf-mitigated"], requetes: budget(url) }));
    if (!sortie) console.log(r.corps.slice(0, 3000));
  } catch (e: Json) {
    console.log(JSON.stringify({ erreur: e.message, refus: e instanceof Refus, requetes: budget(url) }));
  }
}

/** Téléchargement binaire (catalogue PDF, SRC-CRF-0) : robots.txt contrôlé, budget compté, pas de redirection suivie. */
export async function telecharger(url: string, fichier: string) {
  const etat = lireEtat();
  const raison = await refus(url, etat);
  if (raison) throw new Refus(`${raison} : ${url}`);
  const res = await brut(url, etat, "application/pdf");
  if (res.status !== 200) {
    await res.body?.cancel();
    return { statut: res.status, octets: 0, type: res.headers.get("content-type") };
  }
  const octets = Buffer.from(await res.arrayBuffer());
  writeFileSync(fichier, octets);
  return { statut: res.status, octets: octets.length, type: res.headers.get("content-type") };
}
