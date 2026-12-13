// ============================================================
// FIDWASTAFID — robots.txt et client HTTP unique (lot SRC-1, CONTRAT-V1 §3,
// trente-deuxième amendement)
//
// Module partagé (lot BOT-1b) : le pipeline (apps/pipeline/robots.mjs), les
// scripts d'essai et d'audit et le site (apps/web, route d'admin
// image-depuis-lien) utilisent ce même code, jamais une copie.
//
// TOUTE requête vers une enseigne ou son CDN passe par `requeter` : robots.txt
// vérifié avant chaque requête, redirections comprises, et User-Agent déclaré.
// Une URL refusée lève RefusRobots, comptée et signalée sur Discord en fin de
// run (signaler-fin-run.mjs). Aucun contournement : ni autre User-Agent, ni
// nouvel essai. robots.txt injoignable (TLS, DNS, délai, 5xx) : le domaine est
// abandonné pour le reste du run (50ᵉ amendement) — RefusRobots.abandon vaut vrai,
// l'incident « injoignable » est compté une seule fois, aucun refus par URL.
//
// Signature Web Bot Auth (lot BOT-1, quarante-cinquième amendement) : chaque
// envoi, robots.txt et sauts de redirection compris, est signé
// (webBotAuth.mjs). Secret absent ou signature impossible : incident
// « signature » (alerte Discord de fin de run) et requête envoyée NON signée
// avec le même User-Agent — le robot reste identifié, rien n'est silencieux.
// Délai minimal d'une seconde entre deux envois vers un même hôte, pour tous
// les émetteurs (45ᵉ amendement) ; les délais plus longs des sources restent.
//
// robots.txt : lu une fois par run et par domaine. Les étapes du run sont des
// processus distincts : le cache et les incidents sont des fichiers de
// RUNNER_TEMP, propre à chaque job GitHub. Hors GitHub : mémoire du processus.
// ============================================================

import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import robotsParser from "robots-parser";
import { creerSignataire } from "./webBotAuth.mjs";

export const USER_AGENT = "FidwastafidBot/1.0 (+https://fidwastafid.com/robot)";
export const DELAI_ROBOTS_MS = 10_000;
/** Délai minimal entre deux requêtes vers un même hôte (45ᵉ amendement, lot BOT-1). */
export const DELAI_MIN_PAR_HOTE_MS = 1000;
const HORLOGE_REELLE = { maintenant: () => Date.now(), dormir: (ms) => new Promise((r) => setTimeout(r, ms)) };
const MAX_REDIRECTIONS = 10;
/** Réponses 401/403 consécutives d'un domaine : il bloque le robot, il est suspendu. */
export const MAX_BLOCAGES = 3;

/** Jeton de produit du robot, tel qu'un groupe User-agent de robots.txt le nomme. */
export const JETON_ROBOT = "fidwastafidbot";
/** Budget de temps d'une source (52ᵉ amendement) : au-delà, le collecteur garde ce qu'il a lu. */
export const BUDGET_SOURCE_MS = 15 * 60 * 1000;

/**
 * Crawl-delay (en secondes) du groupe de robots.txt qui s'applique au robot : le groupe nommant
 * FidwastafidBot s'il existe (il s'applique seul), sinon le groupe *. Décimales acceptées. Absent,
 * invalide (non numérique, infini), négatif ou nul : null, la cadence par défaut s'applique.
 * Fonction pure : aucun réseau.
 */
export function analyserCrawlDelay(contenu) {
  const groupes = []; // { agents: [], delai: nombre | null (première directive valide) }
  let courant = null;
  let enTete = false; // vrai tant que les lignes lues sont des User-agent consécutifs
  for (const brute of String(contenu ?? "").split(/\r?\n/)) {
    const ligne = brute.replace(/#.*$/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(ligne);
    if (!m) continue;
    const cle = m[1].toLowerCase();
    const valeur = m[2].trim();
    if (cle === "user-agent") {
      if (!enTete || !courant) {
        courant = { agents: [], delai: null };
        groupes.push(courant);
      }
      courant.agents.push(valeur.toLowerCase().split("/")[0].trim());
      enTete = true;
      continue;
    }
    enTete = false;
    if (cle === "crawl-delay" && courant && courant.delai === null && /^\d+(\.\d+)?$/.test(valeur)) {
      courant.delai = Number(valeur);
    }
  }
  const du = (nom) => groupes.filter((g) => g.agents.includes(nom));
  const nomme = du(JETON_ROBOT);
  const retenus = nomme.length > 0 ? nomme : du("*");
  const d = retenus.map((g) => g.delai).find((v) => v !== null && v !== undefined);
  return d !== undefined && Number.isFinite(d) && d > 0 ? d : null;
}

/**
 * Budget de temps d'une source. `epuise()` devient vrai une fois `budgetMs` écoulé depuis la
 * création : le collecteur s'arrête alors et garde ce qu'il a lu (statut « partiel_crawl_delay »).
 * Le délai entre requêtes n'est jamais réduit pour tenir le budget.
 */
export function creerBudgetTemps({ budgetMs = BUDGET_SOURCE_MS, maintenant = () => Date.now() } = {}) {
  const debut = maintenant();
  return { epuise: () => maintenant() - debut >= budgetMs, ecoule: () => maintenant() - debut, budgetMs };
}

/** Début de la raison d'un refus dû à un robots.txt injoignable : le domaine est abandonné pour le run. */
export const RAISON_ABANDON = "robots.txt injoignable";

export class RefusRobots extends Error {
  constructor(url, raison) {
    super(`requête refusée (${raison}) : ${url}`);
    this.name = "RefusRobots";
    this.raison = raison;
    this.url = url;
    /** Vrai : robots.txt du domaine est injoignable, le domaine est abandonné pour le run (50ᵉ amendement). */
    this.abandon = raison.startsWith(RAISON_ABANDON);
  }
}

const estRedirection = (code) => [301, 302, 303, 307, 308].includes(code);

/** Suit les redirections à la main, pour contrôler chaque saut. */
async function suivre(url, envoyer, options, avant) {
  let courante = url;
  for (let i = 0; i <= MAX_REDIRECTIONS; i++) {
    await avant?.(courante);
    const res = await envoyer(courante, { ...options, redirect: "manual" });
    const vers = estRedirection(res.status) ? res.headers.get("location") : null;
    if (!vers) return { res, url: courante };
    await res.body?.cancel();
    if (!["GET", "HEAD"].includes(options.method ?? "GET")) {
      throw new Error(`redirection d'une requête ${options.method} : ${courante}`);
    }
    courante = new URL(vers, courante).href;
  }
  throw new Error(`plus de ${MAX_REDIRECTIONS} redirections : ${url}`);
}

/**
 * `dossier` : cache et incidents partagés entre les processus d'un même run ;
 * null = mémoire seule.
 * `cleSignature` : JWK privé Ed25519 (texte). `undefined` = signature non
 * configurée (clients de test seulement) ; toute autre valeur, vide comprise,
 * active la signature et le signalement de son échec.
 * `delaiMinMs` : délai minimal entre deux envois vers un même hôte (un délai
 * plus long s'ajoute en amont, ou dans `observateur.avant`).
 * `horloge` : { maintenant, dormir } (tests).
 * `observateur` : { avant(url), apres(url, { statut } | { erreur }) }, appelés
 * autour de chaque envoi, robots.txt et redirections compris (scripts d'essai :
 * budget, journal, attente plus longue). `avant` peut attendre ou lever ; il ne
 * remplace jamais l'envoi du client.
 */
export function creerClient({
  envoyer: envoyerBrut = (...a) => fetch(...a),
  dossier = null,
  cleSignature,
  maintenant,
  delaiMinMs = DELAI_MIN_PAR_HOTE_MS,
  horloge = HORLOGE_REELLE,
  observateur = null,
} = {}) {
  const enMemoire = new Map();
  const blocages = new Map();
  const incidents = [];
  const base = dossier ? join(dossier, "fidwastafid-robots") : null;
  if (base) mkdirSync(base, { recursive: true });

  const signaler = (incident) => {
    incidents.push(incident);
    console.error(`::error::robots — ${incident.type} : ${incident.detail}`);
    if (base) appendFileSync(join(base, "incidents.jsonl"), JSON.stringify(incident) + "\n");
  };

  // Signature : préparée une fois ; un échec est signalé une seule fois par processus.
  let signataire = null;
  let echecSignature = false;
  const echec = (raison) => {
    if (echecSignature) return;
    echecSignature = true;
    signaler({ type: "signature", detail: `requêtes envoyées non signées (${raison})` });
  };
  // Préparée au premier envoi : un processus qui n'envoie rien ne signale rien.
  let prepare = false;
  const preparer = () => {
    if (prepare || cleSignature === undefined) return;
    prepare = true;
    try {
      signataire = creerSignataire(cleSignature, maintenant ? { maintenant } : {});
    } catch (err) {
      echec(err.message);
    }
  };
  /** En-têtes d'un envoi : User-Agent imposé, en-têtes Web Bot Auth ajoutés si possible. */
  const entetesEnvoi = (url, initiaux) => {
    preparer();
    const headers = new Headers(initiaux);
    headers.set("User-Agent", USER_AGENT);
    if (signataire) {
      try {
        for (const [k, v] of Object.entries(signataire.entetes(url))) headers.set(k, v);
      } catch (err) {
        echec(err.message);
      }
    }
    return headers;
  };
  // Délai minimal par hôte (45ᵉ amendement) : chaque envoi réserve son créneau
  // au moment de l'appel, même en parallèle ; les délais plus longs des sources
  // (THROTTLE_MS des extracteurs) s'ajoutent en amont et restent inchangés.
  // 52ᵉ amendement : intervalle d'un hôte = max(delaiMinMs, Crawl-delay déclaré). Le créneau
  // de chaque envoi est mémorisé (`dernierCreneau`) : l'intervalle appris après la lecture de
  // robots.txt s'applique dès l'envoi suivant, y compris celui qui suit robots.txt lui-même.
  const dernierCreneau = new Map();
  const intervalles = new Map(); // hôte → { declare (s) | null, ms }
  const intervalle = (hote) => intervalles.get(hote)?.ms ?? delaiMinMs;
  /** Attend le créneau de `url` sur son hôte : jamais deux envois à moins de l'intervalle de l'hôte. */
  const patienter = async (url) => {
    const hote = new URL(url).host.toLowerCase();
    const precedent = dernierCreneau.get(hote);
    const t = Math.max(horloge.maintenant(), precedent === undefined ? -Infinity : precedent + intervalle(hote));
    dernierCreneau.set(hote, t);
    const attente = t - horloge.maintenant();
    if (attente > 0) await horloge.dormir(attente);
  };
  /** Applique (et journalise une fois) le Crawl-delay lu dans robots.txt pour `origine`. */
  const appliquerCrawlDelay = (origine, contenu) => {
    const hote = new URL(origine).host.toLowerCase();
    if (intervalles.has(hote) || contenu === undefined) return;
    const declare = analyserCrawlDelay(contenu);
    const ms = Math.max(delaiMinMs, declare === null ? 0 : declare * 1000);
    intervalles.set(hote, { declare, ms });
    console.log(`ℹ️ robots — Crawl-delay ${hote} : ${declare === null ? "non déclaré" : `${declare} s`}, intervalle appliqué ${ms / 1000} s`);
  };
  /** Envoi unique : tout passe ici, robots.txt et redirections compris. Signé après l'attente. */
  const envoyer = async (url, options = {}) => {
    await patienter(url);
    await observateur?.avant?.(url);
    let res;
    try {
      res = await envoyerBrut(url, { ...options, headers: entetesEnvoi(url, options.headers) });
    } catch (err) {
      observateur?.apres?.(url, { erreur: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message) });
      throw err;
    }
    observateur?.apres?.(url, { statut: res.status });
    return res;
  };
  /** Pour un client qui n'envoie pas lui-même (navigateur de discover-site.mjs) : attente puis en-têtes. */
  const entetes = async (url, initiaux = {}) => {
    await patienter(url);
    return Object.fromEntries(entetesEnvoi(url, initiaux));
  };

  /** { contenu } (règles), ou { injoignable } (rien d'autorisé). */
  async function telecharger(origine) {
    try {
      const { res } = await suivre(`${origine}/robots.txt`, envoyer, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(DELAI_ROBOTS_MS),
      });
      if (res.status === 200) return { contenu: await res.text() };
      await res.body?.cancel();
      // Absent (RFC 9309 : 4xx) : autorisé. 401/403/429 : le robot est bloqué ou
      // freiné, ce n'est pas une absence.
      if (res.status >= 400 && res.status < 500 && ![401, 403, 429].includes(res.status)) return { contenu: "" };
      return { injoignable: `HTTP ${res.status}` };
    } catch (err) {
      return { injoignable: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message ?? "erreur réseau") };
    }
  }

  async function chargerRegles(origine) {
    const fichier = base && join(base, `${createHash("sha256").update(origine).digest("hex")}.json`);
    if (fichier && existsSync(fichier)) return JSON.parse(readFileSync(fichier, "utf8"));
    const regles = await telecharger(origine);
    if (fichier) writeFileSync(fichier, JSON.stringify(regles));
    if (regles.injoignable) signaler({ type: "injoignable", detail: `${origine}/robots.txt (${regles.injoignable})` });
    return regles;
  }

  function lire(origine) {
    if (!enMemoire.has(origine)) enMemoire.set(origine, chargerRegles(origine));
    return enMemoire.get(origine);
  }

  /** Raison du refus, ou null si la requête est permise. */
  async function refus(url) {
    const { origin: origine, protocol } = new URL(url);
    if (!/^https?:$/.test(protocol)) return "protocole";
    if ((blocages.get(origine) ?? 0) >= MAX_BLOCAGES) return "domaine suspendu : il bloque le robot";
    const regles = await lire(origine);
    appliquerCrawlDelay(origine, regles.contenu);
    if (regles.injoignable) return `${RAISON_ABANDON} : ${regles.injoignable}`;
    return robotsParser(`${origine}/robots.txt`, regles.contenu).isAllowed(url, USER_AGENT) ? null : "interdit par robots.txt";
  }

  const autorise = async (url) => (await refus(url)) === null;

  /** fetch, avec robots.txt contrôlé à chaque saut et User-Agent imposé. */
  async function requeter(url, options = {}) {
    const headers = new Headers(options.headers);
    headers.set("User-Agent", USER_AGENT);
    const { res, url: finale } = await suivre(String(url), envoyer, { ...options, headers }, async (u) => {
      const raison = await refus(u);
      if (!raison) return;
      const erreur = new RefusRobots(u, raison);
      // 50ᵉ amendement : robots.txt injoignable = domaine abandonné pour le run. Une seule
      // tentative (le résultat est en cache), aucune autre requête, et le domaine est compté
      // une fois (incident « injoignable », signalé au téléchargement), pas une fois par URL.
      if (!erreur.abandon) signaler({ type: "refus", detail: `${u} (${raison})` });
      throw erreur;
    });
    const origine = new URL(finale).origin;
    if (res.status === 401 || res.status === 403) {
      const n = (blocages.get(origine) ?? 0) + 1;
      blocages.set(origine, n);
      if (n === MAX_BLOCAGES) signaler({ type: "blocage", detail: `${origine} (${n} réponses 401/403 consécutives, domaine suspendu)` });
    } else {
      blocages.set(origine, 0);
    }
    return res;
  }

  /** Règles robots.txt d'une origine, lues par le client lui-même : { contenu } ou { injoignable }. */
  const regles = async (origine) => {
    const o = new URL(origine).origin;
    const r = await lire(o);
    appliquerCrawlDelay(o, r.contenu);
    return r;
  };
  /** Crawl-delay déclaré et intervalle appliqué par hôte (journal du run, simulations). */
  const delais = () => Object.fromEntries([...intervalles].map(([h, v]) => [h, { crawlDelayS: v.declare, intervalleMs: v.ms }]));

  return { autorise, requeter, entetes, regles, delais, incidents, signe: () => signataire !== null && !echecSignature };
}
