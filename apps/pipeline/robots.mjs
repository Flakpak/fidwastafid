// ============================================================
// FIDWASTAFID — robots.txt et client HTTP unique (lot SRC-1, CONTRAT-V1 §3,
// trente-deuxième amendement)
//
// TOUTE requête vers une enseigne ou son CDN passe par `requeter` : robots.txt
// vérifié avant chaque requête, redirections comprises, et User-Agent déclaré.
// Une URL refusée lève RefusRobots, comptée et signalée sur Discord en fin de
// run (signaler-robots.mjs). Aucun contournement : ni autre User-Agent, ni
// nouvel essai.
//
// robots.txt : lu une fois par run et par domaine. Les étapes du run sont des
// processus distincts : le cache et les incidents sont des fichiers de
// RUNNER_TEMP, propre à chaque job GitHub. Hors GitHub : mémoire du processus.
// ============================================================

import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import robotsParser from "robots-parser";

export const USER_AGENT = "FidwastafidBot/1.0 (+https://fidwastafid.com)";
export const DELAI_ROBOTS_MS = 10_000;
const MAX_REDIRECTIONS = 10;
/** Réponses 401/403 consécutives d'un domaine : il bloque le robot, il est suspendu. */
export const MAX_BLOCAGES = 3;

export class RefusRobots extends Error {
  constructor(url, raison) {
    super(`requête refusée (${raison}) : ${url}`);
    this.name = "RefusRobots";
    this.raison = raison;
    this.url = url;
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
 */
export function creerClient({ envoyer = (...a) => fetch(...a), dossier = null } = {}) {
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
    if (regles.injoignable) return `robots.txt injoignable : ${regles.injoignable}`;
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
      signaler({ type: "refus", detail: `${u} (${raison})` });
      throw new RefusRobots(u, raison);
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

  return { autorise, requeter, incidents };
}

const client = creerClient({ dossier: process.env.RUNNER_TEMP || null });
export const autorise = client.autorise;
export const requeter = client.requeter;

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
    `⚠️ fidwastafid — collecte : ${nombre("refus")} requête(s) refusée(s), ${nombre("injoignable")} robots.txt injoignable(s), ${nombre("blocage")} domaine(s) suspendu(s)`,
    run,
    ...uniques,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2000);
}
