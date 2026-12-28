// SRC-9 — recueil des pages (audit, NON BRANCHÉ AU PIPELINE, aucune écriture en base). Règles : README.md, figées avant l'envoi.
// Usage (runner GitHub) : AUDIT_ETAT=<dossier> tsx scripts/audit/src-9/recueil.mjs <etape>   (etapes/<etape>.json)
//   puis : tsx scripts/audit/src-9/recueil.mjs chiffrer <dossier> <sortie> : seule la sortie chiffrée quitte le runner.
import { createRequire } from "node:module";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { cleSite, enParallele } from "../src-ht-2/commun.mjs";
import { plateforme } from "../src-ht-2/analyse.mjs";
import { ouvrirChiffre } from "./chiffre.mjs";
import { ouvrirSite, SignatureImpossible } from "./client.mjs";
const cheerio = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url))("cheerio");
const JSON_ACCEPT = { accept: "application/json" };
const net = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const enJson = (p) => {
  try {
    return p?.statut === 200 ? JSON.parse(p.corps) : null;
  } catch {
    return null;
  }
};

/** Liens internes : [{ url, texte }], sans ancre, sans doublon. */
export function liens(html, base) {
  const $ = cheerio.load(html);
  const vus = new Map();
  $("a[href]").each((_, a) => {
    try {
      const u = new URL($(a).attr("href"), base);
      u.hash = "";
      if (/^https?:$/.test(u.protocol) && cleSite(u.href) === cleSite(base) && !vus.has(u.href)) vus.set(u.href, net($(a).text()).slice(0, 80));
    } catch {
      /* lien illisible */
    }
  });
  return [...vus].map(([url, texte]) => ({ url, texte }));
}
const cleLien = (l) => {
  try {
    return `${decodeURIComponent(new URL(l.url).pathname)} ${l.texte}`;
  } catch {
    return `${l.url} ${l.texte}`;
  }
};
// Une page par genre, dans cet ordre : retours, garantie, conditions, mentions, magasins, contact, présentation.
const GENRES = [/retour|rembours|refund|[ée]change/i, /garantie|warranty/i, /cgv|cgu|conditions?[- ]g|terms/i, /mentions?[- ]l|legal|juridique/i, /magasins?\b|showroom|store-?locat|points?-de-vente|nos-boutiques/i, /contact/i, /propos|about|qui-sommes|notre-histoire/i];
export function pagesPreuves(html, base, max) {
  const l = liens(html, base).filter((x) => !/\.pdf$|suivi|compte|login|panier|cart|\/products?\/|\/produits?\//i.test(x.url));
  return [...new Set(GENRES.map((re) => l.find((x) => re.test(cleLien(x)))?.url).filter(Boolean))].slice(0, max);
}
/** Page suivante d'une liste : lien « next », sinon lien du même chemin portant le numéro suivant. */
export function suivante(html, url, interdit = null) {
  const $ = cheerio.load(html);
  const direct = $("link[rel='next'], a[rel~='next'], a.next, .next a, .pagination-next a, a[aria-label*='uivant'], a[aria-label*='Next']").first().attr("href");
  const lu = (u) => Number(/\/page\/(\d+)/.exec(u.pathname)?.[1] ?? u.searchParams.get("page") ?? u.searchParams.get("p") ?? 1);
  const racine = (u) => u.pathname.replace(/\/page\/\d+\/?$/, "").replace(/\/$/, "");
  const ici = new URL(url);
  const bon = (h) => {
    try {
      const u = new URL(h, url);
      u.hash = "";
      return !(interdit && new RegExp(interdit, "i").test(u.href)) && cleSite(u.href) === cleSite(url) && racine(u) === racine(ici) && lu(u) === lu(ici) + 1 ? u.href : null;
    } catch {
      return null;
    }
  };
  if (direct && bon(direct)) return bon(direct);
  for (const a of $("a[href]").toArray()) if (bon($(a).attr("href"))) return bon($(a).attr("href"));
  return null;
}

async function lireShopify(site, o, cfg, r) {
  for (let page = cfg.debutCatalogue ?? 1; page <= (cfg.maxCatalogue ?? 20) && site.reste() > 0; page++) {
    const j = enJson(await site.lire(`${o}/products.json?limit=250&page=${page}`, JSON_ACCEPT));
    if (!j?.products) return;
    r.lus += j.products.length;
    if (j.products.length < 250) return void (r.complet = true);
  }
}
/** Produits simples puis variantes, chacune avec son prix, son prix barré et son stock ; l'API rend le total de chaque filtre. */
async function lireWoo(site, o, cfg, r) {
  const api = `${o}/wp-json/wc/store/v1/products`;
  const t = await site.lire(`${api}?per_page=1`, JSON_ACCEPT);
  if (!Array.isArray(enJson(t))) return;
  r.catalogue = Number(t.entetes["x-wp-total"]) || null;
  r.complet = true;
  for (const type of ["simple", "variation"]) {
    let fini = false;
    for (let page = 1; page <= (cfg.maxCatalogue ?? 20) && site.reste() > 0 && !fini; page++) {
      const p = await site.lire(`${api}?on_sale=true&type=${type}&per_page=100&page=${page}`, JSON_ACCEPT);
      const j = enJson(p);
      if (!Array.isArray(j)) break;
      r.lus += j.length;
      r[type] = Number(p.entetes["x-wp-total"]) || 0;
      fini = page >= (Number(p.entetes["x-wp-totalpages"]) || 1);
    }
    if (!fini) r.complet = false;
  }
}
/** Listes HTML et leurs suivantes : `listes` d'abord, puis les liens de l'accueil qui répondent à `rayons`. */
async function lireListes(site, html, base, cfg, r) {
  const trouvees = cfg.rayons ? liens(html, base).filter((l) => new RegExp(cfg.rayons, "i").test(cleLien(l)) && !new RegExp(cfg.interdit ?? "^$", "i").test(l.url)).map((l) => l.url) : [];
  r.rayonsTrouves = trouvees;
  const file = [...new Set([...(cfg.listes ?? []), ...trouvees])];
  const vues = new Set();
  r.complet = true;
  for (const [i, tete] of file.entries()) {
    const max = i < (cfg.listes ?? []).length ? (cfg.maxPages ?? 12) : (cfg.maxPagesRayon ?? 3);
    let url = tete;
    for (let n = 0; url && n < max; n++) {
      if (vues.has(url)) break;
      if (site.reste() < 1) return void (r.complet = false);
      vues.add(url);
      const p = await site.lire(url);
      if (p.statut !== 200) break;
      r.lus++;
      url = suivante(p.corps, p.finale, cfg.interdit);
    }
    if (url && !vues.has(url)) r.complet = false;
  }
}

export async function recueillir(cfg, { dossier, ...essai }) {
  const site = ouvrirSite({ ...cfg, budget: (cfg.plafond ?? 60) - (cfg.dejaFaites ?? 0) - (cfg.reserve ?? 0), dossier, ...essai });
  const r = { nom: cfg.nom, plateforme: null, lus: 0, complet: null };
  const finir = (x) => ({ ...r, ...x, requetes: site.etat.requetes, arret: site.etat.arret, latenceMoyenneMs: Math.round(site.etat.latences.reduce((a, b) => a + b, 0) / (site.etat.latences.length || 1)) });
  if ((await site.robots()) === null) return finir({});
  if (cfg.pages) {
    // Passage 2 : suite d'un catalogue déjà commencé, à la page indiquée.
    if (cfg.debutCatalogue) await lireShopify(site, new URL(cfg.accueil).origin, cfg, r);
    for (const url of cfg.pages) if (site.reste() > 0) r.lus += (await site.lire(url)).statut === 200 ? 1 : 0;
    for (const url of cfg.photos ?? []) if (site.reste() > 0) await site.lire(url, { accept: "image/avif,image/webp,image/*;q=0.8", corps: false });
    return finir({});
  }
  const accueil = cfg.sansAccueil ? null : await site.lire(cfg.accueil);
  if (accueil && accueil.statut !== 200) return finir({});
  const base = accueil?.finale ?? cfg.accueil;
  r.plateforme = cfg.plateforme ?? plateforme(accueil.corps, accueil.entetes);
  // Garde-fou : un site qui ne vend pas lui-même (ni panier ni achat) est un comparateur, donc un concurrent. Arrêt.
  if (cfg.doitVendre && !/ajouter au panier|add[-_ ]to[-_ ]cart|\bpanier\b|\/cart|\/checkout|commander/i.test(accueil.corps)) {
    site.etat.arret = "aucun panier sur l'accueil : comparateur possible";
    return finir({});
  }
  if (accueil) for (const url of [...new Set([...(cfg.preuves ?? []), ...pagesPreuves(accueil.corps, base, 7)])].slice(0, cfg.maxPreuves ?? 7)) if (site.reste() > 0) await site.lire(url);
  const o = new URL(base).origin;
  if (r.plateforme === "shopify") await lireShopify(site, o, cfg, r);
  else if (r.plateforme === "woo") await lireWoo(site, o, cfg, r);
  if (accueil && (cfg.listesToujours || r.lus === 0)) await lireListes(site, accueil.corps, base, cfg, r);
  return finir({});
}

const fichiers = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? fichiers(join(d, f)) : [join(d, f)]));
/** Dépôt public : rien d'un site n'est publié en clair. */
export function chiffrerDossier(entree, sortie, clePublique = readFileSync(new URL("./cle-publique.pem", import.meta.url), "utf8")) {
  const c = ouvrirChiffre(clePublique);
  mkdirSync(sortie, { recursive: true });
  writeFileSync(join(sortie, "cle-du-run.txt"), c.enveloppe);
  const l = fichiers(entree);
  l.forEach((f, i) => writeFileSync(join(sortie, `${String(i).padStart(4, "0")}.enc`), c.chiffrer(Buffer.from(JSON.stringify({ nom: relative(entree, f).replace(/\\/g, "/"), texte: readFileSync(f, "utf8") })))));
  return l.length;
}

async function main() {
  const [, , etape, entree, sortie] = process.argv;
  if (etape === "chiffrer") return console.log(`${chiffrerDossier(entree, sortie)} fichier(s) chiffré(s)`);
  const dossier = process.env.AUDIT_ETAT;
  if (!dossier || !/^[a-z0-9-]+$/.test(etape ?? "")) throw new Error("usage : AUDIT_ETAT=<dossier> recueil.mjs <etape>");
  mkdirSync(dossier, { recursive: true });
  const { sites } = JSON.parse(readFileSync(new URL(`./etapes/${etape}.json`, import.meta.url), "utf8"));
  // Départ dans l'ordre du fichier ; des domaines différents, donc lus en même temps.
  const out = await enParallele(sites, sites.length, async (cfg) => {
    try {
      return await recueillir(cfg, { dossier });
    } catch (err) {
      if (err instanceof SignatureImpossible) throw err;
      console.error(`::warning::${cfg.nom} : recueil interrompu — ${err.stack}`);
      return { nom: cfg.nom, arret: err.message };
    }
  });
  writeFileSync(join(dossier, "bilan.json"), JSON.stringify(out, null, 1));
  console.log("| Site | Plateforme | Lus | Complet | Requêtes | Latence | Arrêt |\n|---|---|---:|---|---:|---:|---|");
  for (const s of out) console.log(`| ${s.nom} | ${s.plateforme ?? "—"} | ${s.lus ?? 0} | ${s.complet ?? "—"} | ${s.requetes ?? "?"} | ${s.latenceMoyenneMs ?? "—"} | ${s.arret ?? ""} |`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`::error::${err instanceof SignatureImpossible ? "signature impossible : arrêt complet" : err.stack}`);
    process.exit(1);
  });
}
