// ============================================================
// FIDWASTAFID — Scraper Bringo (Carrefour Maroc)
// Usage :
//   npm install cheerio
//   node scraper-bringo.mjs <url-listing-OU-fichier.txt> <ville> [--tous]
//   Ex : node scraper-bringo.mjs "https://www.bringo.ma/fr_MA/store/…/high-tech-multimedia" Casablanca
//   Ex : node scraper-bringo.mjs bringo-rayons.txt Casablanca
//
// Mode fichier : un .txt avec une URL de catégorie par ligne
// (lignes vides et lignes commençant par # ignorées) : les rayons lus chaque jour,
// puis, après « # Roulement », ceux lus 60 par 60, jour après jour (lot SOURCES-2).
// Fichier absent, illisible ou de plus de 8 jours : bringo-categories.txt et alerte Discord.
//
// Par défaut : ne garde QUE les produits remisés (discount > 0).
// Option --tous : garde tout (utile pour tester une page).
// Sortie : deals-extraits.json (même format que extract-catalogue,
// compatible insert-deals.mjs) — avec photo_url et lien officiels.
//
// robots.txt de bringo.ma interdit ?limit, ?page= et ?sorting : chaque rayon
// est lu sur sa seule première page, sans aucun paramètre (lot SRC-1,
// CONTRAT-V1 §3, trente-deuxième amendement).
// ============================================================

import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { ecrireArchiveEtTrace } from "./_lib/traceScraper.mjs";
import { pathToFileURL } from "node:url";
import * as cheerio from "cheerio";
import { mapCategorie, rayonDepuisUrl } from "./_lib/categoriser.mjs";
import { noterAlerte } from "./_lib/resumeRun.mjs";
import { creerBudgetTemps, delais, requeter } from "./robots.mjs";

const BASE = "https://www.bringo.ma";
/** Magasin lu (rayons), et page de navigation qui liste ses rayons. */
export const MAGASIN = `${BASE}/fr_MA/store/carrefour-hypermarket-carrefour-sidi-maarouf/`;
export const NAVIGATION = `${BASE}/fr_MA/stores/carrefour-hypermarket`;
export const MAX_PAGES = 60; // rayons lus chaque jour
/** Autres rayons en promotion, lus par roulement en plus des premiers (lot SOURCES-2). */
export const MAX_ROULEMENT = 60;
/** Durée du parcours au-delà de laquelle il est signalé (lot SRC-2) ; budget de la source : 15 minutes. */
export const DUREE_MAX_MS = 10 * 60_000;
const THROTTLE_MS = 2000; // politesse : 2 s entre pages

/** Au-delà, l'inventaire hebdomadaire ne tourne plus : liste du dépôt, et alerte. */
export const MAX_AGE_JOURS = 8;
/** Liste du dépôt, en repli. */
export const LISTE_DEPOT = new URL("./bringo-categories.txt", import.meta.url);
/** Sépare les rayons lus chaque jour des rayons lus par roulement. */
export const MARQUE_ROULEMENT = "# Roulement";

export const urlRayon = (slug) => MAGASIN + slug;

const partie = (texte, i) => texte.split(new RegExp(`^${MARQUE_ROULEMENT}.*$`, "m"))[i] ?? "";
/** Rayons lus chaque jour. */
export const lireListe = (texte) => lireUrls(partie(texte, 0));
/** Autres rayons en promotion, lus par roulement. */
export const lireRoulement = (texte) => lireUrls(partie(texte, 1));

/** URL d'une liste : un rayon du magasin par ligne, sans paramètre. */
function lireUrls(texte) {
  const urls = texte.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  for (const u of urls) {
    if (!u.startsWith(MAGASIN) || !/^[a-z0-9-]+$/.test(u.slice(MAGASIN.length))) throw new Error(`rayon Bringo invalide : ${u}`);
  }
  return urls;
}

/** Âge en jours de l'inventaire daté en tête de liste, ou null. */
export function ageInventaire(texte, maintenant = Date.now()) {
  const date = texte.match(/^# Inventaire : (\d{4}-\d{2}-\d{2})/m)?.[1];
  return date ? Math.floor((maintenant - Date.parse(date)) / 86_400_000) : null;
}

/**
 * Liste à lire : celle du dernier inventaire si elle est lisible et a 8 jours au plus, sinon celle du dépôt, avec
 * le motif du repli (jamais en silence : l'appelant alerte).
 * @returns {{ texte: string, repli: string | null }}
 */
export function chargerListe(chemin, { depot = LISTE_DEPOT, maintenant = Date.now() } = {}) {
  let repli = null;
  if (!existsSync(chemin)) repli = "liste de l'inventaire introuvable";
  else {
    const texte = readFileSync(chemin, "utf8");
    try {
      const age = ageInventaire(texte, maintenant);
      if (lireListe(texte).length === 0) repli = "liste de l'inventaire vide";
      else if (age === null) repli = "liste de l'inventaire non datée";
      else if (age > MAX_AGE_JOURS) repli = `liste de l'inventaire vieille de ${age} jours`;
      else {
        lireRoulement(texte);
        return { texte, repli };
      }
    } catch (err) {
      repli = `liste de l'inventaire illisible (${err.message})`;
    }
  }
  return { texte: readFileSync(depot, "utf8"), repli };
}

/** Rayons du roulement pour ce jour (UTC) : `max` à la suite, chaque jour les suivants, en boucle. */
export function rayonsDuJour(roulement, maintenant = Date.now(), max = MAX_ROULEMENT) {
  if (roulement.length <= max) return [...roulement];
  const debut = (Math.floor(maintenant / 86_400_000) * max) % roulement.length;
  return Array.from({ length: max }, (_, i) => roulement[(debut + i) % roulement.length]);
}

/** Parcours : URL sans aucun paramètre, sans doublon, plafonné. */
export function preparerParcours(urls, max = MAX_PAGES) {
  const pages = [...new Set(urls.map((u) => { const { origin, pathname } = new URL(u); return origin + pathname; }))];
  return { pages: pages.slice(0, max), tronque: pages.length > max };
}

/** Le rayon a une page suivante, que robots.txt interdit de lire. */
export const aUneSuite = (html) => /[?&](?:amp;)?page=\d+/.test(html);

async function fetchPage(url) {
  const res = await requeter(url, { headers: { "Accept-Language": "fr-FR,fr;q=0.9" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} sur ${url}`);
  return res.text();
}

export function parseProducts(html, rayon = "") {
  const $ = cheerio.load(html);
  const produits = [];

  $(".box-product").each((_, el) => {
    const box = $(el);
    const titre = box.attr("data-cnstrc-item-name")?.trim();
    const lienRel = box.find('a[href*="/products/"]').first().attr("href");
    const photo = box.find("img.image-product").first().attr("src") || null;

    // Le JSON de tracking embarqué dans onclick (HTML-encodé)
    const onclick = box.find("a[onclick]").first().attr("onclick") || "";
    const match = onclick.match(/\{.*\}/s);
    let data = {};
    if (match) {
      try {
        data = JSON.parse(match[0].replaceAll("&quot;", '"'));
      } catch { /* JSON illisible : on garde les data-attributs */ }
    }

    const prixPromoCts = data.price ?? null;          // prix actuel en centimes
    const prixNormalCts = data.initial_price ?? null; // prix d'origine en centimes
    const discount = data.discount ?? 0;

    if (!titre || prixPromoCts == null) return;

    produits.push({
      _key: lienRel || `${titre}|${prixPromoCts}`, // identifiant unique (retiré avant sortie)
      titre,
      prix_promo: prixPromoCts / 100,
      prix_normal: prixNormalCts != null ? prixNormalCts / 100 : null,
      discount,
      discount_rate: data.discount_rate || "0%",
      categorie: mapCategorie(data.item_list_name, titre, rayon, { source: "bringo", origines: [data.item_list_name, rayon] }),
      // Stocké en base (migration 0018) : sans lui, la prochaine amélioration
      // du mapping devrait re-scraper pour retrouver ce que cette page vient
      // de donner gratuitement.
      rayon: rayon || null,
      // La vraie description est extraite depuis la fiche produit à
      // l'insertion (insert-deals.mjs → fiche-produit.mjs) — plus de
      // synthèse "marque — remise X%" ici, purement dérivée du prix et
      // sans valeur informative propre.
      description: null,
      photo_url: photo,
      lien: lienRel ? BASE + lienRel : null,
      date_fin: null, // Bringo n'affiche pas de date de fin sur les listings
    });
  });

  return produits;
}

/** Lit chaque page du parcours ; une page en échec n'arrête pas les autres. */
export async function parcourir(urls, { lirePage = fetchPage, pause = (ms) => new Promise((f) => setTimeout(f, ms)), max = MAX_PAGES, budget = creerBudgetTemps() } = {}) {
  const { pages, tronque } = preparerParcours(urls, max);
  const dejaVus = new Set();
  // Trace de passage (lot SEO-2e) : lus = produits lus ; plafond = parcours
  // tronqué, ou rayon dont la suite n'est pas lue ; interrompu = au moins une
  // page en échec.
  // partiel : budget de temps de la source épuisé (52ᵉ amendement), ce qui est lu est gardé.
  const bilan = { tous: [], lus: 0, pagesLues: 0, plafondAtteint: tronque, interrompu: false, partiel: false };
  for (const [i, url] of pages.entries()) {
    if (budget.epuise()) {
      console.log(`::warning::Budget de temps de Bringo épuisé : ${pages.length - i} rayon(s) non lu(s).`);
      bilan.partiel = true;
      break;
    }
    if (i > 0) await pause(THROTTLE_MS);
    console.log(`📄 Page ${i + 1}/${pages.length} : ${url}`);
    try {
      const html = await lirePage(url);
      const produits = parseProducts(html, rayonDepuisUrl(url));
      if (aUneSuite(html)) bilan.plafondAtteint = true;
      bilan.lus += produits.length;
      bilan.pagesLues++;
      const nouveaux = produits.filter((p) => !dejaVus.has(p._key));
      nouveaux.forEach((p) => dejaVus.add(p._key));
      bilan.tous.push(...nouveaux);
      console.log(`   ${nouveaux.length} produits nouveaux, ${nouveaux.filter(estRemise).length} en promo`);
    } catch (err) {
      console.error(`❌ ${err.message}`);
      bilan.interrompu = true;
      // Domaine abandonné (robots.txt injoignable, 50ᵉ amendement) : aucune autre page, aucune attente.
      if (err.abandon) {
        console.error("⛔ domaine abandonné pour ce run : parcours arrêté.");
        break;
      }
    }
  }
  return bilan;
}

/** Filtre deals : uniquement les produits remisés. */
export const estRemise = (p) => p.discount > 0 || Boolean(p.prix_normal && p.prix_normal > p.prix_promo);

async function main() {
  const [, , URL_LISTING, VILLE, FLAG] = process.argv;
  if (!URL_LISTING || !VILLE) {
    console.error('Usage : node scraper-bringo.mjs <url-listing> <ville> [--tous]');
    process.exit(1);
  }
  const GARDER_TOUT = FLAG === "--tous";

  let listings = [URL_LISTING];
  let resteAuRoulement = false;
  if (URL_LISTING.endsWith(".txt")) {
    const { texte, repli } = chargerListe(URL_LISTING);
    const premiers = lireListe(texte);
    const roulement = lireRoulement(texte);
    const duJour = rayonsDuJour(roulement);
    listings = [...premiers.slice(0, MAX_PAGES), ...duJour];
    resteAuRoulement = roulement.length > duJour.length || premiers.length > MAX_PAGES;
    const age = ageInventaire(texte);
    const date = age === null ? "non datée" : `inventaire d'il y a ${age} jour(s)`;
    if (repli) noterAlerte("bringo-liste", `⚠️ bringo-casablanca : ${repli}, liste du dépôt utilisée (${date})`);
    console.log(`📋 Liste (${date}) : ${premiers.length} rayons quotidiens, ${duJour.length} sur ${roulement.length} par roulement.`);
  }

  const debut = Date.now();
  const { tous, lus, pagesLues, plafondAtteint, interrompu, partiel } = await parcourir(listings, { max: MAX_PAGES + MAX_ROULEMENT });
  const secondes = Math.round((Date.now() - debut) / 1000);
  console.log(`⏱ Parcours : ${secondes} s, ${pagesLues} rayon(s) lu(s) sur ${listings.length}`);
  if (secondes * 1000 > DUREE_MAX_MS) console.log(`::warning::Parcours Bringo : ${secondes} s, au-delà de ${DUREE_MAX_MS / 60_000} min.`);
  // Rien lu et parcours interrompu : panne, pas un état de marché. Aucune archive : le workflow
  // enregistre l'échec « injoignable » (série à seuil 2).
  if (interrompu && lus === 0) {
    console.error("❌ Parcours interrompu sans aucune page lue : aucune archive produite.");
    process.exit(1);
  }
  const remises = tous.filter(estRemise);
  const retenus = GARDER_TOUT ? tous : remises;

  // Format final compatible insert-deals.mjs
  const now = new Date().toISOString();
  const deals = retenus.map(({ _key, discount, discount_rate, ...d }) => ({
    ...d,
    // prix_normal obligatoire en base : si absent et pas de remise détectable,
    // le deal sera rejeté à l'insertion (comportement voulu)
    enseigne: "Carrefour",
    ville: VILLE,
    statut: "auto_draft",
    source_type: "scraper_bringo",
    extrait_le: now,
  }));

  // Archivage daté : extractions/AAAA-MM-JJ_HH-mm_bringo-<ville>.json
  mkdirSync("extractions", { recursive: true });
  const horodatage = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
  const fichierSortie = `extractions/${horodatage}_bringo-${VILLE.toLowerCase().replace(/\s+/g, "-")}.json`;
  // Relevés (lot SEO-2e-bis) : tous les produits lus, remisés ou non.
  ecrireArchiveEtTrace(fichierSortie, deals, {
    lus,
    plafondAtteint: plafondAtteint || resteAuRoulement,
    interrompu,
    partielCrawlDelay: partiel,
    crawlDelayS: delais()["www.bringo.ma"]?.crawlDelayS ?? null,
    enseigne: "Carrefour",
    releves: tous.map((p) => ({
      titre: p.titre,
      prix: p.prix_promo,
      prixNormal: p.prix_normal,
      lien: p.lien,
      dateFin: null,
      photoUrl: p.photo_url,
      // Historique des prix (lot SEO-5a) : catégorie du deal, rayon d'origine.
      categorie: p.categorie,
      origine: p.rayon ?? null,
    })),
  });

  console.log(`\n✅ ${tous.length} produits parcourus | ${remises.length} en promo | ${deals.length} retenus`);
  console.log(`→ Archive : ${fichierSortie}`);
  console.log(`→ Prochaine étape : node insert-deals.mjs ${fichierSortie}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
