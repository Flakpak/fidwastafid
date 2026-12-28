// ============================================================
// FIDWASTAFID — SRC-7, lecture polie d'un site (audit, NON BRANCHÉ AU PIPELINE)
//
// Reprend scripts/audit/src-ht-2/commun.mjs pour le client strictement signé (BOT-2, 64ᵉ amendement). Tout envoi
// passe par packages/robot. Règles de l'essai, ajoutées par l'observateur du client :
//   - 40 requêtes au plus par site (robots.txt, redirections et échecs compris), moins si le site a déjà été lu ;
//   - 2 s au moins entre deux requêtes d'un même domaine, ou son Crawl-delay s'il est plus long ; 15 min au plus par site ;
//   - premier 401, 403, 429 ou défi : plus aucune requête vers ce site ;
//   - hôtes interdits (bons plans, comparateurs) jamais joints, même par redirection ;
//   - contrôle de la clé du robot non réussi : rien n'est envoyé.
// ============================================================
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { creerClient, analyserCrawlDelay, RefusRobots, HoteSuspendu, SignatureImpossible } from "../../../packages/robot/client.mjs";
import { arretCollecte } from "../../../apps/pipeline/robots.mjs";
import { ArretSite, BudgetEpuise, cleSite, corpsRefus, natureBlocage, reponseDe } from "../src-ht-2/commun.mjs";

export { SignatureImpossible };
export const DELAI_MIN_MS = 2000;
export const BUDGET = 40;
export const DUREE_MAX_MS = 15 * 60 * 1000;
const TIMEOUT_MS = 25_000;
const HOTES_INTERDITS = /(^|\.)(jumia\.(ma|com)|bch7al\.ma|dealabs\.com|hmizate\.ma|primini\.ma|toko\.ma|coindesprix\.ma|prixmaroc\.ma|api\.marjanemall\.ma)$/;

const dernier = new Map(); // domaine → dernier créneau réservé
const intervalles = new Map(); // domaine → ms
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
export const intervalleDe = (url) => intervalles.get(cleSite(url)) ?? DELAI_MIN_MS;

export function ouvrirSite({ nom, budget = BUDGET, dossier, rejeu = false, envoyer, delaiMs = DELAI_MIN_MS, cle = process.env.WEB_BOT_AUTH_PRIVATE_KEY ?? "" }) {
  const pages = join(dossier, "pages", nom.replace(/[^\w.-]+/g, "_"));
  mkdirSync(pages, { recursive: true });
  const debut = Date.now();
  const etat = { requetes: 0, budget, arret: null, derniere: null, latences: [] };
  let envoi = 0;
  const observateur = {
    async avant(url) {
      if (rejeu) throw new ArretSite("rejeu : aucun envoi");
      if (HOTES_INTERDITS.test(new URL(url).hostname)) throw new ArretSite(`hôte interdit : ${new URL(url).hostname}`);
      if (etat.arret) throw new ArretSite(`site arrêté : ${etat.arret}`);
      if (etat.requetes >= etat.budget) throw new BudgetEpuise(`budget de ${etat.budget} requêtes épuisé`);
      if (Date.now() - debut > DUREE_MAX_MS) throw new BudgetEpuise("15 minutes atteintes");
      etat.requetes++;
      const k = cleSite(url);
      const t = Math.max(Date.now(), (dernier.get(k) ?? -Infinity) + Math.max(intervalles.get(k) ?? 0, delaiMs));
      dernier.set(k, t);
      if (t > Date.now()) await dormir(t - Date.now());
      envoi = Date.now();
    },
    apres(url, r) {
      const vue = reponseDe(url);
      etat.derniere = { url, statut: r.statut ?? null };
      etat.latences.push(Date.now() - envoi);
      if ([401, 403, 429].includes(r.statut) || /challenge/i.test(vue?.entetes["cf-mitigated"] ?? "")) etat.arret ??= `${r.statut} sur ${url}`;
      appendFileSync(join(dossier, "journal.jsonl"), JSON.stringify({ t: new Date().toISOString(), site: nom, n: etat.requetes, url, ...r }) + "\n");
    },
  };
  // Un client par site : robots.txt lu au plus une fois par origine, suspension propre au site.
  const client = creerClient({ cleSignature: cle, delaiMinMs: delaiMs, observateur, arret: arretCollecte, budgetMs: 60_000, plafondAttentesMs: 60_000, ...(envoyer ? { envoyer } : {}) });

  const memoriser = async (cleLecture, produire) => {
    const f = join(pages, createHash("sha256").update(cleLecture).digest("hex").slice(0, 24) + ".json");
    if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
    if (rejeu) return { url: cleLecture, erreur: "non lue", type: "rejeu" };
    const r = await produire();
    if (r.type !== "budget") writeFileSync(f, JSON.stringify(r));
    return r;
  };
  const natureDerniere = () => {
    const vue = etat.derniere && reponseDe(etat.derniere.url);
    return vue ? natureBlocage(vue.statut, vue.entetes, corpsRefus(vue)) : null;
  };
  /** robots.txt : { statut, contenu, crawlDelay } ou { erreur, nature }. */
  const robots = (origine) =>
    memoriser(`robots ${new URL(origine).origin}`, async () => {
      const o = new URL(origine).origin;
      let r;
      try {
        r = await client.regles(o);
      } catch (err) {
        if (err instanceof SignatureImpossible) throw err;
        r = { injoignable: err.message };
      }
      if (r.contenu !== undefined) {
        const d = analyserCrawlDelay(r.contenu);
        if (d) intervalles.set(cleSite(o), Math.max(delaiMs, d * 1000));
        return { url: `${o}/robots.txt`, statut: etat.derniere?.statut ?? null, contenu: r.contenu, crawlDelay: d };
      }
      const nature = /HTTP \d+/.test(r.injoignable) ? natureDerniere() : null;
      return { url: `${o}/robots.txt`, statut: Number(/HTTP (\d+)/.exec(r.injoignable)?.[1]) || null, erreur: r.injoignable, nature: nature ?? { famille: "injoignable", detail: r.injoignable } };
    });
  /** Page : { url, finale, statut, entetes, corps } ou { erreur, type, nature }. Ne lève jamais, sauf signature. */
  const lire = (url, { accept = "text/html,application/xhtml+xml", method = "GET", body, corps: garderCorps = true } = {}) =>
    memoriser(`${method} ${accept} ${url} ${body ?? ""}`, async () => {
      const rob = await robots(url);
      if (rob.contenu === undefined) return { url, erreur: rob.erreur, type: "robots-injoignable", statut: rob.statut, nature: rob.nature };
      try {
        const res = await client.requeter(url, { method, headers: { Accept: accept, "Accept-Language": "fr-FR,fr;q=0.9", ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body } : {}), delaiMs: TIMEOUT_MS });
        const entetes = Object.fromEntries(res.headers);
        if (!garderCorps) await res.body?.cancel();
        return { url, finale: etat.derniere?.url ?? url, statut: res.status, entetes, corps: garderCorps ? await res.text() : "" };
      } catch (err) {
        if (err instanceof SignatureImpossible) throw err;
        const type = err instanceof BudgetEpuise ? "budget" : err instanceof ArretSite || err instanceof HoteSuspendu ? "arret" : err instanceof RefusRobots ? "robots" : "reseau";
        return { url, statut: err.statut ?? null, erreur: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message), type, ...(type === "arret" ? { nature: natureDerniere() } : {}) };
      }
    });
  return { nom, etat, robots, lire, reste: () => etat.budget - etat.requetes };
}
