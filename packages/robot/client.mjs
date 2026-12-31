// ============================================================
// FIDWASTAFID — robots.txt et client HTTP unique (lot SRC-1, CONTRAT-V1 §3,
// trente-deuxième amendement)
//
// Module partagé (lot BOT-1b) : le pipeline (apps/pipeline/robots.mjs) et les
// scripts d'essai et d'audit utilisent ce même code, jamais une copie. Le site
// (apps/web) n'envoie aucune requête du robot (64ᵉ amendement).
//
// TOUTE requête vers une enseigne ou son CDN passe par `requeter` : robots.txt
// vérifié avant chaque requête, redirections comprises, et User-Agent déclaré.
// Une URL refusée lève RefusRobots, comptée et signalée sur Discord en fin de
// run (signaler-fin-run.mjs). Aucun contournement. robots.txt injoignable (TLS,
// DNS, délai, erreur) : le domaine est abandonné pour le reste du run (50ᵉ
// amendement) — RefusRobots.abandon vaut vrai, l'incident « injoignable » est
// compté une seule fois, aucun refus par URL.
//
// Robot strictement signé (45ᵉ et 64ᵉ amendements, lot BOT-2) :
//  - chaque envoi, robots.txt et sauts de redirection compris, est signé
//    (webBotAuth.mjs) ; clé absente, clé invalide ou erreur de signature :
//    SignatureImpossible, AUCUN envoi, incident « signature » ;
//  - premier 401, premier 403 ou premier défi (cf-mitigated: challenge, quel que
//    soit le code) : HoteSuspendu, plus aucune requête vers le site pour ce run,
//    étapes suivantes comprises ;
//  - 429 et 503 : Retry-After respecté en entier (10 s sans Retry-After), deux
//    réessais au plus par requête ; attente plus longue que le budget de temps du site
//    ou que le reste du plafond commun à toute la collecte (8 minutes, tous
//    sites et toutes étapes), ou réessais épuisés : le site est laissé pour ce
//    run, de la même façon. Une attente n'est jamais raccourcie ;
//  - une seule requête à la fois par hôte, une par seconde au plus, Crawl-delay
//    respecté.
//
// Aucune source laissée sans cause connue (76ᵉ amendement, lot REPRISE-1) :
//  - robots.txt sans réponse (délai dépassé, ETIMEDOUT, UND_ERR_CONNECT_TIMEOUT) : UNE seconde tentative, signée de
//    nouveau, deux minutes plus tard au moins ; ces attentes sont plafonnées par job. Rien d'autre n'est réessayé ainsi ;
//  - réponse 4xx ou 5xx définitive, ou défi : la réponse déjà reçue est lue (refus.mjs), jamais redemandée, et son
//    constat part dans les incidents (type « cause »). `attendus` : codes normaux pour l'appelant, non constatés.
//
// Les étapes du run sont des processus distincts : robots.txt (un jour au plus),
// sites laissés, derniers envois et incidents sont des fichiers de RUNNER_TEMP,
// propre à chaque job GitHub. Hors GitHub : mémoire du processus.
// ============================================================

import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import robotsParser from "robots-parser";
import { CAUSE_INCONNUE, constaterRefus, resumeRefus } from "./refus.mjs";
import { creerSignataire } from "./webBotAuth.mjs";

export const USER_AGENT = "FidwastafidBot/1.0 (+https://fidwastafid.com/robot)";
export const DELAI_ROBOTS_MS = 10_000;
/** Délai minimal entre deux requêtes vers un même hôte (45ᵉ amendement, lot BOT-1). */
export const DELAI_MIN_PAR_HOTE_MS = 1000;
const HORLOGE_REELLE = { maintenant: () => Date.now(), dormir: (ms) => new Promise((r) => setTimeout(r, ms)) };
const MAX_REDIRECTIONS = 10;
/** Réessais au plus pour une requête, redirections comprises (64ᵉ amendement). */
export const REESSAIS_MAX = 2;
/** Attente après un 429 ou un 503 sans Retry-After lisible. */
export const ATTENTE_SANS_RETRY_AFTER_MS = 10_000;
/**
 * Plafond des attentes demandées par les sites (429, 503), au total pour toute la collecte : les jobs
 * GitHub ont une limite (pipeline-quotidien.yml). L'attente normale (une seconde, Crawl-delay) n'y compte pas.
 */
export const PLAFOND_ATTENTES_MS = 8 * 60 * 1000;
/** Durée de vie maximale d'un robots.txt lu. */
export const ROBOTS_VALABLE_MS = 24 * 60 * 60 * 1000;

/**
 * Délai laissé à CHAQUE adresse d'un site pour accepter la connexion. Node n'en laisse que 250 ms : un site lent à joindre
 * échouait en une demi-seconde (ETIMEDOUT), bien avant nos propres délais, qui ne changent pas. Réglé ici seulement, pour tout
 * le processus : `fetch` l'applique donc à robots.txt, aux pages, aux fiches et aux photos.
 */
export const DELAI_PAR_ADRESSE_MS = 2_500;
setDefaultAutoSelectFamilyAttemptTimeout(DELAI_PAR_ADRESSE_MS);

/** Attente avant la seconde et dernière tentative d'un robots.txt sans réponse (76ᵉ amendement). */
export const ATTENTE_ROBOTS_MS = 2 * 60 * 1000;
/** Plafond de ces attentes pour un job, tous sites confondus. */
export const PLAFOND_ATTENTES_ROBOTS_MS = 10 * 60 * 1000;
const DELAI_DEPASSE = "délai dépassé";
/** Seules pannes qui valent « ne répond pas » : jamais un refus, un certificat, une connexion refusée ou coupée. */
const SANS_REPONSE = new Set([DELAI_DEPASSE, "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"]);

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
  for (const brute of String(contenu ?? "").split(/\r\n|\r|\n/)) {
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
 * Le délai entre requêtes n'est jamais réduit pour tenir le budget. `horsBudget` : temps à ne pas compter (attente avant
 * la seconde tentative d'un robots.txt), sans quoi une source au budget court n'aurait plus rien à lire après elle.
 */
export function creerBudgetTemps({ budgetMs = BUDGET_SOURCE_MS, maintenant = () => Date.now(), horsBudget = () => 0 } = {}) {
  const debut = maintenant();
  const dejaAttendu = horsBudget();
  const ecoule = () => maintenant() - debut - (horsBudget() - dejaAttendu);
  return { epuise: () => ecoule() >= budgetMs, ecoule, budgetMs };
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

/** La requête ne peut pas être signée : elle n'est pas envoyée, et aucune autre ne le sera (64ᵉ amendement). */
export class SignatureImpossible extends Error {
  constructor(raison) {
    super(`signature impossible, aucune requête envoyée (${raison})`);
    this.name = "SignatureImpossible";
    this.raison = raison;
    /** Comme RefusRobots.abandon : inutile de continuer le parcours. */
    this.abandon = true;
  }
}

/** Le site a refusé le robot, ou demande une attente trop longue : laissé jusqu'à la collecte suivante. */
export class HoteSuspendu extends RefusRobots {
  constructor(url, { motif, statut = null }) {
    super(url, `site laissé jusqu'à la prochaine collecte : ${motif}`);
    this.name = "HoteSuspendu";
    this.motif = motif;
    this.statut = statut;
    this.abandon = true;
  }
}

/** Retry-After (secondes ou date HTTP) en millisecondes ; null si absent ou illisible. */
export function delaiRetryAfter(valeur, maintenant) {
  const v = String(valeur ?? "").trim();
  if (!v) return null;
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  const date = Date.parse(v);
  return Number.isNaN(date) ? null : Math.max(0, date - maintenant);
}

/** Motif de refus d'une réponse (401, 403, défi quel que soit le code), ou null. */
function motifRefus(res) {
  if (/^\s*challenge\s*$/i.test(res.headers.get("cf-mitigated") ?? "")) return `vérification anti-robot, HTTP ${res.status}`;
  return res.status === 401 || res.status === 403 ? `HTTP ${res.status}` : null;
}

const estRedirection = (code) => [301, 302, 303, 307, 308].includes(code);

/** Suit les redirections à la main, pour contrôler chaque saut. */
async function suivre(url, envoyer, options, avant) {
  const essais = { faits: 0 }; // réessais de cette requête, tous sauts confondus
  let courante = url;
  for (let i = 0; i <= MAX_REDIRECTIONS; i++) {
    await avant?.(courante);
    const res = await envoyer(courante, { ...options, redirect: "manual" }, essais);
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
 * `dossierHotes` : sites laissés et derniers envois, partagés de même ; par
 * défaut `dossier`.
 * `cleSignature` : JWK privé Ed25519 (texte). Absente ou invalide : aucun envoi.
 * `arret` : fonction qui rend un motif d'arrêt de la collecte, ou null (contrôle
 * de la clé en début de run) ; un motif interdit tout envoi.
 * `essaiSansSignature` : TESTS SEULEMENT, avec un envoi simulé (`envoyer`).
 * `budgetMs` : temps disponible par hôte pour respecter un Retry-After.
 * `plafondAttentesMs` : total des attentes de ce genre, tous hôtes et tous
 * processus du run confondus (partagé par `dossierHotes`).
 * `plafondAttentesRobotsMs` : total des attentes avant une seconde tentative de robots.txt, pour le job `job`.
 * `fichierIncidents` : nom du fichier des incidents dans `dossier` ; un autre nom les garde hors du message de fin de collecte.
 * `limitesRefus` : { octetsMax, delaiMs } de la lecture d'une page de refus (tests).
 * `delaiMinMs` : délai minimal entre deux envois vers un même hôte (un délai
 * plus long s'ajoute en amont, ou dans `observateur.avant`).
 * `delaisParSite` : { site sans « www. » : ms }, délai minimal plus long pour un site (RATTRAPAGE-1) ; il n'est jamais plus court.
 * `horloge` : { maintenant, dormir } (tests).
 * `observateur` : { avant(url), apres(url, { statut } | { erreur }) }, appelés
 * autour de chaque envoi, robots.txt et redirections compris (scripts d'essai :
 * budget, journal, attente plus longue). `avant` peut attendre ou lever ; il ne
 * remplace jamais l'envoi du client.
 */
export function creerClient({
  envoyer: envoiFourni,
  dossier = null,
  dossierHotes = dossier,
  cleSignature,
  arret = () => null,
  essaiSansSignature = false,
  budgetMs = BUDGET_SOURCE_MS,
  limitesRefus = {},
  fichierIncidents = "incidents.jsonl",
  plafondAttentesMs = PLAFOND_ATTENTES_MS,
  plafondAttentesRobotsMs = PLAFOND_ATTENTES_ROBOTS_MS,
  job = "run",
  maintenant,
  delaiMinMs = DELAI_MIN_PAR_HOTE_MS,
  delaisParSite = {},
  horloge = HORLOGE_REELLE,
  observateur = null,
} = {}) {
  if (essaiSansSignature && !envoiFourni) throw new Error("essaiSansSignature : réservé aux tests, avec un envoi simulé");
  const envoyerBrut = envoiFourni ?? ((...a) => fetch(...a));
  const enMemoire = new Map(); // origine → { lu, regles: promesse }
  const incidents = [];
  const base = dossier ? join(dossier, "fidwastafid-robots") : null;
  const baseHotes = dossierHotes ? join(dossierHotes, "fidwastafid-robots") : null;
  for (const d of [base, baseHotes]) if (d) mkdirSync(d, { recursive: true });

  const signaler = (incident) => {
    incidents.push(incident);
    console.error(`::error::robots — ${incident.type} : ${incident.detail}`);
    if (base) appendFileSync(join(base, fichierIncidents), JSON.stringify(incident) + "\n");
  };

  /** Constats des refus, à part des incidents : ils les expliquent, ils n'en ajoutent pas. */
  const constats = [];
  const noterConstat = (constat) => {
    constats.push(constat);
    if (base) appendFileSync(join(base, fichierIncidents), JSON.stringify({ type: "cause", detail: `${constat.adresse} (${constat.resume})`, constat }) + "\n");
  };
  /** Lit la réponse d'un refus. Ne lève jamais : l'arrêt du site ne dépend pas de cette lecture. */
  const lireRefus = async (res, url) => {
    try {
      return await constaterRefus(res, { url, maintenant: horloge.maintenant(), ...limitesRefus });
    } catch (err) {
      console.log(`::warning::robots — refus de ${new URL(url).host}, réponse illisible (${err?.name ?? "erreur"}), ${CAUSE_INCONNUE}`);
      return { constat: null, copie: new Response(null, { status: res.status, headers: res.headers }) };
    }
  };
  /** `arret` : le site est laissé pour ce run. */
  const garder = ({ constat: c } = {}, arret) => {
    if (!c) return;
    noterConstat({ ...c, resume: resumeRefus(c), arret });
    console.log(`::warning::robots — refus ${c.nature} ${c.adresse} : ${resumeRefus(c)} | en-têtes ${JSON.stringify(c.entetes)} | titre « ${c.titre} » | texte « ${c.texte} »`);
  };
  /** Dernière réponse 429 ou 503 de chaque hôte, lue pendant l'attente : elle explique l'arrêt si l'attente est trop longue. */
  const refusEnAttente = new Map();

  // Signature : préparée au premier envoi (un processus qui n'envoie rien ne signale rien) ; un échec
  // est définitif et signalé une seule fois par processus.
  let signataire = null;
  let echecSignature = null;
  const refuserSignature = (raison) => {
    if (!echecSignature) {
      echecSignature = new SignatureImpossible(raison);
      signaler({ type: "signature", detail: `signature impossible, aucune requête envoyée (${raison})` });
    }
    throw echecSignature;
  };
  const exigerSignature = () => {
    if (echecSignature) throw echecSignature;
    const motif = arret();
    if (motif) refuserSignature(motif);
    if (essaiSansSignature || signataire) return;
    try {
      signataire = creerSignataire(cleSignature, maintenant ? { maintenant } : {});
    } catch (err) {
      // SyntaxError de JSON.parse cite le texte lu : jamais recopié, ce serait la clé.
      refuserSignature(err instanceof SyntaxError ? "clé illisible" : err.message);
    }
  };
  /** En-têtes d'un envoi : User-Agent imposé et en-têtes Web Bot Auth. Lève si la signature échoue. */
  const entetesEnvoi = (url, initiaux) => {
    exigerSignature();
    const headers = new Headers(initiaux);
    headers.set("User-Agent", USER_AGENT);
    if (signataire) {
      try {
        for (const [k, v] of Object.entries(signataire.entetes(url))) headers.set(k, v);
      } catch (err) {
        refuserSignature(err.message);
      }
    }
    return headers;
  };

  // État d'un hôte, en mémoire et, dans un run, en fichier : lu avant chaque envoi, donc vu par
  // les étapes suivantes (les étapes d'un job s'exécutent l'une après l'autre).
  const etats = new Map();
  const nomEtat = (genre, cle) => `${genre}-${createHash("sha256").update(cle).digest("hex")}`;
  const lireEtat = (genre, cle) => {
    const nom = nomEtat(genre, cle);
    const fichier = baseHotes && join(baseHotes, `${nom}.json`);
    return fichier ? (existsSync(fichier) ? JSON.parse(readFileSync(fichier, "utf8")) : null) : (etats.get(nom) ?? null);
  };
  const ecrireEtat = (genre, cle, valeur) => {
    const nom = nomEtat(genre, cle);
    if (baseHotes) writeFileSync(join(baseHotes, `${nom}.json`), JSON.stringify(valeur));
    else etats.set(nom, valeur);
  };
  const hoteDe = (url) => new URL(url).host.toLowerCase();
  // Un site refusé l'est avec et sans « www. ».
  const siteDe = (url) => hoteDe(url).replace(/^www\./, "");
  const delaiMinDe = (url) => Math.max(delaiMinMs, delaisParSite[siteDe(url)] ?? 0);

  const verifierSuspension = (url) => {
    const s = lireEtat("suspendu", siteDe(url));
    if (s) throw new HoteSuspendu(url, s);
  };
  /** Laisse le site pour tout le run. Un robots.txt en cause est déjà compté « injoignable ». */
  const suspendre = (url, motif, statut) => {
    ecrireEtat("suspendu", siteDe(url), { motif, statut });
    if (new URL(url).pathname !== "/robots.txt") {
      signaler({ type: "blocage", detail: `${new URL(url).origin} (${motif}, site laissé jusqu'à la prochaine collecte)` });
    }
    return new HoteSuspendu(url, { motif, statut });
  };

  // Rythme par hôte : intervalle = max(délai minimal du site, Crawl-delay déclaré) (45ᵉ et 52ᵉ amendements) ;
  // les délais plus longs des sources (THROTTLE_MS des extracteurs) s'ajoutent en amont. Le créneau
  // de chaque envoi est mémorisé : l'intervalle appris après la lecture de robots.txt s'applique
  // dès l'envoi suivant. `pasAvant` : fin d'un Retry-After.
  const intervalles = new Map(); // hôte → { declare (s) | null, ms }
  const premierEnvoi = new Map(); // hôte → début de son budget de temps dans ce processus
  const patienter = async (url) => {
    const hote = hoteDe(url);
    const present = horloge.maintenant();
    if (!premierEnvoi.has(hote)) premierEnvoi.set(hote, present);
    const { dernier = -Infinity, pasAvant = -Infinity, statut = null } = lireEtat("creneau", hote) ?? {};
    if (pasAvant > present && pasAvant - premierEnvoi.get(hote) > budgetMs) {
      const arret = suspendre(url, `HTTP ${statut}, attente demandée de ${Math.ceil((pasAvant - present) / 1000)} s`, statut);
      garder(await refusEnAttente.get(hote), true);
      throw arret;
    }
    const normal = Math.max(present, dernier + (intervalles.get(hote)?.ms ?? delaiMinDe(url)));
    if (pasAvant > normal) {
      // Réservé avant d'attendre : deux sites qui attendent en même temps ne se partagent pas le même reste.
      const { totalMs = 0 } = lireEtat("attentes", "run") ?? {};
      const attente = pasAvant - normal;
      if (totalMs + attente > plafondAttentesMs) {
        const s = (ms) => Math.ceil(ms / 1000);
        const arret = suspendre(url, `HTTP ${statut}, attente demandée de ${s(pasAvant - present)} s, plafond commun de ${s(plafondAttentesMs)} s (déjà ${s(totalMs)} s)`, statut);
        garder(await refusEnAttente.get(hote), true);
        throw arret;
      }
      ecrireEtat("attentes", "run", { totalMs: totalMs + attente });
    }
    const t = Math.max(normal, pasAvant);
    ecrireEtat("creneau", hote, { dernier: t });
    if (t > present) await horloge.dormir(t - present);
  };
  /** Applique (et journalise une fois) le Crawl-delay lu dans robots.txt pour `origine`. */
  const appliquerCrawlDelay = (origine, contenu) => {
    const hote = new URL(origine).host.toLowerCase();
    if (contenu === undefined) return;
    const declare = analyserCrawlDelay(contenu);
    if (intervalles.has(hote) && intervalles.get(hote).declare === declare) return;
    const ms = Math.max(delaiMinDe(origine), declare === null ? 0 : declare * 1000);
    intervalles.set(hote, { declare, ms });
    console.log(`ℹ️ robots — Crawl-delay ${hote} : ${declare === null ? "non déclaré" : `${declare} s`}, intervalle appliqué ${ms / 1000} s`);
  };
  /** Une seule requête en cours par hôte : après un refus, aucune autre n'est déjà partie. */
  const files = new Map();
  const enFile = (hote, tache) => {
    const suite = (files.get(hote) ?? Promise.resolve()).then(tache);
    files.set(hote, suite.catch(() => {}));
    return suite;
  };
  /**
   * Envoi unique : tout passe ici, robots.txt et redirections compris. Signé après l'attente.
   * `delaiMs` : délai de chaque tentative (les attentes demandées par le site n'y comptent pas).
   */
  const envoyer = (url, { delaiMs, ...options }, essais) =>
    enFile(hoteDe(url), async () => {
      for (;;) {
        exigerSignature();
        verifierSuspension(url);
        await patienter(url);
        verifierSuspension(url);
        await observateur?.avant?.(url);
        const headers = entetesEnvoi(url, options.headers);
        let res;
        try {
          res = await envoyerBrut(url, { ...options, headers, ...(delaiMs ? { signal: AbortSignal.timeout(delaiMs) } : {}) });
        } catch (err) {
          observateur?.apres?.(url, { erreur: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message) });
          throw err;
        }
        observateur?.apres?.(url, { statut: res.status });
        const refuse = motifRefus(res);
        if (refuse) {
          const arret = suspendre(url, refuse, res.status); // l'arrêt d'abord, la lecture de la page ensuite
          garder(await lireRefus(res, url), true);
          throw arret;
        }
        if (res.status !== 429 && res.status !== 503) return res;
        if (essais.faits >= REESSAIS_MAX) {
          const arret = suspendre(url, `HTTP ${res.status} après ${REESSAIS_MAX} réessais`, res.status);
          garder(await lireRefus(res, url), true);
          throw arret;
        }
        essais.faits++;
        const present = horloge.maintenant();
        const attente = delaiRetryAfter(res.headers.get("retry-after"), present) ?? ATTENTE_SANS_RETRY_AFTER_MS;
        ecrireEtat("creneau", hoteDe(url), { ...lireEtat("creneau", hoteDe(url)), pasAvant: present + attente, statut: res.status });
        refusEnAttente.set(hoteDe(url), lireRefus(res, url)); // lue pendant l'attente, sans la retarder
      }
    });

  /** Temps passé par ce processus à attendre une seconde tentative : à ne pas compter dans le budget d'une source. */
  let attenteRobots = 0;
  /** Réserve l'attente avant une seconde tentative ; faux si le plafond du job serait dépassé. */
  const reserverAttenteRobots = () => {
    const { totalMs = 0 } = lireEtat("attentes-robots", job) ?? {};
    if (totalMs + ATTENTE_ROBOTS_MS > plafondAttentesRobotsMs) return false;
    ecrireEtat("attentes-robots", job, { totalMs: totalMs + ATTENTE_ROBOTS_MS });
    return true;
  };

  /**
   * robots.txt d'une origine, avec une seconde et dernière tentative s'il n'a pas répondu (76ᵉ amendement). L'envoi repasse
   * par `envoyer` : nouvelle signature, rythme et suspension contrôlés comme pour toute requête.
   */
  async function telecharger(origine) {
    const premiere = await tenter(origine);
    if (!SANS_REPONSE.has(premiere.injoignable)) return premiere;
    if (!reserverAttenteRobots()) return { injoignable: `${premiere.injoignable}, pas de seconde tentative : attentes du job épuisées, ${CAUSE_INCONNUE}` };
    console.log(`⏳ robots — ${origine}/robots.txt sans réponse (${premiere.injoignable}) : seconde et dernière tentative dans ${ATTENTE_ROBOTS_MS / 1000} s.`);
    await horloge.dormir(ATTENTE_ROBOTS_MS);
    attenteRobots += ATTENTE_ROBOTS_MS;
    const seconde = await tenter(origine);
    if (SANS_REPONSE.has(seconde.injoignable)) return { injoignable: `${seconde.injoignable}, injoignable deux fois, ${CAUSE_INCONNUE}` };
    if (seconde.injoignable) return { injoignable: `${seconde.injoignable}, après une première tentative sans réponse` };
    console.log(`ℹ️ robots — ${origine}/robots.txt : répondu à la seconde tentative (première : ${premiere.injoignable}).`);
    return { ...seconde, secondeTentative: premiere.injoignable };
  }

  /** Une tentative : { contenu } (règles), ou { injoignable } (rien d'autorisé). */
  async function tenter(origine) {
    try {
      const { res } = await suivre(`${origine}/robots.txt`, envoyer, {
        headers: { "User-Agent": USER_AGENT },
        delaiMs: DELAI_ROBOTS_MS,
      });
      if (res.status === 200) return { contenu: await res.text() };
      // Absent : site ouvert. Tout autre code est une erreur : rien n'est lu.
      // 400 compris (BIOU-2, 25/12/2026) : la RFC 9309 (2.3.1.3) range les 4xx dans « indisponible », et le stockage Azure
      // des photos de Biougnach répond 400 à /robots.txt (run 51765909138). 401, 403, 429 et 451 restent des refus.
      if ([400, 404, 410].includes(res.status)) {
        await res.body?.cancel();
        return { contenu: "" };
      }
      if (res.status >= 400) garder(await lireRefus(res, `${origine}/robots.txt`), true);
      else await res.body?.cancel();
      return { injoignable: `HTTP ${res.status}` };
    } catch (err) {
      if (err instanceof SignatureImpossible) throw err;
      if (err instanceof HoteSuspendu) return { injoignable: err.motif };
      return { injoignable: err?.name === "TimeoutError" ? DELAI_DEPASSE : (err?.cause?.code ?? err?.message ?? "erreur réseau") };
    }
  }

  const perime = (lu) => horloge.maintenant() - lu >= ROBOTS_VALABLE_MS;

  async function chargerRegles(origine) {
    const fichier = base && join(base, `${createHash("sha256").update(origine).digest("hex")}.json`);
    if (fichier && existsSync(fichier)) {
      const connues = JSON.parse(readFileSync(fichier, "utf8"));
      if (!perime(connues.lu)) return connues;
    }
    const regles = { ...(await telecharger(origine)), lu: horloge.maintenant() };
    if (fichier) writeFileSync(fichier, JSON.stringify(regles));
    if (regles.injoignable) signaler({ type: "injoignable", detail: `${origine}/robots.txt (${regles.injoignable})` });
    // Rien n'est perdu, mais une source qui faiblit doit se voir : dite au message de fin de collecte.
    if (regles.secondeTentative && base) {
      appendFileSync(join(base, fichierIncidents), JSON.stringify({ type: "seconde_tentative", detail: `${origine}/robots.txt (${regles.secondeTentative})` }) + "\n");
    }
    return regles;
  }

  async function lire(origine) {
    const connues = await enMemoire.get(origine);
    if (connues && !perime(connues.lu)) return connues;
    // Relecture après l'attente : un autre appel peut avoir déjà lancé le chargement.
    const enCours = enMemoire.get(origine);
    if (enCours && (await enCours) !== connues) return enCours;
    const chargement = chargerRegles(origine);
    enMemoire.set(origine, chargement);
    return chargement;
  }

  /** Raison du refus, ou null si la requête est permise. */
  async function refus(url) {
    const { origin: origine, protocol } = new URL(url);
    if (!/^https?:$/.test(protocol)) return "protocole";
    exigerSignature();
    verifierSuspension(url);
    const regles = await lire(origine);
    verifierSuspension(url);
    appliquerCrawlDelay(origine, regles.contenu);
    if (regles.injoignable) return `${RAISON_ABANDON} : ${regles.injoignable}`;
    return robotsParser(`${origine}/robots.txt`, regles.contenu).isAllowed(url, USER_AGENT) ? null : "interdit par robots.txt";
  }

  /** Vrai si l'URL peut être demandée. Lève SignatureImpossible : aucune réponse ne serait vraie. */
  const autorise = async (url) => {
    try {
      return (await refus(url)) === null;
    } catch (err) {
      if (err instanceof HoteSuspendu) return false;
      throw err;
    }
  };

  /**
   * fetch, avec robots.txt contrôlé à chaque saut, User-Agent imposé et signature. `delaiMs` : délai
   * de chaque tentative, à utiliser à la place de `signal`, qui couperait l'attente d'un Retry-After.
   * Réponse 4xx ou 5xx : son corps est lu ici pour en garder la cause (76ᵉ amendement), 64 Ko au plus, sauf pour les
   * codes de `attendus` (404 d'une fiche ou d'une photo disparue), rendus tels quels.
   */
  async function requeter(url, { attendus = [], ...options } = {}) {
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
    if (res.status < 400 || attendus.includes(res.status)) return res;
    const lu = await lireRefus(res, finale);
    garder(lu, false);
    return lu.copie;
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

  return { autorise, requeter, regles, delais, incidents, constats, attenteRobotsMs: () => attenteRobots, signe: () => signataire !== null && !echecSignature };
}
