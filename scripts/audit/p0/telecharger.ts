// ============================================================
// FIDWASTAFID — Banc d'essai P-0 : téléchargement des catalogues en cours.
// Lecture seule, non branché au pipeline.
//
// Robot déclaré, robots.txt lu avant toute requête sur chaque hôte (chemin
// interdit jamais lu ; 401/403/429/5xx sur robots.txt = rien n'est lu), 2 s au
// moins entre deux requêtes, plafond P0_MAX requêtes par exécution (le total de
// l'audit, 60 sur carrefour.ma, est tenu en additionnant les journaux).
//
// Usage : tsx scripts/audit/p0/telecharger.ts <dossier> [id,id,…]
// Sortie : <dossier>/catalogues.json, <dossier>/<id>.pdf, <dossier>/journal.jsonl
// ============================================================

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import robotsParser from "../../../apps/pipeline/node_modules/robots-parser/index.js";

export const USER_AGENT = "FidwastafidBot/1.0 (+https://fidwastafid.com)";
const DELAI_MS = 2000;
const MAX = Number(process.env.P0_MAX) || 12;
const API = "https://backend.carrefour.ma/api/catalogues";

const dossier = process.argv[2];
const filtre = (process.argv[3] ?? "").split(",").filter(Boolean);
const voulus = filtre.length ? filtre : null;
mkdirSync(dossier, { recursive: true });
const JOURNAL = join(dossier, "journal.jsonl");

let n = 0;
let dernier = 0;
const robots = new Map<string, { statut: number; contenu: string }>();

async function envoyer(url: string, accept: string) {
  if (n >= MAX) throw new Error(`plafond de ${MAX} requêtes atteint`);
  const attente = dernier + DELAI_MS - Date.now();
  if (attente > 0) await new Promise((r) => setTimeout(r, attente));
  n++;
  dernier = Date.now();
  const res = await fetch(url, { redirect: "manual", headers: { "User-Agent": USER_AGENT, Accept: accept }, signal: AbortSignal.timeout(120_000) });
  appendFileSync(JOURNAL, JSON.stringify({ n, envoi: new Date(dernier).toISOString(), url, statut: res.status }) + "\n");
  return res;
}

/** Refus éventuel de robots.txt pour cette URL (lu une fois par hôte, avant tout). */
async function refus(url: string) {
  const { origin } = new URL(url);
  if (!robots.has(origin)) {
    const res = await envoyer(`${origin}/robots.txt`, "text/plain");
    robots.set(origin, { statut: res.status, contenu: res.status === 200 ? await res.text() : (await res.body?.cancel(), "") });
  }
  const r = robots.get(origin)!;
  if ([401, 403, 429].includes(r.statut) || r.statut >= 500) return `robots.txt HTTP ${r.statut}`;
  if (r.statut !== 200) return null; // pas de robots.txt : rien n'est interdit
  return robotsParser(`${origin}/robots.txt`, r.contenu).isAllowed(url, USER_AGENT) ? null : "interdit par robots.txt";
}

async function lire(url: string, accept: string) {
  const raison = await refus(url);
  if (raison) throw new Error(`${raison} : ${url}`);
  const res = await envoyer(url, accept);
  if (res.status !== 200) throw new Error(`HTTP ${res.status} sur ${url}`);
  return res;
}

const jour = new Date().toISOString().slice(0, 10);
const liste: any[] = await (await lire(API, "application/json")).json();
const valides = liste.filter((c) => c.startDate.slice(0, 10) <= jour && c.endDate.slice(0, 10) >= jour && (!voulus || voulus.includes(c.id)));
const sortie = [];
for (const c of valides) {
  const res = await lire(c.pdfUrl, "application/pdf");
  const octets = Buffer.from(await res.arrayBuffer());
  writeFileSync(join(dossier, `${c.id}.pdf`), octets);
  sortie.push({ id: c.id, titre: c.title.trim(), format: c.enseigne?.slug ?? null, debut: c.startDate.slice(0, 10), fin: c.endDate.slice(0, 10), pdf: c.pdfUrl, octets: octets.length });
  console.log(`${c.id} « ${c.title.trim()} » ${c.enseigne?.slug ?? "-"} ${c.startDate.slice(0, 10)} → ${c.endDate.slice(0, 10)} : ${octets.length} octets`);
}
writeFileSync(join(dossier, "catalogues.json"), JSON.stringify(sortie, null, 2));
console.log(`${n} requête(s) sur carrefour.ma`);
