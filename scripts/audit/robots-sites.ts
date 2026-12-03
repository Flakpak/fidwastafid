// SRC-HT-0 — Étape 1 : chaque domaine répond-il, et que dit son robots.txt ?
// Lecture seule. robots.txt d'abord (client.ts), puis la page d'accueil si permise.
// Usage : tsx scripts/audit/robots-sites.ts <dossier-sortie>

import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { lire, robotsDe, Refus, budget, USER_AGENT, ETAT } from "./client.ts";
import robotsParser from "../../apps/pipeline/node_modules/robots-parser/index.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON non typé servi par des sites tiers (audit ponctuel).
type Json = any;

export const SITES = [
  "https://electroplanet.ma",
  "https://www.marjanemall.ma",
  "https://www.virginmegastore.ma",
  "https://www.cosmoselectro.ma",
  "https://www.biougnach.ma",
  "https://electrobousfiha.ma",
  "https://www.jumia.ma",
  "https://www.samsung.com",
  "https://digitronics.ma",
  "https://www.electroplus.ma",
  "https://duga.ma",
  "https://osaka.ma",
  "https://ultrapc.ma",
];

const sortie = process.argv[2] ?? join(ETAT, "robots");
mkdirSync(sortie, { recursive: true });
const bilan: Json[] = [];
for (const site of SITES) {
  const r = await robotsDe(site);
  const p = robotsParser(`${site}/robots.txt`, r.contenu);
  const accueil = site.includes("samsung.com") ? `${site}/n_africa/` : `${site}/`;
  let home: Json = {};
  try {
    const h = await lire(accueil);
    home = { statut: h.statut, finale: h.finale, taille: h.corps.length, server: h.entetes["server"], cf: h.entetes["cf-mitigated"] ?? null, poweredBy: h.entetes["x-powered-by"] ?? null };
    writeFileSync(join(sortie, `${new URL(site).hostname}-accueil.html`), h.corps);
  } catch (e: Json) {
    home = { erreur: e.message, refus: e instanceof Refus };
  }
  const nom = new URL(site).hostname;
  writeFileSync(join(sortie, `${nom}-robots.txt`), r.contenu);
  const ligne = {
    site: nom,
    robots: r.statut,
    taille: r.contenu.length,
    sitemaps: p.getSitemaps(),
    crawlDelay: p.getCrawlDelay(USER_AGENT) ?? null,
    accueilPermis: r.statut === 200 ? p.isAllowed(accueil, USER_AGENT) : null,
    racinePermise: r.statut === 200 ? p.isAllowed(`${site}/`, USER_AGENT) : null,
    accueil: home,
    requetes: budget(site),
  };
  bilan.push(ligne);
  console.log(JSON.stringify(ligne));
}
writeFileSync(join(sortie, "bilan.json"), JSON.stringify(bilan, null, 1));
