// ============================================================
// FIDWASTAFID — SRC-HT-2, lecture polie d'un site (audit, NON BRANCHÉ AU PIPELINE)
//
// Aucun envoi propre : tout passe par le client signé commun (packages/robot). Ce module ajoute, par
// l'observateur du client, les règles de l'essai, plus strictes :
//   - plafond de requêtes par site (robots.txt et redirections compris) ;
//   - 2 s au moins entre deux requêtes d'un même domaine enregistré, ou son Crawl-delay s'il est plus long ;
//   - premier 401, 403, 429 ou défi anti-robot : plus aucune requête vers ce site ;
//   - hôtes interdits (sites de bons plans, comparateurs, Jumia, api.marjanemall.ma) : jamais joints, même par redirection ;
//   - signature impossible : arrêt complet, rien n'est envoyé.
// En-têtes des refus : lus en observation seule sur le canal de diagnostic de Node (undici), car le client
// ne rend pas la réponse d'un robots.txt refusé.
// ============================================================
import diagnostics from "node:diagnostics_channel";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, brotliDecompressSync, inflateSync, constants } from "node:zlib";
import { creerClient, analyserCrawlDelay, RefusRobots } from "../../../packages/robot/client.mjs";

export const DELAI_MIN_MS = 2000;
const TIMEOUT_MS = 25_000;
const HOTES_INTERDITS = /(^|\.)(jumia\.(ma|com)|bch7al\.ma|dealabs\.com|hmizate\.ma|api\.marjanemall\.ma)$/;
const SUFFIXES_DOUBLES = /\.(co|net|org|ac|gov|press)\.ma$/;

/** Domaine enregistré : « www.boutika.co.ma » → « boutika.co.ma ». */
export const cleSite = (url) => {
  const h = new URL(url).hostname.toLowerCase();
  return h.split(".").slice(SUFFIXES_DOUBLES.test(h) ? -3 : -2).join(".");
};

export class ArretSite extends Error {}
export class BudgetEpuise extends Error {}
export class SignatureImpossible extends Error {}

// ---------- observation des réponses ----------
const reponses = new Map(); // url → { statut, entetes, morceaux, signee }
export const reponseDe = (url) => reponses.get(url) ?? null;
const urlDe = (r) => `${r.origin}${r.path}`;
diagnostics.subscribe("undici:request:headers", ({ request, response }) => {
  const entetes = {};
  const h = response.headers ?? [];
  for (let i = 0; i + 1 < h.length; i += 2) entetes[String(h[i]).toLowerCase()] = String(h[i + 1]);
  const envoyes = Array.isArray(request.headers) ? request.headers.join("\n") : String(request.headers ?? "");
  reponses.set(urlDe(request), { statut: response.statusCode, entetes, morceaux: [], signee: /signature-input/i.test(envoyes) });
});
diagnostics.subscribe("undici:request:bodyChunkReceived", ({ request, chunk }) => {
  const r = reponses.get(urlDe(request));
  if (r && r.statut >= 400 && r.morceaux.length < 8) r.morceaux.push(Buffer.from(chunk));
});
/** Début du corps d'un refus, décompressé si possible (souvent partiel) ; "" si non lu. */
export function corpsRefus(r) {
  if (!r?.morceaux?.length) return "";
  const b = Buffer.concat(r.morceaux);
  const e = r.entetes["content-encoding"] ?? "";
  try {
    if (/br/.test(e)) return brotliDecompressSync(b, { finishFlush: constants.BROTLI_OPERATION_FLUSH }).toString("utf8");
    if (/gzip/.test(e)) return gunzipSync(b, { finishFlush: constants.Z_SYNC_FLUSH }).toString("utf8");
    if (/deflate/.test(e)) return inflateSync(b, { finishFlush: constants.Z_SYNC_FLUSH }).toString("utf8");
    return b.toString("utf8");
  } catch {
    return "";
  }
}

// ---------- nature d'un blocage (pure) ----------
/**
 * @returns {{ famille: "cloudflare-defi"|"cloudflare-regle"|"autre-pare-feu"|"application"|"erreur-serveur"|"aucun", detail: string }}
 * cloudflare-defi : défi lancé par Cloudflare (l'accord Cloudflare peut suffire) ; cloudflare-regle : page de
 * blocage Cloudflare (règle du site : accord de l'enseigne) ; application : le serveur du site refuse lui-même.
 */
export function natureBlocage(statut, entetes = {}, corps = "") {
  const h = (n) => String(entetes[n] ?? "");
  const cf = /cloudflare/i.test(h("server")) || h("cf-ray") !== "";
  const defi = h("cf-mitigated") === "challenge" || /cf-chl-|challenge-platform\/h\/|<title>Just a moment/i.test(corps);
  if (defi && (statut >= 400 || h("cf-mitigated") !== "")) return { famille: "cloudflare-defi", detail: `défi Cloudflare (cf-mitigated : ${h("cf-mitigated") || "absent, page de défi"})` };
  if (statut < 400) return { famille: "aucun", detail: "" };
  if (cf) {
    const code = /error code:?\s*(1\d{3})/i.exec(corps)?.[1] ?? /cf-error-code[^>]*>\s*(1\d{3})/i.exec(corps)?.[1];
    if (code) return { famille: "cloudflare-regle", detail: `page de blocage Cloudflare, code ${code}` };
    if (/you have been blocked|Attention Required!|cf-error-details/i.test(corps)) return { famille: "cloudflare-regle", detail: "page de blocage Cloudflare (pare-feu du site, sans code)" };
  }
  const pareFeu =
    (h("x-datadome") || /datadome/i.test(corps) ? "DataDome" : "") ||
    (h("x-iinfo") || /incapsula/i.test(corps) ? "Imperva" : "") ||
    (h("x-sucuri-id") ? "Sucuri" : "") ||
    (h("x-amzn-waf-action") ? "AWS WAF" : "") ||
    (/akamai/i.test(h("server")) || /errors\.edgesuite\.net|Reference&#32;&#35;/i.test(corps) ? "Akamai" : "") ||
    (/cloudfront/i.test(h("x-cache") + h("server")) ? "CloudFront" : "") ||
    (/The requested URL was rejected/i.test(corps) ? "F5" : "") ||
    (/imunify360/i.test(corps + h("server")) ? "Imunify360" : "") ||
    (/wordfence/i.test(corps) ? "Wordfence" : "");
  if (pareFeu) return { famille: "autre-pare-feu", detail: `pare-feu ${pareFeu}` };
  if (statut >= 500) return { famille: "erreur-serveur", detail: `erreur ${statut} (serveur : ${h("server") || "non déclaré"})` };
  return { famille: "application", detail: `refus ${statut} ${cf ? "derrière Cloudflare, ni défi ni page de blocage lue" : `du serveur (${h("server") || "non déclaré"})`}` };
}

// ---------- collecte ----------
const dernier = new Map(); // domaine → dernier créneau
const intervalles = new Map(); // domaine → ms
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Session de lecture d'un site. `dossier` : journal et pages lues ; `rejeu` : relit les pages gardées, aucun envoi.
 * `envoyer` et `delaiMs` : essais sans réseau seulement.
 */
export function ouvrirSite({ nom, budget, dossier, rejeu = false, envoyer, delaiMs = DELAI_MIN_MS, cle = process.env.WEB_BOT_AUTH_PRIVATE_KEY ?? "" }) {
  const pages = join(dossier, "pages", nom.replace(/[^\w.-]+/g, "_"));
  mkdirSync(pages, { recursive: true });
  const etat = { requetes: 0, budget, arret: null, derniere: null }; // derniere : dernière réponse { url, statut }
  let client;
  const observateur = {
    async avant(url) {
      if (rejeu) throw new ArretSite("rejeu : aucun envoi");
      if (!client.signe()) throw new SignatureImpossible("signature Web Bot Auth impossible");
      if (HOTES_INTERDITS.test(new URL(url).hostname)) throw new ArretSite(`hôte interdit : ${new URL(url).hostname}`);
      if (etat.arret) throw new ArretSite(`site arrêté : ${etat.arret}`);
      if (etat.requetes >= etat.budget) throw new BudgetEpuise(`budget de ${etat.budget} requêtes épuisé`);
      etat.requetes++;
      const k = cleSite(url);
      const t = Math.max(Date.now(), (dernier.get(k) ?? -Infinity) + (intervalles.get(k) ?? delaiMs));
      dernier.set(k, t);
      if (t > Date.now()) await dormir(t - Date.now());
    },
    apres(url, r) {
      const vue = reponseDe(url);
      etat.derniere = { url, statut: r.statut ?? null };
      const defi = vue?.entetes["cf-mitigated"];
      if ([401, 403, 429].includes(r.statut) || defi) etat.arret ??= `${r.statut} sur ${url}`;
      appendFileSync(join(dossier, "journal.jsonl"), JSON.stringify({ t: new Date().toISOString(), site: nom, n: etat.requetes, url, ...r, ...(vue ? { signee: vue.signee } : {}) }) + "\n");
    },
  };
  client = creerClient({ cleSignature: cle, delaiMinMs: delaiMs, observateur, ...(envoyer ? { envoyer } : {}) });

  /** À appeler avant tout : prépare la signature sans rien envoyer. */
  async function verifierSignature() {
    if (rejeu) return;
    await client.entetes("https://fidwastafid.com/");
    if (!client.signe()) throw new SignatureImpossible("signature Web Bot Auth impossible");
  }
  const fichier = (cleLecture) => join(pages, createHash("sha256").update(cleLecture).digest("hex").slice(0, 24) + ".json");
  async function memoriser(cleLecture, produire) {
    const f = fichier(cleLecture);
    if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
    if (rejeu) return { url: cleLecture, erreur: "non lue", type: "rejeu" };
    const r = await produire();
    if (r.type !== "budget") writeFileSync(f, JSON.stringify(r));
    return r;
  }
  /** robots.txt : { statut, contenu } ou { statut, erreur, nature }. */
  const robots = (origine) =>
    memoriser(`robots ${new URL(origine).origin}`, async () => {
      const o = new URL(origine).origin;
      const r = await client.regles(o);
      const fin = etat.derniere ?? { url: `${o}/robots.txt`, statut: null }; // après redirections
      const vue = reponseDe(fin.url);
      if (r.contenu !== undefined) {
        const d = analyserCrawlDelay(r.contenu);
        if (d) intervalles.set(cleSite(o), Math.max(delaiMs, d * 1000));
        return { url: `${o}/robots.txt`, statut: fin.statut, contenu: r.contenu, crawlDelay: d };
      }
      const statut = Number(/^HTTP (\d+)$/.exec(r.injoignable)?.[1]) || null;
      return { url: fin.url, statut, erreur: r.injoignable, entetes: vue?.entetes ?? {}, nature: statut ? natureBlocage(statut, vue?.entetes, corpsRefus(vue)) : { famille: "injoignable", detail: r.injoignable } };
    });
  /** Lecture d'une page : { url, finale, statut, entetes, corps } ou { erreur, type }. Ne lève jamais, sauf signature. */
  const lire = (url, { accept = "text/html,application/xhtml+xml", method = "GET", body } = {}) =>
    memoriser(`${method} ${accept} ${url} ${body ?? ""}`, async () => {
      await robots(url);
      try {
        const res = await client.requeter(url, { method, headers: { Accept: accept, "Accept-Language": "fr-FR,fr;q=0.9", ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body } : {}), signal: AbortSignal.timeout(TIMEOUT_MS) });
        const corps = await res.text();
        const entetes = Object.fromEntries(res.headers);
        const nature = natureBlocage(res.status, entetes, corps.slice(0, 200_000));
        if (nature.famille === "cloudflare-defi") etat.arret ??= `défi sur ${url}`;
        return { url, finale: res.url || url, statut: res.status, entetes, corps, nature };
      } catch (err) {
        if (err instanceof SignatureImpossible) throw err;
        const type = err instanceof BudgetEpuise ? "budget" : err instanceof ArretSite ? "arret" : err instanceof RefusRobots ? "robots" : "reseau";
        return { url, erreur: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message), type };
      }
    });
  return { nom, etat, robots, lire, verifierSignature, reste: () => etat.budget - etat.requetes, etendre: (n) => (etat.budget = n) };
}

/** Exécute `tache` sur chaque élément, dans l'ordre de départ, `largeur` sites à la fois (jamais deux fois le même domaine). */
export async function enParallele(elements, largeur, tache) {
  const sorties = new Array(elements.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(largeur, elements.length) }, async () => {
    while (i < elements.length) {
      const n = i++;
      sorties[n] = await tache(elements[n], n);
    }
  }));
  return sorties;
}
