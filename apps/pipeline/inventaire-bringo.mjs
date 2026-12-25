// ============================================================
// FIDWASTAFID — Inventaire des rayons Bringo (lot SRC-2)
// Usage : node inventaire-bringo.mjs <liste-en-vigueur.txt> [sortie.txt]
//
// Parcourt la navigation du magasin (chemins sans paramètre, chacun vérifié
// par le client unique), ne lit que la première page de chaque rayon, et écrit
// la liste des rayons qui ont au moins une promotion. Rejoué chaque semaine par
// bringo-inventaire.yml ; rayons ajoutés et retirés écrits dans le log du run.
//
// Refus robots.txt, 401/403/429, ou trop de pages illisibles : erreur, la liste
// en vigueur n'est pas touchée. Une lecture partielle ne retire aucun rayon.
// ============================================================

import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import * as cheerio from "cheerio";
import { RefusRobots, requeter } from "./robots.mjs";
import { chargerListe, estRemise, lireListe, lireRoulement, MAGASIN, MARQUE_ROULEMENT, MAX_PAGES, NAVIGATION, parseProducts, urlRayon } from "./scraper-bringo.mjs";

const THROTTLE_MS = 2000;
/** Plafond de pages d'un inventaire. */
export const MAX_INVENTAIRE = 1200;
/** Part de pages illisibles (hors 404) au-delà de laquelle l'inventaire est rejeté. */
const MAX_ILLISIBLES = 0.05;

class Blocage extends Error {}

/** Rayons liés depuis une page : chemins sans paramètre, sous le préfixe donné. */
export function liensRayons(html, prefixe) {
  const $ = cheerio.load(html);
  const slugs = new Set();
  $("a[href]").each((_, a) => {
    let u;
    try {
      u = new URL($(a).attr("href"), prefixe);
    } catch {
      return;
    }
    if (u.search || u.hash || !u.href.startsWith(prefixe)) return;
    const slug = u.href.slice(prefixe.length);
    if (/^[a-z0-9-]+$/.test(slug)) slugs.add(slug);
  });
  return [...slugs];
}

async function lire(url) {
  const res = await requeter(url, { headers: { "Accept-Language": "fr-FR,fr;q=0.9" }, delaiMs: 30_000 });
  return { status: res.status, html: await res.text() };
}

const attendre = (ms) => new Promise((f) => setTimeout(f, ms));

/** Parcours en largeur de la navigation, première page de chaque rayon. */
export async function inventorier({ lirePage = lire, pause = attendre, max = MAX_INVENTAIRE } = {}) {
  const ouvrir = async (url) => {
    const r = await lirePage(url);
    // Un blocage n'est pas une page absente : on s'arrête, sans insister.
    if ([401, 403, 429].includes(r.status)) throw new Blocage(`HTTP ${r.status} sur ${url} : inventaire arrêté`);
    return r;
  };
  const accueil = await ouvrir(NAVIGATION);
  const file = liensRayons(accueil.html, `${NAVIGATION}/`);
  if (accueil.status !== 200 || file.length === 0) {
    throw new Error(`navigation Bringo illisible (HTTP ${accueil.status}, ${file.length} rayon)`);
  }
  const vus = new Set(file);
  const rayons = [];
  while (file.length > 0 && rayons.length < max) {
    const slug = file.shift();
    await pause(THROTTLE_MS);
    let page;
    try {
      page = await ouvrir(urlRayon(slug));
    } catch (err) {
      if (err instanceof RefusRobots || err instanceof Blocage || err.abandon) throw err;
      rayons.push({ slug, status: err.name, produits: 0, promos: [], illisible: true });
      continue;
    }
    const ok = page.status === 200;
    const produits = ok ? parseProducts(page.html, slug) : [];
    rayons.push({
      slug,
      status: page.status,
      produits: produits.length,
      promos: produits.filter(estRemise).map((p) => p._key),
      illisible: !ok && page.status !== 404,
    });
    if (rayons.length % 50 === 0) console.log(`   ${rayons.length} rayons lus, ${file.length} en attente`);
    if (!ok) continue;
    for (const s of liensRayons(page.html, MAGASIN)) {
      if (vus.has(s)) continue;
      vus.add(s);
      file.push(s);
    }
  }
  const illisibles = rayons.filter((r) => r.illisible);
  if (illisibles.length > rayons.length * MAX_ILLISIBLES) {
    throw new Error(`${illisibles.length} page(s) illisible(s) sur ${rayons.length} : inventaire rejeté`);
  }
  return { rayons, nonLus: file.length };
}

/**
 * Rayons retenus, MAX_PAGES au plus : à chaque tour, celui qui apporte le plus
 * de promotions pas encore couvertes. Un rayon de la liste en vigueur illisible
 * ou non lu y reste.
 */
export function choisirRayons({ rayons, nonLus }, precedents = [], max = MAX_PAGES) {
  const lus = new Map(rayons.map((r) => [r.slug, r]));
  const gardes = precedents.filter((s) => (lus.has(s) ? lus.get(s).illisible : nonLus > 0)).slice(0, max);
  const candidats = rayons.filter((r) => r.promos.length > 0 && !gardes.includes(r.slug));
  const couverts = new Set();
  const choisis = [...gardes];
  while (choisis.length < max && candidats.length > 0) {
    const gain = (r) => r.promos.filter((k) => !couverts.has(k)).length;
    candidats.sort((a, b) => gain(b) - gain(a) || b.promos.length - a.promos.length || (a.slug < b.slug ? -1 : 1));
    const r = candidats.shift();
    r.promos.forEach((k) => couverts.add(k));
    choisis.push(r.slug);
  }
  return { choisis: choisis.sort(), ecartes: candidats.length };
}

/** Rayons lus par roulement : tous les autres en promotion, et ceux du roulement en vigueur illisibles ou non lus. */
export function choisirRoulement({ rayons, nonLus }, choisis, precedents = []) {
  const lus = new Map(rayons.map((r) => [r.slug, r]));
  const gardes = precedents.filter((s) => (lus.has(s) ? lus.get(s).illisible : nonLus > 0));
  const enPromo = rayons.filter((r) => r.promos.length > 0).map((r) => r.slug);
  return [...new Set([...enPromo, ...gardes])].filter((s) => !choisis.includes(s)).sort();
}

export function formaterListe(slugs, date, roulement = []) {
  return [
    "# FIDWASTAFID — Rayons Bringo à lire, première page seule (une URL par ligne),",
    "# SANS AUCUN PARAMÈTRE : robots.txt de bringo.ma interdit ?limit, ?page=, ?sorting.",
    "# Généré par inventaire-bringo.mjs : rayons ayant au moins une promotion sur leur",
    "# première page. Rejoué chaque semaine (bringo-inventaire.yml).",
    `# Inventaire : ${date}`,
    "",
    ...slugs.map(urlRayon),
    "",
    ...(roulement.length > 0 ? [`${MARQUE_ROULEMENT} : autres rayons en promotion, lus 60 par jour, à la suite.`, ...roulement.map(urlRayon), ""] : []),
  ].join("\n");
}

export function differences(avant, apres) {
  return { ajoutes: apres.filter((s) => !avant.includes(s)), retires: avant.filter((s) => !apres.includes(s)) };
}

async function main() {
  const [, , enVigueur, sortie = enVigueur] = process.argv;
  if (!enVigueur) throw new Error("usage : node inventaire-bringo.mjs <liste-en-vigueur.txt> [sortie.txt]");
  const { texte, repli } = chargerListe(enVigueur);
  if (repli) console.log(`::notice::${repli} : comparaison avec la liste du dépôt.`);
  const slugs = (urls) => urls.map((u) => u.slice(MAGASIN.length));
  const avant = slugs(lireListe(texte));
  const inventaire = await inventorier();
  const { rayons, nonLus } = inventaire;
  if (process.env.INVENTAIRE_JSON) writeFileSync(process.env.INVENTAIRE_JSON, JSON.stringify(inventaire));

  const enPromo = rayons.filter((r) => r.promos.length > 0);
  const { choisis, ecartes } = choisirRayons(inventaire, avant);
  console.log(
    `Inventaire Bringo : ${rayons.length} rayons lus, ${nonLus} non lus, ${rayons.filter((r) => r.illisible).length} illisibles, ` +
      `${enPromo.length} en promotion (${new Set(enPromo.flatMap((r) => r.promos)).size} promotions distinctes)`
  );
  for (const r of enPromo) console.log(`   ${r.slug} : ${r.promos.length} promotion(s) sur ${r.produits} produits`);
  if (nonLus > 0) console.log(`::warning::Inventaire Bringo tronqué à ${MAX_INVENTAIRE} pages : ${nonLus} rayon(s) non lu(s).`);
  const roulement = choisirRoulement(inventaire, choisis, slugs(lireRoulement(texte)));
  if (ecartes > 0) console.log(`Au-delà des ${MAX_PAGES} rayons quotidiens : ${roulement.length} rayon(s) lus par roulement.`);
  if (choisis.length === 0) throw new Error("aucun rayon en promotion : liste en vigueur conservée");

  const { ajoutes, retires } = differences(avant, choisis);
  console.log(`Rayons ajoutés (${ajoutes.length}) : ${ajoutes.join(", ") || "aucun"}`);
  console.log(`Rayons retirés (${retires.length}) : ${retires.join(", ") || "aucun"}`);
  writeFileSync(sortie, formaterListe(choisis, new Date().toISOString().slice(0, 10), roulement), "utf8");
  console.log(`→ Liste : ${sortie} (${choisis.length} rayons quotidiens, ${roulement.length} par roulement)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
