// ============================================================
// FIDWASTAFID — Audit P-GEN-0 : adaptateurs d'acquisition des catalogues.
// Lecture seule, non branché au pipeline.
//
// SEULE partie propre à une enseigne : où trouver ses catalogues et, quand la
// source la donne, la date de fin. L'extraction (methode.py) ne connaît aucune
// enseigne.
//
// Robot déclaré, robots.txt lu avant toute requête sur chaque hôte (chemin
// interdit jamais lu ; 401/403/429/5xx sur robots.txt = rien n'est lu),
// 2 s au moins entre deux requêtes, plafond de requêtes par exécution.
//
// Usage : node scripts/audit/pgen/acquisition.mjs <dossier> [enseigne,…]
// Sortie : <dossier>/catalogues.json, <dossier>/<enseigne>-<id>.pdf, <dossier>/journal.jsonl
// ============================================================

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import robotsParser from "../../../apps/pipeline/node_modules/robots-parser/index.js";

const USER_AGENT = "FidwastafidBot/1.0 (+https://fidwastafid.com)";
const DELAI_MS = 2000;
const MAX = Number(process.env.PGEN_MAX) || 40;

const dossier = process.argv[2];
const voulues = (process.argv[3] ?? "").split(",").filter(Boolean);
mkdirSync(dossier, { recursive: true });
const JOURNAL = join(dossier, "journal.jsonl");

let n = 0;
let dernier = 0;
const robots = new Map();

async function envoyer(url, accept) {
  if (n >= MAX) throw new Error(`plafond de ${MAX} requêtes atteint`);
  const attente = dernier + DELAI_MS - Date.now();
  if (attente > 0) await new Promise((r) => setTimeout(r, attente));
  n++;
  dernier = Date.now();
  const res = await fetch(url, { redirect: "manual", headers: { "User-Agent": USER_AGENT, Accept: accept }, signal: AbortSignal.timeout(180_000) });
  appendFileSync(JOURNAL, JSON.stringify({ n, envoi: new Date(dernier).toISOString(), url, statut: res.status }) + "\n");
  return res;
}

async function refus(url) {
  const { origin } = new URL(url);
  if (!robots.has(origin)) {
    const res = await envoyer(`${origin}/robots.txt`, "text/plain");
    robots.set(origin, { statut: res.status, contenu: res.status === 200 ? await res.text() : (await res.body?.cancel(), "") });
  }
  const r = robots.get(origin);
  if ([401, 403, 429].includes(r.statut) || r.statut >= 500) return `robots.txt HTTP ${r.statut}`;
  if (r.statut !== 200) return null;
  return robotsParser(`${origin}/robots.txt`, r.contenu).isAllowed(url, USER_AGENT) ? null : "interdit par robots.txt";
}

/** GET avec robots.txt contrôlé à chaque saut de redirection. */
async function lire(url, accept) {
  let courante = url;
  for (let i = 0; i < 5; i++) {
    const raison = await refus(courante);
    if (raison) throw new Error(`${raison} : ${courante}`);
    const res = await envoyer(courante, accept);
    const vers = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get("location") : null;
    if (!vers) {
      if (!res.ok) throw new Error(`HTTP ${res.status} : ${courante}`);
      return res;
    }
    await res.body?.cancel();
    courante = new URL(vers, courante).href;
  }
  throw new Error(`trop de redirections : ${url}`);
}

// ---------- adaptateurs : emplacement des catalogues et date de fin éventuelle ----------
const ADAPTATEURS = {
  /** API publique du site : liste des catalogues, PDF et dates de validité. */
  async carrefour() {
    const res = await lire("https://backend.carrefour.ma/api/catalogues", "application/json");
    const liste = await res.json();
    return liste.filter((c) => c.pdfUrl).map((c) => ({
      id: c.id.slice(-6), url: c.pdfUrl, titre: c.title?.trim() ?? null,
      debut: c.startDate?.slice(0, 10) ?? null, fin: c.endDate?.slice(0, 10) ?? null, source_fin: c.endDate ? "page" : null,
    }));
  },
  /** Page « Dépliant » du site : liens directs vers les PDF de son serveur ; pas de date publiée. */
  async bricoma() {
    const res = await lire("https://www.bricoma.ma/multimedia/index/depliant", "text/html");
    const html = await res.text();
    const pdfs = [...new Set([...html.matchAll(/https?:\/\/www\.bricoma\.ma\/pub\/media\/multimedia_depliant\/[^"'\s<>]+?\.pdf/gi)].map((m) => m[0]))];
    return pdfs.map((url) => ({ id: url.split("/").pop().replace(/\.pdf$/i, "").replace(/[^a-z0-9]+/gi, "-").slice(0, 40), url, titre: null, debut: null, fin: null, source_fin: null }));
  },
};

const catalogues = [];
for (const [enseigne, adaptateur] of Object.entries(ADAPTATEURS)) {
  if (voulues.length && !voulues.includes(enseigne)) continue;
  let liste;
  try {
    liste = await adaptateur();
  } catch (err) {
    catalogues.push({ enseigne, erreur: err.message });
    console.error(`${enseigne} : ${err.message}`);
    continue;
  }
  for (const c of liste) {
    const fichier = `${enseigne}-${c.id}.pdf`;
    try {
      const res = await lire(c.url, "application/pdf");
      const octets = Buffer.from(await res.arrayBuffer());
      writeFileSync(join(dossier, fichier), octets);
      catalogues.push({ enseigne, ...c, fichier, octets: octets.length });
    } catch (err) {
      catalogues.push({ enseigne, ...c, erreur: err.message });
    }
  }
  console.log(`${enseigne} : ${liste.length} catalogue(s)`);
}
writeFileSync(join(dossier, "catalogues.json"), JSON.stringify(catalogues, null, 1));
console.log(`${n} requête(s) au total`);
