// ============================================================
// FIDWASTAFID — Accueil des enseignes pendant un événement (lot SOLDES-2, amendement 75)
//
// Dans la fenêtre d'une édition, l'accueil de chaque source (table ACCUEILS) est lu une fois par jour, APRÈS son catalogue.
// La collecte relève les textes visibles courts que `classerLibelle` reconnaît, leur lien et les offres de la page liée ;
// le serveur suit les dates, juge et prévient (evenementsBase.mjs).
//  - Un échec ne coûte jamais la source : lecture « echec », jamais une erreur.
//  - Accueil déjà lu par la collecte (Diamantine, Yves Rocher, Playstore, Univers Para Discount) : jamais relu.
//  - Au plus une requête de plus, pour la page liée au libellé le plus précis, quand elle n'a pas déjà été lue.
//  - Client signé du robot, arrêt au PREMIER 401, 403, 429, 503 ou défi : aucun réessai, le site est laissé pour le run.
//    Un robots.txt sans réponse n'est pas redemandé pour un accueil : jamais deux minutes d'attente ici.
//  - La cause d'un refus (amendement 76) est au journal, dans le motif et dans un fichier d'incidents à part : l'accueil ne
//    rend jamais une source « dégradée » et ne compte pas dans le message de fin de collecte.
//  - Temps total des accueils plafonné par job (ACCUEILS_MAX_S, pipeline-quotidien.yml) : épuisé, les suivants attendent demain.
//    Pendant un rattrapage (amendement 77), aucune lecture d'accueil après l'heure ACCUEILS_FIN, donnée par rattraper.mjs.
//  - Aucune lecture hors des workflows de collecte (CONTROLE_CLE_EXIGE=oui) : ni depuis un poste, ni pendant les essais.
// EVENEMENTS_MARQUAGE=off coupe tout ; hors fenêtre, rien n'est lu : la trace et le dépôt sont ceux d'avant ce lot.
// ============================================================

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as cheerio from "cheerio";
import { jourMaroc } from "@fidwastafid/schemas";
import { ACCUEILS, cleLibelle, editionsPossibles, LIMITES_EVENEMENTS, natureLibelle } from "@fidwastafid/ingestion/lib/evenements.mjs";
import { lienCanonique } from "@fidwastafid/ingestion/lib/produits.mjs";
import { arretCollecte, creerClient, DELAIS_PAR_SITE } from "../robots.mjs";
import { marquageActif } from "./evenementsCollecte.mjs";
import { cheminTrace } from "./traceScraper.mjs";

/** Accueil ou page de promotions lus par le collecteur lui-même : la lecture se termine dans l'étape de collecte. */
export const LUS_A_LA_COLLECTE = new Set(["universparadiscount", "diamantine", "yves-rocher", "playstore", "puma", "skechers"]);

const RANG = { edition: 0, saison: 1, generique: 2 };
const TEXTE_MAX = 80;
const TEXTE_MIN_PAGE = 200;
const LIENS_MIN_PAGE = 5;
const DELAI_MS = 15_000;
const FICHE_PRODUIT = /\/(products?|produits?|p)\/[^/]+\/?$/i;

const siteDe = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");
const adresse = (href, base) => {
  try {
    const u = new URL(href, base);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    u.protocol = "https:";
    u.hash = "";
    return u.href.length <= 2000 ? u.href : null;
  } catch {
    return null;
  }
};
/** Même page, avec ou sans « www. », paramètres ni barre finale. */
const memePage = (a, b) => siteDe(a) === siteDe(b) && new URL(a).pathname.replace(/\/+$/, "") === new URL(b).pathname.replace(/\/+$/, "");
const liensDe = ($, base) => [...new Set($("a[href]").toArray().map((a) => adresse($(a).attr("href"), base)).filter((u) => u && siteDe(u) === siteDe(base)))];

/** Vrai si l'accueil de la source est à lire ce jour. */
export function accueilPrevu(source, { jour = jourMaroc(), actif = marquageActif() } = {}) {
  return actif && Boolean(ACCUEILS[source]?.url) && editionsPossibles(jour).length > 0;
}

/**
 * Libellés d'événement écrits en texte dans un accueil : [{ libelle, url, nature }], le plus précis d'abord.
 * Null si la page est vide (rendue par script, maintenance) : elle ne dit pas que les soldes sont absentes.
 * Attributs (alt, title, adresses), images, textes longs et éléments cachés ne sont jamais lus.
 */
export function libellesAccueil(html, base, editions) {
  const $ = cheerio.load(html);
  $("head, script, style, noscript, template, svg, iframe, [hidden]").remove();
  $("[style]").filter((_, e) => /display\s*:\s*none/i.test($(e).attr("style"))).remove();
  const texteDe = (e) => $(e).text().replace(/\s+/g, " ").trim();
  if (texteDe("body").length < TEXTE_MIN_PAGE || liensDe($, base).length < LIENS_MIN_PAGE) return null;
  const natures = new Map();
  for (const e of $("body *").toArray()) {
    // Menu ou suite de liens : des textes distincts mis bout à bout, « Essentiels d'Hiver … Soldes » n'est écrit nulle part.
    if ($(e).find("a[href]").length > 1 || $(e).find("li").length > 1) continue;
    const texte = texteDe(e);
    const nature = texte && texte.length <= TEXTE_MAX ? natureLibelle(texte, editions) : null;
    if (nature) natures.set(e, { texte, nature });
  }
  const trouves = new Map();
  for (const [e, { texte, nature }] of natures) {
    // Un élément n'est gardé que si aucun de ses descendants ne dit au moins aussi bien.
    if ($(e).find("*").toArray().some((d) => natures.has(d) && RANG[natures.get(d).nature] <= RANG[nature])) continue;
    const href = $(e).closest("a[href]").attr("href") ?? $(e).find("a[href]").first().attr("href");
    const lien = href ? adresse(href, base) : null;
    // Titre d'un produit ou étiquette posée dessus : ce n'est pas une annonce de l'enseigne.
    if (lien && FICHE_PRODUIT.test(new URL(lien).pathname)) continue;
    const url = lien && siteDe(lien) === siteDe(base) && !memePage(lien, base) ? lien : null;
    const cle = cleLibelle(texte);
    const connu = trouves.get(cle);
    if (!connu) trouves.set(cle, { libelle: texte, url, nature });
    else connu.url ??= url;
  }
  return [...trouves.values()].sort((a, b) => RANG[a.nature] - RANG[b.nature] || Number(b.url !== null) - Number(a.url !== null)).slice(0, LIMITES_EVENEMENTS.accueil);
}

/** Pages déjà lues par le collecteur, notées au passage : l'accueil et les liens de la page de promotions. */
export function creerPagesLues(source) {
  const { url: accueil, promotions } = ACCUEILS[source] ?? {};
  const chemin = promotions?.startsWith("https://") ? new URL(promotions).pathname.replace(/\/+$/, "") : null;
  const lues = { accueil: null, promotions: new Set() };
  return {
    lues,
    noter(url, corps) {
      if (typeof corps !== "string" || !accueil) return;
      if (memePage(url, accueil)) lues.accueil = corps;
      const p = new URL(url).pathname;
      if (chemin && (p === chemin || p.startsWith(`${chemin}/`))) for (const l of liensDe(cheerio.load(corps), url)) lues.promotions.add(l);
    },
  };
}

/** Incidents de la lecture des accueils : jamais lus par le message de fin de collecte. */
export const INCIDENTS_ACCUEIL = "incidents-accueil.jsonl";
const TEMPS_MANQUANT = "temps manquant après le catalogue";

/**
 * Temps des accueils, commun à toutes les étapes d'un job (fichier de RUNNER_TEMP, propre au job). `reste()` : ms encore
 * disponibles ; sans ACCUEILS_MAX_S ni ACCUEILS_FIN (heure, ms), pas de plafond. Une page n'en prend jamais plus de la moitié : un site muet n'empêche
 * pas les suivants d'être lus.
 */
export function creerTempsAccueils(env = process.env) {
  const max = env.ACCUEILS_MAX_S === undefined || env.ACCUEILS_MAX_S === "" ? Infinity : (Number(env.ACCUEILS_MAX_S) || 0) * 1000;
  const fichier = env.RUNNER_TEMP ? join(env.RUNNER_TEMP, "fidwastafid-accueils-temps.json") : null;
  const fin = env.ACCUEILS_FIN === undefined || env.ACCUEILS_FIN === "" ? Infinity : Number(env.ACCUEILS_FIN) || 0;
  let pris = 0;
  const lirePris = () => (fichier && existsSync(fichier) ? JSON.parse(readFileSync(fichier, "utf8")).ms : pris);
  const reste = () => Math.max(0, Math.min(max - lirePris(), fin - Date.now()));
  return {
    reste,
    delai: () => Math.min(DELAI_MS, max / 2, reste()),
    prendre(ms) {
      pris = lirePris() + ms;
      if (fichier) writeFileSync(fichier, JSON.stringify({ ms: pris }));
    },
  };
}

/** Client de cette lecture : aucun réessai après un refus, aucune attente au-delà de `limite` (heure de fin, ms). */
function creerLecteur({ limite, client, plafondAttentesRobotsMs, temps }) {
  let refuse = null;
  let fin = limite;
  const c = (client ?? creerClient)({
    dossier: process.env.ROBOTS_DOSSIER || process.env.RUNNER_TEMP || null,
    dossierHotes: process.env.RUNNER_TEMP || null,
    cleSignature: process.env.WEB_BOT_AUTH_PRIVATE_KEY,
    arret: arretCollecte,
    delaisParSite: DELAIS_PAR_SITE,
    budgetMs: 0,
    fichierIncidents: INCIDENTS_ACCUEIL,
    plafondAttentesRobotsMs,
    job: "accueils",
    observateur: {
      avant: () => {
        if (refuse) throw new Error(`HTTP ${refuse}`);
      },
      apres: (_url, { statut }) => {
        if (statut === 429 || statut === 503) refuse = statut;
      },
    },
    horloge: {
      maintenant: () => Date.now(),
      dormir: (ms) => {
        if (fin !== null && Date.now() + ms > fin) throw new Error(TEMPS_MANQUANT);
        return new Promise((r) => setTimeout(r, ms));
      },
    },
  });
  const demander = async (url, accept) => {
    const res = await c.requeter(url, { headers: { Accept: accept, "Accept-Language": "fr-FR,fr;q=0.9" }, delaiMs: Math.round(temps.delai()) });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`HTTP ${res.status}`);
    }
    if (res.url && siteDe(res.url) !== siteDe(url)) {
      await res.body?.cancel();
      throw new Error(`redirigé vers ${siteDe(res.url)}`);
    }
    return await res.text();
  };
  return async (url, accept) => {
    const debut = Date.now();
    const reste = temps.reste();
    if (reste < 1000) throw new Error("temps des accueils épuisé pour ce job");
    if (reste !== Infinity) fin = Math.min(limite ?? Infinity, debut + reste);
    const dejaConstates = c.constats?.length ?? 0;
    try {
      return await demander(url, accept);
    } catch (err) {
      // Cause lue dans la réponse déjà reçue (amendement 76) : « HTTP 403, pays, cf-ray … ».
      const constat = c.constats?.slice(dejaConstates).at(-1);
      throw constat ? new Error(constat.resume) : err;
    } finally {
      temps.prendre(Date.now() - debut);
    }
  };
}

/**
 * Lit l'accueil d'une source et rend le champ `evenements.accueil`. Ne lève jamais.
 * `releves` : produits lus par la collecte ; `pages` : pages d'événement déjà lues (amendement 63) ; `lues` : creerPagesLues ;
 * `debut` : départ de la collecte, pour les sources à temps compté ; `accueilSeul` : aucune page liée demandée (essai) ;
 * `plafondAttentesRobotsMs` : 0, aucune seconde tentative de robots.txt, sauf dans l'essai depuis GitHub.
 */
export async function lireAccueil(source, { releves, pages = [], lues = null, debut = Date.now(), jour = jourMaroc(), accueilSeul = false, lire = null, client = null, plafondAttentesRobotsMs = 0, temps = creerTempsAccueils(), journal = console.log }) {
  const { url: accueil, promotions, pageLiee = true, finAuPlusTardMs = null } = ACCUEILS[source];
  const editions = editionsPossibles(jour);
  let requetes = 0;
  const obtenir = (url, accept) => {
    lire ??= creerLecteur({ limite: finAuPlusTardMs === null ? null : debut + finAuPlusTardMs, client, plafondAttentesRobotsMs, temps });
    requetes++;
    journal(`🏷️  Accueil : ${url}`);
    return lire(url, accept);
  };
  const HTML = "text/html,application/xhtml+xml";

  let trouves;
  try {
    const html = lues?.accueil ?? (await obtenir(accueil, HTML));
    trouves = libellesAccueil(html, accueil, editions);
    // La taille dit si la page est vraiment vide ou remplie par script.
    if (trouves === null) throw new Error(`accueil vide (${html.length} caractères reçus, titre « ${(/<title[^>]*>([^<]*)/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 60)} »)`);
  } catch (err) {
    const motif = String(err?.name === "TimeoutError" ? "délai dépassé" : err?.message).slice(0, 200);
    journal(`::warning::${source} : accueil non lu (${motif}). La source continue.`);
    return { lecture: "echec", motif, libelles: [] };
  }

  // Seuls les produits lus par la collecte comptent : ce sont les seuls qui peuvent être en base.
  const connus = new Map();
  for (const r of releves) {
    const lien = lienCanonique(source, r.lien);
    if (lien) connus.set(lien, r);
  }
  const produitsParmi = (liens) => [...new Set([...liens].map((l) => lienCanonique(source, l.replace(/\/collections\/[^/]+\/products\//, "/products/"))).filter((l) => connus.has(l)))];
  const enPromotion = () => [...connus].filter(([, r]) => Number(r.prixNormal) > Number(r.prix)).map(([l]) => l);
  const parDefaut = () => (promotions === "catalogue" ? enPromotion() : promotions ? produitsParmi(lues?.promotions ?? []) : []);

  const parPage = new Map(pages.map((p) => [new URL(p.url).pathname, produitsParmi(p.produits)]));
  let lecture = "complete";
  let motif = null;
  let pagesDemandees = 0;
  const libelles = [];
  for (const l of trouves) {
    let page = l.url ?? (promotions?.startsWith("https://") ? promotions : accueil);
    let produits;
    if (l.url === null || (promotions?.startsWith("https://") && memePage(l.url, promotions))) produits = parDefaut();
    else if (parPage.has(new URL(l.url).pathname)) produits = parPage.get(new URL(l.url).pathname);
    else if (accueilSeul || !pageLiee || pagesDemandees > 0) {
      produits = [];
      lecture = "partielle";
      motif ??= `page liée non lue : ${l.url}`;
    } else {
      pagesDemandees++;
      try {
        const u = new URL(l.url);
        const rayon = u.pathname.match(/^(?:\/[a-z]{2})?\/collections\/[^/]+$/);
        const shopify = rayon && [...connus.keys()].some((c) => c.includes("/products/"));
        if (shopify) {
          const corps = JSON.parse(await obtenir(`${u.origin}${u.pathname}/products.json?limit=250`, "application/json"));
          produits = produitsParmi((corps.products ?? []).filter((p) => p?.handle).map((p) => `${u.origin}/products/${p.handle}`));
        } else {
          produits = produitsParmi(liensDe(cheerio.load(await obtenir(l.url, HTML)), l.url));
        }
      } catch (err) {
        produits = [];
        lecture = "partielle";
        motif = `page liée non lue : ${l.url} (${err?.name === "TimeoutError" ? "délai dépassé" : err?.message})`.slice(0, 300);
      }
      parPage.set(new URL(l.url).pathname, produits);
    }
    libelles.push({ libelle: l.libelle, url: l.url, page, produits });
  }
  if (motif) journal(`::warning::${source} : ${motif}. La source continue.`);
  journal(`🏷️  Accueil lu : ${libelles.length} libellé(s)${libelles.map((l) => ` « ${l.libelle} » (${l.produits.length} produit(s))`).join(",")}, ${requetes} requête(s).`);
  return { lecture, ...(motif ? { motif } : {}), libelles };
}

const lectureAutorisee = (env = process.env) => env.CONTROLE_CLE_EXIGE === "oui";

/**
 * Trace complétée par la lecture de l'accueil ; la trace rendue est la même, inchangée, quand il n'y a rien à lire :
 * marquage coupé, hors fenêtre, source sans accueil utile, déjà lu, ou hors d'un workflow de collecte.
 */
export async function avecAccueil(source, trace, { env = process.env, jour = jourMaroc(), actif, ...options } = {}) {
  if (trace.evenements?.accueil || !lectureAutorisee(env) || !accueilPrevu(source, { jour, ...(actif === undefined ? {} : { actif }) })) return trace;
  const evenements = trace.evenements ?? { version: 1, lecture: "complete", pages: [], etiquettes: [] };
  let accueil;
  try {
    accueil = await lireAccueil(source, { releves: trace.releves, pages: evenements.pages, jour, ...options });
  } catch (err) {
    console.log(`::warning::${source} : accueil non exploité (${err?.message}). La source continue.`);
    accueil = { lecture: "echec", motif: String(err?.message).slice(0, 200), libelles: [] };
  }
  return { ...trace, evenements: { ...evenements, accueil } };
}

/** À l'insertion : accueil lu puis gardé dans le fichier de trace, donc jamais relu si l'étape est relancée. */
export async function completerTrace(source, fichier, trace, options) {
  const complete = await avecAccueil(source, trace, options);
  if (complete !== trace) writeFileSync(cheminTrace(fichier), JSON.stringify(complete), "utf8");
  return complete;
}
