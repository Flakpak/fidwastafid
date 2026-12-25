// ============================================================
// FIDWASTAFID — Client d'audit (lot SRC-HT-0). NON BRANCHÉ AU PIPELINE.
//
// Aucun envoi propre : toutes les requêtes passent par le client commun du
// pipeline (apps/pipeline/robots.mjs, lot BOT-1, quarante-cinquième amendement) :
// User-Agent « FidwastafidBot/1.0 (+https://fidwastafid.com/robot) », signature
// Web Bot Auth (secret WEB_BOT_AUTH_PRIVATE_KEY), robots.txt lu avant toute
// requête et contrôlé à chaque redirection, délai minimal d'une seconde par hôte.
//
// Règles propres à l'essai, plus strictes, ajoutées par l'observateur du client :
// - au plus 40 requêtes par site (robots.txt et redirections compris) ;
// - 2 s minimum entre deux requêtes d'un même site (ou le Crawl-delay déclaré
//   s'il est plus long), y compris entre deux commandes successives ;
// - GET seulement : aucun formulaire, aucune connexion, aucun panier.
//
// Le budget et le journal survivent entre les appels (fichier d'état dans
// AUDIT_ETAT, hors dépôt) : plusieurs commandes d'exploration partagent le
// même plafond de 40 par site.
//
// Usage CLI : tsx scripts/audit/client.ts <url> [fichier-sortie] [accept]
// ============================================================

import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import robotsParser from "../../apps/pipeline/node_modules/robots-parser/index.js";
import { arretCollecte, creerClient, RefusRobots, USER_AGENT as USER_AGENT_COMMUN } from "../../apps/pipeline/robots.mjs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON non typé servi par des sites tiers (audit ponctuel).
type Json = any;

/** Celui du client commun, jamais redéfini ici. */
export const USER_AGENT: string = USER_AGENT_COMMUN;
export const MAX_PAR_SITE = 40;
export const DELAI_MIN_MS = 2000;
const TIMEOUT_MS = 25_000;

// Hors dépôt par défaut : le cache contient les pages lues, il ne se committe pas.
export const ETAT = process.env.AUDIT_ETAT ?? join(tmpdir(), "fidwastafid-audit");
mkdirSync(ETAT, { recursive: true });
const FICHIER_ETAT = join(ETAT, "etat.json");
const JOURNAL = join(ETAT, "journal.jsonl");

/** Budget par domaine enregistré, persistant entre les commandes. */
type Site = { requetes: number; dernier: number };
type Etat = Record<string, Site>;

const lireEtat = (): Etat => (existsSync(FICHIER_ETAT) ? JSON.parse(readFileSync(FICHIER_ETAT, "utf8")) : {});
const ecrireEtat = (e: Etat) => writeFileSync(FICHIER_ETAT, JSON.stringify(e, null, 1));

/** Clé de budget : le domaine enregistré (deux derniers labels), pas l'origine : api.x.ma et www.x.ma partagent les 40 requêtes. */
export const cleSite = (url: string) => new URL(url).hostname.split(".").slice(-2).join(".");

export class Refus extends Error {}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Crawl-delay (s) des hôtes dont le robots.txt a déjà été lu par le client commun. */
const crawlParHote = new Map<string, number>();
/** Envois de la lecture en cours, hors robots.txt (réponse finale et sauts). */
let envoisLecture: { url: string; statut?: number }[] = [];

const client = creerClient({
  cleSignature: process.env.WEB_BOT_AUTH_PRIVATE_KEY,
  arret: arretCollecte,
  observateur: {
    /** Budget et rythme de l'essai, après le délai minimal du client commun. */
    async avant(url: string) {
      const etat = lireEtat();
      const cle = cleSite(url);
      const site = (etat[cle] ??= { requetes: 0, dernier: 0 });
      if (site.requetes >= MAX_PAR_SITE) throw new Refus(`budget de ${MAX_PAR_SITE} requêtes épuisé pour ${cle}`);
      const crawl = crawlParHote.get(new URL(url).hostname) ?? 0;
      const attente = site.dernier + Math.max(DELAI_MIN_MS, crawl * 1000) - Date.now();
      if (attente > 0) await dormir(attente);
      site.requetes++;
      site.dernier = Date.now();
      ecrireEtat(etat);
    },
    apres(url: string, r: { statut?: number; erreur?: string }) {
      const site = lireEtat()[cleSite(url)];
      const ligne = { envoi: new Date(site?.dernier ?? Date.now()).toISOString(), t: new Date().toISOString(), site: cleSite(url), n: site?.requetes, url, ...r };
      appendFileSync(JOURNAL, JSON.stringify(ligne) + "\n");
      if (!new URL(url).pathname.endsWith("/robots.txt")) envoisLecture.push({ url, statut: r.statut });
    },
  },
});

/** robots.txt d'une origine, lu par le client commun (une fois par processus). */
async function regles(origine: string): Promise<{ statut: number | string; contenu: string }> {
  const r = await client.regles(origine);
  if (r.contenu !== undefined) {
    const d = robotsParser(`${new URL(origine).origin}/robots.txt`, r.contenu).getCrawlDelay(USER_AGENT);
    crawlParHote.set(new URL(origine).hostname, typeof d === "number" && d > 0 ? d : 0);
    return { statut: 200, contenu: r.contenu };
  }
  const code = /^HTTP (\d+)/.exec(r.injoignable)?.[1];
  return { statut: code ? Number(code) : `erreur : ${r.injoignable}`, contenu: "" };
}

export type Reponse = { url: string; finale: string; statut: number; entetes: Record<string, string>; corps: string; sauts: string[] };

const CACHE = join(ETAT, "cache");
mkdirSync(CACHE, { recursive: true });
const fichierCache = (url: string) => join(CACHE, createHash("sha256").update(url).digest("hex").slice(0, 32) + ".json");

/**
 * GET par le client commun (robots.txt contrôlé à chaque saut de redirection).
 * Chaque réponse est gardée dans le cache de l'audit : relire une URL déjà lue
 * ne coûte aucune requête (la simulation réutilise les pages de l'exploration).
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
  await regles(url);
  envoisLecture = [];
  let res: Response;
  try {
    res = await client.requeter(url, { method: "GET", headers: { Accept: accept }, delaiMs: TIMEOUT_MS });
  } catch (err: Json) {
    if (err instanceof RefusRobots || err instanceof Refus) throw new Refus(err.message);
    const raison = err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message);
    throw new Error(`échec réseau (${raison}) : ${url}`);
  }
  const sauts = envoisLecture.slice(0, -1).map((e, i) => `${e.statut} → ${envoisLecture[i + 1]!.url}`);
  const entetes: Record<string, string> = {};
  res.headers.forEach((v, k) => (entetes[k] = v));
  return { url, finale: envoisLecture.at(-1)?.url ?? url, statut: res.status, entetes, corps: await res.text(), sauts };
}

export async function robotsDe(origine: string) {
  return regles(origine);
}

export const budget = (url: string) => lireEtat()[cleSite(url)]?.requetes ?? 0;

// CLI
if (process.argv[1]?.endsWith("client.ts")) {
  const [url, sortie, accept] = process.argv.slice(2);
  try {
    const r = await lire(url!, accept);
    if (sortie) writeFileSync(sortie, r.corps);
    console.log(JSON.stringify({ statut: r.statut, finale: r.finale, sauts: r.sauts, taille: r.corps.length, server: r.entetes["server"], ct: r.entetes["content-type"], cf: r.entetes["cf-mitigated"], requetes: budget(url!) }));
    if (!sortie) console.log(r.corps.slice(0, 3000));
  } catch (e: Json) {
    console.log(JSON.stringify({ erreur: e.message, refus: e instanceof Refus, requetes: budget(url!) }));
  }
}
