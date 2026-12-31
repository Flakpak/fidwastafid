// ============================================================
// FIDWASTAFID — Collecteur des dix sources SRC-5 (CONTRAT-V1 §3, 52ᵉ amendement)
// Usage :
//   node scraper-src5.mjs <source>        (source : clé de _lib/sourcesSrc5.mjs)
//   node scraper-src5.mjs <source> --simulation   (aucune écriture d'archive : résumé seul)
//
// Une seule commande pour les dix sources : le collecteur est choisi par la méthode de la source
// (Shopify /products.json, WooCommerce Store API, PrestaShop, Yves Rocher). Toute requête passe par le
// client signé du robot (robots.txt lu avant tout, User-Agent déclaré, intervalle = max(1 s, Crawl-delay)).
//
// Budget de temps : 15 minutes par source, ou `budgetMs` de son registre. Épuisé, le collecteur s'arrête et garde ce qu'il a lu ; la
// trace porte `partielCrawlDelay` (pipeline_runs.cause = « partiel_crawl_delay », ni échec ni alerte).
// Le délai n'est jamais réduit. Page 1 en échec (robots.txt injoignable, 403, défi, réseau) : sortie en
// erreur, la source est suspendue pour le run et l'alerte part (étape du workflow). Jamais de contournement.
//
// Sortie : extractions/AAAA-MM-JJ_HH-mm_<source>.json (+ .trace.json), format commun consommé par insert-deals.mjs.
// SEUIL-1, prix barré gonflé, alcool et porc, épuisé, plafond de 100 et déduplication : insert-deals.mjs.
// ============================================================

import { mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ecrireArchiveEtTrace } from "./_lib/traceScraper.mjs";
import { avecAccueil, creerPagesLues, LUS_A_LA_COLLECTE } from "./_lib/accueil.mjs";
import { DISPARUE, requeter, delais, creerBudgetTemps, noterDegradee } from "./robots.mjs";
import { SOURCES_SRC5 } from "./_lib/sourcesSrc5.mjs";
import { SOURCES_SRC6 } from "./_lib/sourcesSrc6.mjs";
import { SOURCES_SRC8, dernierePageAnnoncee, entreesDuJour, modeleDuLien, pagesDuJour } from "./_lib/sourcesSrc8.mjs";
import { parsePresta16, parsePuma, parseWooHtml } from "./_lib/collecteSrc5.mjs";
import { termeNonNeuf } from "./_lib/produitNeuf.mjs";
import { termePirate } from "./_lib/produitPirate.mjs";
import { confirmerStock, unParModele } from "./_lib/stockFiche.mjs";
import { creerAcces } from "./_lib/acces.mjs";
import { lireEnLigne } from "./_lib/collecteApi.mjs";
import { noterResume } from "./_lib/resumeRun.mjs";
import { chargerEnLigne } from "@fidwastafid/ingestion/lib/verificationsBase.mjs";
import { lireFicheSource } from "./_lib/lecteursProduit.mjs";
import { evaluerRemise } from "./remise.mjs";
import { MOTIF_HORS_TAXE } from "@fidwastafid/ingestion/lib/prixTtc.mjs";
import { termeExclu } from "@fidwastafid/schemas";
import { parseShopify, parseWoo, parsePrestashop, parseYvesRocher } from "./_lib/collecteSrc5.mjs";
import { creerSignaux, lecteurJson } from "./_lib/evenementsCollecte.mjs";

export const MAX_PAGES = { shopify: 20, woo: 30, prestashop: 40, presta16: 1, yvesrocher: 4, puma: 40, woohtml: 90 };

/** Sources lues par ce collecteur : SRC-5, SRC-6 hors Decathlon (scraper-decathlon.mjs), SRC-8. */
export const SOURCES_COLLECTEUR = { ...SOURCES_SRC5, ...Object.fromEntries(Object.entries(SOURCES_SRC6).filter(([, c]) => c.methode !== "decathlon")), ...SOURCES_SRC8 };
const LECTEURS_HTML = { yvesrocher: parseYvesRocher, prestashop: parsePrestashop, presta16: parsePresta16, puma: parsePuma, woohtml: parseWooHtml };
const LIMITE_SHOPIFY = 250;
const PAR_PAGE_WOO = 100;

/** En-têtes d'une lecture. Prix toutes taxes comprises exigés : pas de langue, le site en déduirait un pays sans TVA (81ᵉ amendement). */
export const entetes = (accept, cfg = {}) => ({ Accept: accept, ...(cfg.prixTtcExige ? {} : { "Accept-Language": "fr-FR,fr;q=0.9" }) });

async function obtenir(url, accept, attendus, cfg) {
  const res = await requeter(url, { headers: entetes(accept, cfg), delaiMs: 60_000, attendus });
  if (!res.ok) {
    await res.body?.cancel();
    throw Object.assign(new Error(`HTTP ${res.status} sur ${url}`), { statut: res.status });
  }
  return res;
}

/**
 * Parcourt la source. `lire(url)` rend le corps de l'URL (texte). Retourne tout ce que lit le collecteur ;
 * aucun effet de bord hors `lire`, `journaliser` et le budget : testable avec un faux réseau et une horloge simulée.
 */
export async function collecter(source, cfg, { lire, budget, enLigne = null, jour = Math.floor(Date.now() / 86_400_000), journaliser = console.log, signaux = null }) {
  const etat = { deals: [], releves: [], lus: 0, rejets: 0, requetes: 0, finCatalogue: false, interrompu: false, partiel: false, plafond: false, disparues: [], nouvelles: [], suites: [], horsTaxe: 0 };
  const max = MAX_PAGES[cfg.methode];
  /** Vrai si le budget est épuisé avant une requête qui n'est pas la première. */
  const epuise = () => {
    if (etat.requetes > 0 && budget.epuise()) {
      etat.partiel = true;
      return true;
    }
    return false;
  };
  const ajouter = ({ deals, rejets, releves, horsTaxe = 0 }, lus) => {
    etat.deals.push(...deals);
    etat.releves.push(...releves);
    etat.rejets += rejets.length;
    etat.lus += lus;
    if (horsTaxe > 0) {
      etat.horsTaxe += horsTaxe;
      etat.plafond = true; // produits lus mais inutilisables : aucune expiration par absence
      journaliser(`   ::warning::${horsTaxe} produit(s) sans prix toutes taxes comprises lisible (${MOTIF_HORS_TAXE}) : ni publiés ni mis à jour.`);
    }
  };
  const appel = async (url, accept) => {
    etat.requetes++;
    try {
      // Page de campagne disparue : attendue, elle n'est pas un refus du site (76ᵉ amendement) ; signalée à part (OFFRES-1).
      return await lire(url, accept, cfg.entreesFacultatives ? DISPARUE : undefined);
    } catch (err) {
      if (cfg.entreesFacultatives && DISPARUE.includes(err.statut)) {
        journaliser(`   ::warning::page disparue (${err.message}) — sautée, les autres pages sont lues.`);
        etat.disparues.push(url);
        return null;
      }
      if (etat.requetes === 1) throw err; // page 1 : source inexploitable
      journaliser(`   ::warning::page en échec (${err.message}) — arrêt de la pagination.`);
      etat.interrompu = true;
      return null;
    }
  };

  if (cfg.methode === "shopify") {
    for (let page = 1; page <= max; page++) {
      if (epuise()) break;
      const url = `https://${cfg.domaine}/products.json?limit=${LIMITE_SHOPIFY}&page=${page}`;
      journaliser(`📄 Page ${page} : ${url}`);
      const corps = await appel(url, "application/json");
      if (corps === null) break;
      const payload = JSON.parse(corps);
      const n = payload?.products?.length ?? 0;
      if (n === 0) {
        etat.finCatalogue = true;
        journaliser("   (page vide — fin du catalogue)");
        break;
      }
      ajouter(parseShopify(payload, source, cfg), n);
      signaux?.produitsShopify(payload.products, cfg.domaine);
      if (page === max) etat.plafond = true;
    }
  } else if (cfg.pagesParJour) {
    await lireListeParTranches(source, cfg, etat, { lire, budget, jour, ajouter, journaliser });
  } else if (cfg.methode === "woo") {
    let totalPages = 1;
    for (let page = 1; page <= max; page++) {
      if (epuise()) break;
      const url = `https://${cfg.domaine}/wp-json/wc/store/v1/products?on_sale=true&per_page=${PAR_PAGE_WOO}&page=${page}`;
      journaliser(`📄 Page ${page} : ${url}`);
      const res = await appel(url, "application/json");
      if (res === null) break;
      const produits = JSON.parse(res.corps);
      totalPages = Number(res.totalPages) || 1;
      ajouter(parseWoo(produits, source, cfg), produits.length);
      if (page >= totalPages) {
        etat.finCatalogue = true;
        break;
      }
      if (page === max) etat.plafond = true;
    }
  } else {
    // PrestaShop ou Yves Rocher : une ou plusieurs pages d'entrée, suite par `rel=next` (PrestaShop).
    const vus = new Set();
    const entrees = entreesDuJour(cfg, jour);
    const aLire = [...entrees];
    for (const entree of aLire) {
      let url = entree;
      let pages = 0;
      while (url && pages < max && !vus.has(url)) {
        if (epuise()) break;
        vus.add(url);
        pages++;
        journaliser(`📄 Page : ${url}`);
        const html = await appel(url, "text/html,application/xhtml+xml");
        if (html === null) break;
        const lu = LECTEURS_HTML[cfg.methode](html, source, cfg, url);
        ajouter(lu, lu.lus);
        if (lu.suites) etat.suites.push(...lu.suites);
        url = lu.suivante && new URL(lu.suivante).hostname === new URL(entree).hostname ? lu.suivante : null;
        if (!url) etat.finCatalogue = true;
        else if (pages === max) etat.plafond = true;
      }
      if (etat.partiel || etat.interrompu) break;
      if (entree === entrees.at(-1)) aLire.push(...(await nouvellesPages(cfg, jour, { appel, epuise, etat, journaliser })));
    }
    const suites = [...new Set(etat.suites)];
    const duJour = etat.partiel || etat.interrompu ? [] : suitesDuJour(suites, cfg.suitesParJour, jour);
    let lues = 0;
    for (const url of duJour) {
      if (epuise()) break;
      const html = await appel(url, "text/html,application/xhtml+xml");
      if (etat.interrompu) break;
      if (html === null) continue;
      const lu = LECTEURS_HTML[cfg.methode](html, source, cfg, url);
      ajouter(lu, lu.lus);
      lues++;
    }
    if (suites.length) journaliser(`📚 Pages suivantes : ${lues} lue(s) sur ${suites.length} annoncée(s).`);
    // Une suite non lue aujourd'hui peut porter une offre « absente » : aucune expiration par absence.
    if (lues < suites.length) etat.plafond = true;
  }
  if (cfg.entreesFacultatives) {
    if (etat.lus === 0 && etat.disparues.length > 0 && !etat.interrompu && !etat.partiel) throw new Error(`aucune page lisible (${etat.disparues.length} disparue(s))`);
    // Une page disparue ne dit rien de ses offres : aucune expiration par absence, le contrôle des fiches tranche.
    if (etat.disparues.length > 0) etat.plafond = true;
    unParLien(etat);
  }
  // Pages lues par tranches : ce qui manque aujourd'hui n'a pas disparu, aucune expiration par absence.
  if (cfg.entreesTournantes) etat.plafond = true;
  const modele = cfg.modele ? (lien) => modeleDuLien(cfg, lien) : undefined;
  if (cfg.stockSurFiche) await lireStockSurFiche(source, etat, { lire, budget, enLigne, modele, journaliser });
  if (cfg.modele && enLigne) laisserModelesEnLigne(etat, { enLigne, modele, journaliser });
  if (cfg.unParModele) garderUnParModele(etat, (d) => (cfg.modele ?? ((t) => t.toLowerCase()))(d.titre), journaliser);
  if (cfg.nouvellesParPassage) limiterNouvelles(etat, cfg.nouvellesParPassage, journaliser);
  return etat;
}

/** Pages suivantes du jour : toutes si elles tiennent dans la limite, sinon une tranche par jour, à tour de rôle. */
export function suitesDuJour(suites, parJour = 0, jour = 0) {
  if (parJour <= 0) return [];
  const tranches = Math.ceil(suites.length / parJour);
  return tranches <= 1 ? suites : suites.filter((_, i) => i % tranches === jour % tranches);
}

/** Offre présente sur plusieurs pages : une seule fois, la première lue. */
function unParLien(etat) {
  for (const cle of ["deals", "releves"]) etat[cle] = [...new Map(etat[cle].toReversed().map((d) => [d.lien, d])).values()].toReversed();
}

/** Le lundi, après les pages habituelles : pages de promotions du plan du site absentes de la liste connue, lues ce jour-là et signalées au résumé. */
export async function nouvellesPages(cfg, jour, { appel, epuise, etat, journaliser = console.log }) {
  const plan = cfg.planDuSite;
  // Jour 0 = jeudi 1er janvier 1970 : le lundi vaut 4.
  if (!plan || jour % 7 !== 4 || epuise()) return [];
  const xml = await appel(plan.url, "application/xml,text/xml");
  if (xml === null) return [];
  const connues = new Set(plan.connues);
  const hote = new URL(plan.url).host;
  const pages = [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]))].filter((u) => {
    const { host, pathname, search } = new URL(u);
    return host === hote && search === "" && plan.motif.test(pathname) && !connues.has(pathname.slice(1)) && !cfg.entrees.includes(u);
  });
  etat.nouvelles = pages;
  journaliser(`🗺️ Plan du site : ${pages.length} nouvelle(s) page(s) de promotions${pages.length ? ` : ${pages.join(" ")}` : ""}.`);
  return pages.slice(0, plan.maxNouvelles);
}

/**
 * Liste trop longue pour une journée (King Jouet, REPRISE-1) : la page 1, qui annonce le nombre de pages, puis la tranche du
 * jour. La liste s'arrête à `budgetListeMs`, jamais les fiches. Une page au-delà de la fin (404, ou vide) : la liste a
 * raccourci depuis la page 1, ce n'est ni un échec ni une alerte. Aucune expiration par absence.
 */
async function lireListeParTranches(source, cfg, etat, { lire, budget, jour, ajouter, journaliser }) {
  const [entree] = cfg.entrees;
  etat.plafond = true;
  /** HTML de la page, ou null si la lecture de la liste s'arrête là. */
  const lirePage = async (url) => {
    journaliser(`📄 Page : ${url}`);
    etat.requetes++;
    let html;
    try {
      html = await lire(url, "text/html,application/xhtml+xml", url === entree ? undefined : DISPARUE);
    } catch (err) {
      if (url === entree) throw err; // page 1 : source inexploitable
      if (DISPARUE.includes(err.statut)) journaliser("   (page absente — fin de la liste)");
      else {
        journaliser(`   ::warning::page en échec (${err.message}) — arrêt de la pagination.`);
        etat.interrompu = true;
      }
      return null;
    }
    const lu = LECTEURS_HTML[cfg.methode](html, source, cfg, url);
    ajouter(lu, lu.lus);
    if (lu.lus > 0) return html;
    journaliser("   (page vide — fin de la liste)");
    return null;
  };
  const premiere = await lirePage(entree);
  if (premiere === null) return;
  const total = dernierePageAnnoncee(premiere, entree);
  if (total === null) {
    // Jamais un nombre de pages supposé : la page 1 est lue, le reste est signalé (parcours interrompu).
    journaliser("   ::warning::pagination de la page 1 illisible : nombre de pages inconnu, seule la page 1 est lue.");
    etat.interrompu = true;
    return;
  }
  const { tranches, rang, pages } = pagesDuJour({ total, parJour: cfg.pagesParJour, jour });
  // Tranche de fiches décalée une fois la liste entière parcourue : sinon la même tranche de liste retrouverait toujours la même.
  etat.jourFiches = Math.floor(jour / tranches);
  journaliser(`📚 Liste de ${total} page(s) : tranche ${rang + 1} sur ${tranches}${pages.length ? `, pages ${pages[0]} à ${pages.at(-1)}` : ""}.`);
  for (const [i, n] of pages.entries()) {
    if ((budget.ecoule?.() ?? 0) >= cfg.budgetListeMs || budget.epuise()) {
      etat.partiel = true;
      etat.motifPartiel = `${cfg.budgetListeMs / 60_000} minutes prévues pour la liste épuisées, ${pages.length - i} page(s) non lue(s)`;
      journaliser(`   ⏱️ ${etat.motifPartiel} : les fiches sont lues maintenant.`);
      return;
    }
    if ((await lirePage(`${entree}page/${n}/`)) === null) return;
  }
}

/** Arrêtée (temps ou panne) avant d'avoir lu une seule fiche alors qu'elle devait en lire : rien n'a pu être publié. */
export function arreteeSansFiche({ fiches: f, partiel, interrompu }) {
  if (!f || !(partiel || interrompu)) return false;
  const lues = f.enStock + f.epuisees + f.disparues + f.prixDifferent + f.illisibles + f.sansRemise;
  return lues === 0 && f.lues + f.nonLues > 0;
}
export const motifSansFiche = ({ fiches }) => `arrêtée avant d'avoir lu une seule fiche, ${fiches.lues + fiches.nonLues} candidate(s) non lue(s)`;

/**
 * Un modèle déjà en ligne garde son coloris : les autres ne sont pas proposés (65ᵉ et 69ᵉ amendements). L'offre en ligne
 * elle-même reste dans l'archive, marquée, et c'est elle qu'`unParModele` garde.
 */
export function laisserModelesEnLigne(etat, { enLigne, modele, journaliser = console.log }) {
  const modeles = new Set([...enLigne.keys()].map(modele));
  const avant = etat.deals.length;
  etat.deals = etat.deals.filter((d) => enLigne.has(d.lien) || !modeles.has(modele(d.lien))).map((d) => (enLigne.has(d.lien) ? { ...d, deja_en_ligne: true } : d));
  journaliser(`👟 Modèles déjà en ligne sous un autre coloris : ${avant - etat.deals.length} offre(s) laissée(s).`);
}

/**
 * Site à Crawl-delay long : chaque nouvelle offre coûte une photo, donc un délai entier. Seules les meilleures nouvelles
 * offres du jour partent, le reste passe les jours suivants. Celles déjà en ligne sont suivies par les relevés de prix.
 */
export function limiterNouvelles(etat, max, journaliser = console.log) {
  const taux = (d) => 1 - d.prix_promo / d.prix_normal;
  const nouvelles = etat.deals
    .filter((d) => d.deja_en_ligne !== true && d.disponible !== false && evaluerRemise(d.prix_promo, d.prix_normal, d.categorie).retenu)
    .sort((a, b) => taux(b) - taux(a) || a.lien.localeCompare(b.lien));
  etat.candidates = nouvelles.length;
  etat.deals = nouvelles.slice(0, max);
  journaliser(`🐢 Nouvelles offres : ${etat.deals.length} transmise(s) sur ${nouvelles.length} candidate(s), le reste les jours suivants.`);
}

/** 65ᵉ amendement : une fiche par modèle, jamais une par coloris ou par taille. */
export function garderUnParModele(etat, cle, journaliser = console.log) {
  const avant = etat.deals.length;
  etat.deals = unParModele(etat.deals, cle);
  journaliser(`👟 Une offre par modèle : ${etat.deals.length} gardée(s) sur ${avant}.`);
}

/**
 * 65ᵉ amendement : la liste ne donne pas un stock fiable, la fiche tranche avant l'insertion. Seules les offres dont le
 * stock est connu restent « revues » ; la lecture n'est donc jamais complète et n'autorise aucune expiration par absence.
 */
export async function lireStockSurFiche(source, etat, { lire, budget, enLigne = null, modele, journaliser = console.log }) {
  const lireTexte = async (url, accept, attendus) => {
    const r = await lire(url, accept, attendus);
    return typeof r === "string" ? r : r.corps; // WooCommerce : { corps, totalPages }
  };
  const lus = await confirmerStock(etat.deals, { lire: lireTexte, budget, enLigne, modele, journaliser, ...(etat.jourFiches === undefined ? {} : { maintenant: etat.jourFiches * 86_400_000 }), lireFiche: (html, lien, categorie) => lireFicheSource(source, html, lien, categorie) });
  const { bilan } = lus;
  // Prix par variante : le relevé est celui de la variante retenue, avec son titre et son lien ; jamais celui de la liste.
  for (const d of lus.deals.filter((x) => x.a_variantes === true && x.disponible === true)) {
    etat.releves.push({ titre: d.titre, prix: d.prix_promo, prixNormal: d.prix_normal, lien: d.lien, dateFin: d.date_fin, photoUrl: d.photo_url, categorie: d.categorie, origine: d.rayon, disponible: true });
  }
  const deals = lus.deals.map(({ a_variantes: _, ...d }) => d);
  const enStock = new Map(deals.filter((d) => d.disponible === true).map((d) => [d.lien, d]));
  etat.deals = deals;
  etat.releves = etat.releves.filter((r) => enStock.has(r.lien)).map((r) => ({ ...r, disponible: true, dateFin: enStock.get(r.lien).date_fin ?? r.dateFin ?? null }));
  etat.requetes += bilan.lues;
  etat.partiel ||= bilan.partiel;
  etat.interrompu ||= bilan.interrompu;
  etat.plafond = true;
  etat.fiches = bilan;
  journaliser(
    `🔎 Stock lu sur la fiche : ${bilan.dejaEnLigne} déjà en ligne (non relues), ${bilan.lues} fiche(s) lue(s), ${bilan.enStock} en stock, ${bilan.epuisees} épuisée(s), ${bilan.disparues} disparue(s), ${bilan.sansRemise} sans remise, ` +
      `${bilan.prixDifferent} prix différent(s) de la liste, ${bilan.illisibles} illisible(s), ${bilan.nonLues} candidate(s) non lue(s) ce jour.`
  );
}

/**
 * Offres déjà en ligne de la source (Map lien → prix), ou null si elles sont inconnues : le collecteur relit alors les
 * meilleures remises sans distinction, et le résumé du run le dit.
 */
export async function chargerDejaEnLigne(source, { acces = null } = {}) {
  try {
    const a = acces ?? creerAcces();
    if (a.mode === "api") {
      const enLigne = await lireEnLigne(a.api(), source);
      if (enLigne) return enLigne;
      throw new Error("le site en service ne connaît pas encore cette lecture");
    }
    if (!process.env.DATABASE_URL) {
      console.log("ℹ️ Aucune base configurée : offres déjà en ligne inconnues.");
      return null;
    }
    const client = await a.ouvrirBase();
    try {
      return new Map(await chargerEnLigne(client, source));
    } finally {
      await client.end();
    }
  } catch (err) {
    noterResume({ [`en-ligne-${source}`]: `⚠️ ${source} : offres déjà en ligne non lues (${err.message}), fiches relues sans distinction`.slice(0, 300) });
    return null;
  }
}

export const ligneHorsTaxe = (source, n) => `⚠️ ${source} : ${n} produit(s) sans prix toutes taxes comprises lisible (${MOTIF_HORS_TAXE}), ni publiés ni mis à jour.`;

/** Lecteur qui note au passage l'accueil et la page de promotions ; `attendus` (404 d'une fiche disparue) passe tel quel. */
export const noterPages = (lire, pages) => async (url, accept, attendus) => {
  const corps = await lire(url, accept, attendus);
  pages.noter(url, corps);
  return corps;
};

/** Lecteur réseau : texte du corps ; Woo : { corps, totalPages }. */
function lecteurReseau(cfg) {
  return async (url, accept, attendus) => {
    const res = await obtenir(url, accept, attendus, cfg);
    const corps = await res.text();
    return cfg.methode === "woo" ? { corps, totalPages: res.headers.get("x-wp-totalpages") } : corps;
  };
}

/**
 * Résumé d'une simulation (aucune écriture : ni archive, ni base) : ce que l'insertion ferait des deals lus,
 * hors contrôle du prix barré gonflé (il lit la base). Mêmes règles que insert-deals.mjs : exclusion alcool et
 * porc, épuisé, règle de remise unique (SEUIL-1), plafond de 100 par enseigne et par run.
 */
export function resumeSimulation(source, deals, etat, crawlDelayS, debut) {
  const rejets = {};
  const noter = (m) => (rejets[m] = (rejets[m] ?? 0) + 1);
  let retenus = 0;
  const gardees = [];
  const categories = {};
  for (const d of deals) {
    categories[d.categorie] = (categories[d.categorie] ?? 0) + 1;
    if (termeExclu(d.titre, d.rayon, d.categorie)) noter("contenu_exclu");
    else if (termePirate({ textes: [d.titre, d.rayon], categorie: d.categorie })) noter("produit_pirate");
    else if (d.etat_affiche || termeNonNeuf({ textes: [d.titre, d.rayon], categorie: d.categorie })) noter("non_neuf");
    else if (d.disponible === false) noter("epuise");
    else {
      const r = evaluerRemise(d.prix_promo, d.prix_normal, d.categorie);
      if (r.retenu) {
        retenus++;
        gardees.push({ titre: d.titre, prix: d.prix_promo, barre: d.prix_normal, enStock: d.disponible === true, lien: d.lien });
      } else noter(r.motif);
    }
  }
  return {
    source,
    crawlDelayS,
    requetes: etat.requetes,
    lus: etat.lus,
    extraits: deals.length,
    ...(etat.candidates === undefined ? {} : { candidates: etat.candidates }),
    ...(etat.fiches ? { fiches: etat.fiches } : {}),
    retenusAvantPlafond: retenus,
    retenusApresPlafond: Math.min(retenus, 100),
    enStock: gardees.filter((g) => g.enStock).length,
    exemples: gardees.slice(0, 3),
    rejets,
    autre: categories.Autre ?? 0,
    partAutre: deals.length ? Math.round(((categories.Autre ?? 0) / deals.length) * 1000) / 10 : 0,
    categories,
    partielCrawlDelay: etat.partiel,
    interrompu: etat.interrompu,
    secondes: Math.round((Date.now() - debut) / 1000),
  };
}

async function main() {
  const [source, ...options] = process.argv.slice(2);
  const cfg = SOURCES_COLLECTEUR[source];
  if (!cfg) {
    console.error(`❌ Source inconnue « ${source} ». Sources : ${Object.keys(SOURCES_COLLECTEUR).join(", ")}`);
    process.exit(1);
  }
  const simulation = options.includes("--simulation");
  const debut = Date.now();
  const budget = creerBudgetTemps(cfg.budgetMs ? { budgetMs: cfg.budgetMs } : {});
  const lireReseau = lecteurReseau(cfg);
  // Accueil et page de promotions notés au passage (amendement 75) : jamais lus deux fois.
  const pages = creerPagesLues(source);
  const lire = noterPages(lireReseau, pages);
  // Événements (amendement 63) : null hors fenêtre ou EVENEMENTS_MARQUAGE=off, la collecte est alors inchangée.
  const signaux = creerSignaux(source);
  let etat;
  try {
    const enLigne = (cfg.stockSurFiche || cfg.modele) && !simulation ? await chargerDejaEnLigne(source) : null;
    etat = await collecter(source, cfg, { lire, budget, enLigne, signaux });
  } catch (err) {
    console.error(`❌ ${source} : ${err.message}`);
    process.exit(1);
  }
  if (etat.disparues.length || etat.nouvelles.length) {
    noterResume({ [`pages-${source}`]: `⚠️ ${source} : ${etat.disparues.length} page(s) de promotions disparue(s), ${etat.nouvelles.length} nouvelle(s) ${[...etat.disparues, ...etat.nouvelles].map((u) => new URL(u).pathname).join(" ")}`.slice(0, 300) });
  }
  if (etat.horsTaxe > 0) noterResume({ [`hors-taxe-${source}`]: ligneHorsTaxe(source, etat.horsTaxe) });
  await signaux?.lirePages({ domaine: cfg.domaine, lireJson: lecteurJson(requeter), epuise: () => budget.epuise() });
  const d = delais()[cfg.domaine.toLowerCase()] ?? Object.values(delais())[0] ?? null;
  const crawlDelayS = d?.crawlDelayS ?? null;
  console.log(
    `⏱️ Crawl-delay ${source} : ${crawlDelayS === null ? "non déclaré" : `${crawlDelayS} s`}, intervalle appliqué ${(d?.intervalleMs ?? 1000) / 1000} s, ` +
      `${etat.requetes} requête(s) de collecte en ${Math.round((Date.now() - debut) / 1000)} s${etat.partiel ? ` — PARTIEL (${budget.epuise() || !etat.motifPartiel ? `budget de ${budget.budgetMs / 60_000} minutes épuisé` : etat.motifPartiel})` : ""}`
  );
  if (arreteeSansFiche(etat)) noterDegradee(source, motifSansFiche(etat));

  const now = new Date().toISOString();
  const deals = etat.deals.map((x) => ({
    ...x,
    enseigne: source,
    ville: "National",
    statut: "auto_draft",
    source_type: `scraper_${source.replace(/-/g, "_")}`,
    extrait_le: now,
  }));
  const trace = {
    lus: etat.lus,
    // Une lecture arrêtée par le budget compte comme plafond : aucune expiration « par absence » sur une lecture partielle.
    plafondAtteint: etat.plafond || etat.partiel,
    interrompu: etat.interrompu,
    enseigne: source,
    releves: etat.releves,
    partielCrawlDelay: etat.partiel,
    crawlDelayS,
    ...(signaux ? { evenements: signaux.champ({ interrompu: etat.interrompu || etat.partiel }) } : {}),
  };
  console.log(`\n✅ ${deals.length} deal(s) ${cfg.nom} retenu(s) sur ${etat.lus} produit(s) lu(s) | ${etat.rejets} écarté(s)`);
  if (simulation) {
    console.log(`RESUME_SIMULATION=${JSON.stringify(resumeSimulation(source, deals, etat, crawlDelayS, debut))}`);
    return;
  }
  mkdirSync("extractions", { recursive: true });
  const horodatage = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
  const fichierSortie = `extractions/${horodatage}_${source}.json`;
  // Les autres sources lisent l'accueil à l'insertion (insert-deals.mjs).
  const traceFinale = LUS_A_LA_COLLECTE.has(source) ? await avecAccueil(source, trace, { lues: pages.lues, debut }) : trace;
  ecrireArchiveEtTrace(fichierSortie, deals, traceFinale);
  console.log(`→ Archive : ${fichierSortie}`);
  console.log(`→ Prochaine étape : node insert-deals.mjs ${fichierSortie}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
