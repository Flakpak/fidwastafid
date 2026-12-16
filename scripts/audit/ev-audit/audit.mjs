// ============================================================
// EV-AUDIT — audit en lecture seule des pages et marquages d'événements.
// Toutes les requêtes passent par le client commun du robot (packages/robot) :
// FidwastafidBot, requêtes signées, robots.txt lu avant toute requête,
// Crawl-delay respecté. En plus, propres à l'audit :
//   - 40 requêtes au plus par source, robots.txt et redirections compris ;
//   - 2 s au moins entre deux requêtes vers un même hôte ;
//   - GET seulement, aucun envoi hors du domaine de l'enseigne ;
//   - 401, 403, 429, challenge ou robots.txt injoignable : source
//     « inaccessible », abandonnée aussitôt, jamais contournée.
// Aucune base, aucune insertion. Sortie : <dossier>/<source>.json,
// synthese.json et journal.jsonl.
//
// Usage : node scripts/audit/ev-audit/audit.mjs <dossier de sortie> [source…]
// ============================================================

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { creerClient, RefusRobots } from "../../../packages/robot/client.mjs";
import { SOURCES } from "./sources.mjs";
import { campagneAutre, champIndice, classer, evenementsDe, extrait, natureAdresse, parcourir } from "./regles.mjs";

const cheerio = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url))("cheerio");

export const MAX_PAR_SOURCE = 40;
const DELAI_MS = 2000;
const TIMEOUT_MS = 25_000;
const MAX_SITEMAPS = 16;
const MAX_VERIFICATIONS = 6;
const MAX_PREUVES = 10;

class Bloque extends Error {}
class Budget extends Error {}
class HorsDomaine extends Error {}

export const dansDomaine = (url, domaine) => {
  const h = new URL(url).hostname.toLowerCase();
  return h === domaine || h.endsWith(`.${domaine}`);
};

export const DELAI_LONG_MS = 60_000;
/** fetch avec connexion et réponse attendues 60 s ; en-têtes (User-Agent, signature) posés par le client. */
async function envoyerLent(url, options = {}) {
  await fetch("data:,"); // charge undici, qui publie alors son répartiteur global
  const Agent = globalThis[Symbol.for("undici.globalDispatcher.1")].constructor;
  const dispatcher = new Agent({ connect: { timeout: DELAI_LONG_MS, autoSelectFamilyAttemptTimeout: 10_000 } });
  // robots.txt : le signal court du client est remplacé par le signal long.
  return fetch(url, { ...options, dispatcher, signal: AbortSignal.timeout(DELAI_LONG_MS) });
}

export async function auditer(nom, cfg, { dossier, envoyer, delaiMinMs = DELAI_MS, cleSignature, horloge } = {}) {
  const debut = Date.now();
  const journal = [];
  const pages = [];
  const preuves = [];
  const totaux = {};
  const notes = [];
  const intitules = new Set();
  const badges = new Set();
  const campagnes = new Set();
  const ecartees = [];
  const horsDomaine = [];
  let requetes = 0;
  let inaccessible = null;

  const client = creerClient({
    ...(envoyer ? { envoyer } : cfg.delaiLong ? { envoyer: envoyerLent } : {}),
    ...(horloge ? { horloge } : {}),
    cleSignature,
    delaiMinMs,
    observateur: {
      avant(url) {
        if (!dansDomaine(url, cfg.domaine)) {
          horsDomaine.push(url);
          throw new HorsDomaine(`hors domaine, non envoyée : ${url}`);
        }
        if (requetes >= MAX_PAR_SOURCE) throw new Budget(`budget de ${MAX_PAR_SOURCE} requêtes épuisé`);
        requetes++;
      },
      apres(url, r) {
        const ligne = { t: new Date().toISOString(), source: nom, n: requetes, url, ...r };
        journal.push(ligne);
        if (dossier) appendFileSync(join(dossier, "journal.jsonl"), JSON.stringify(ligne) + "\n");
      },
    },
  });

  const preuve = (type, texte, adresse, emplacement, champ = null) => {
    if (campagneAutre(texte)) campagnes.add(extrait(texte).slice(0, 100));
    for (const evenement of evenementsDe(texte, nom)) {
      const cle = `${type}|${evenement}`;
      totaux[cle] = (totaux[cle] ?? 0) + 1;
      const e = extrait(texte);
      const memes = preuves.filter((p) => p.type === type && p.evenement === evenement);
      if (memes.length >= MAX_PREUVES || memes.some((p) => p.extrait === e)) continue;
      preuves.push({ type, evenement, adresse, emplacement, champ, extrait: e, lu_le: new Date().toISOString() });
    }
  };

  /** GET par le client commun. null = non lue (écartée, budget, erreur). Bloque = source abandonnée. */
  async function lire(url, accept = "text/html,application/xhtml+xml") {
    if (inaccessible) return null;
    if (!dansDomaine(url, cfg.domaine)) {
      notes.push(`hors domaine, non demandée : ${url}`);
      return null;
    }
    try {
      if (!(await client.autorise(url))) {
        const injoignable = client.incidents.find((i) => i.type === "injoignable" && i.detail.startsWith(new URL(url).origin));
        if (injoignable) throw new Bloque(`robots.txt injoignable : ${injoignable.detail}`);
        ecartees.push(url);
        return null;
      }
      const res = await client.requeter(url, { method: "GET", headers: { Accept: accept, "Accept-Language": "fr-FR,fr;q=0.9" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if ([401, 403, 429].includes(res.status) || res.headers.get("cf-mitigated")) {
        throw new Bloque(`HTTP ${res.status}${res.headers.get("cf-mitigated") ? " (challenge)" : ""} sur ${url}`);
      }
      const octets = Buffer.from(await res.arrayBuffer());
      const corps = (octets[0] === 0x1f && octets[1] === 0x8b ? gunzipSync(octets) : octets).toString("utf8");
      pages.push({ url, statut: res.status, taille: octets.length });
      return res.ok ? corps : null;
    } catch (err) {
      if (err instanceof Bloque) {
        inaccessible = err.message;
        return null;
      }
      if (err instanceof Budget || err instanceof HorsDomaine) notes.push(err.message);
      else if (err instanceof RefusRobots) ecartees.push(url);
      else notes.push(`échec de lecture (${err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message)}) : ${url}`);
      return null;
    }
  }

  const json = async (url) => {
    const corps = await lire(url, "application/json");
    if (corps === null) return null;
    try {
      return JSON.parse(corps);
    } catch {
      notes.push(`réponse non JSON : ${url}`);
      return null;
    }
  };

  /** Page HTML : liens (menu), badges, titres de produits ; rend les liens « page suivante ». */
  function lireHtml(corps, url, { menu }) {
    const $ = cheerio.load(corps);
    $("script:not([type='application/ld+json']), style, noscript").remove();
    if (menu) {
      $("a[href]").each((_, a) => {
        const texte = [$(a).text(), $(a).attr("title"), ...$(a).find("img[alt]").map((_, i) => $(i).attr("alt")).get()]
          .filter(Boolean)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        let cible;
        try {
          cible = new URL($(a).attr("href"), url).href;
        } catch {
          return;
        }
        if (!/^https?:/.test(cible) || !dansDomaine(cible, cfg.domaine)) return;
        if (texte && texte.length <= 80 && intitules.size < 400) intitules.add(texte);
        const nature = natureAdresse(cible);
        const type = nature === "page" ? "page_menu" : nature === "article" ? "article" : "adresse_produit";
        preuve(type, `${texte} ${new URL(cible).pathname}`, cible, "lien HTML (menu ou page)");
      });
    }
    $("[class*=flag],[class*=badge],[class*=label],[class*=sticker],[class*=ribbon],[class*=tag]")
      .not("label, body, html")
      .each((_, el) => {
        const texte = [$(el).text(), ...$(el).find("img[alt]").map((_, i) => $(i).attr("alt")).get()].join(" ").replace(/\s+/g, " ").trim();
        if (!texte || texte.length > 80) return;
        const surProduit = $(el).closest("[class*=product],[class*=miniature],[class*=prod-tile],[class*='h-[354px]']").length > 0;
        if (surProduit && badges.size < 200) badges.add(texte);
        preuve(surProduit ? "badge_html" : "texte_accueil", texte, url, "badge ou étiquette HTML", $(el).attr("class")?.slice(0, 100) ?? null);
      });
    $(".product-title, .product_name, .woocommerce-loop-product__title, .prod-tile [itemprop=name], h2.line-clamp-2, .product-name").each((_, el) => {
      preuve("titre_produit_html", $(el).text().replace(/\s+/g, " ").trim(), url, "titre de produit HTML");
    });
    $("[data-cnstrc-item-name]").each((_, el) => {
      preuve("titre_produit_html", $(el).attr("data-cnstrc-item-name"), url, "titre de produit HTML (attribut)");
    });
    preuve("texte_accueil", $("h1, h2, h3").map((_, h) => $(h).text().replace(/\s+/g, " ").trim()).get().join(" | "), url, "titres HTML de la page");
    const suivante = $("link[rel=next]").attr("href") || $("a[rel=next]").first().attr("href");
    return suivante ? new URL(suivante, url).href : null;
  }

  function lireProduitsJson(donnees, url) {
    parcourir(donnees, (chemin, valeur) => {
      if (valeur.length > 2000) return;
      const indice = champIndice(chemin);
      if (!indice && /tags|categor|collection|label|badge|flag|promo|offer|campaign|type/i.test(chemin)) {
        if (badges.size < 200 && valeur.length <= 80) badges.add(valeur);
      }
      preuve(indice ? "description_ou_adresse_produit" : "champ_produit_api", valeur, url, "API JSON (produits)", chemin);
    });
  }

  // 1. robots.txt, lu par le client : sitemaps déclarés.
  const origine = new URL(cfg.accueil).origin;
  let regles = null;
  try {
    regles = await client.regles(origine);
  } catch (err) {
    notes.push(err.message);
  }
  if (!regles || regles.injoignable) inaccessible = `robots.txt injoignable (${regles?.injoignable ?? "erreur"})`;
  const declares = [...String(regles?.contenu ?? "").matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]);

  // 2. Accueil et menu.
  const accueil = await lire(cfg.accueil);
  if (accueil !== null) lireHtml(accueil, cfg.accueil, { menu: true });

  // 3. Catégories et étiquettes exposées par l'API déjà utilisée.
  for (const url of cfg.categories ?? []) {
    const d = await json(url);
    const liste = Array.isArray(d) ? d : (d?.collections ?? []);
    for (const c of liste) {
      const titre = c.name ?? c.title;
      if (titre && intitules.size < 800) intitules.add(String(titre));
      preuve("categorie_api", `${titre ?? ""} ${c.slug ?? c.handle ?? ""}`, c.permalink ?? (c.handle ? `${origine}/collections/${c.handle}` : url), `API JSON (catégories) : ${url}`, `count=${c.count ?? c.products_count ?? "?"}`);
    }
    if (liste.length < 100) break;
  }
  for (const url of cfg.etiquettes ?? []) {
    const d = await json(url);
    for (const t of Array.isArray(d) ? d : []) preuve("champ_produit_api", `${t.name} ${t.slug}`, url, "API JSON (étiquettes)", `tags, count=${t.count ?? "?"}`);
  }

  // 4. Sitemaps déclarés : rayons et pages avant les produits ; articles non lus.
  const rang = (u) => (/blog|post|actualit|news/i.test(u) ? 3 : /product(?!_cat|_tag)|produit/i.test(u.split("/").pop()) ? 2 : 1);
  const file = declares.filter((u) => rang(u) < 3);
  const vus = new Set();
  let adressesSitemap = 0;
  while (file.length && vus.size < MAX_SITEMAPS && !inaccessible) {
    file.sort((a, b) => rang(a) - rang(b));
    const url = file.shift();
    if (vus.has(url)) continue;
    vus.add(url);
    const xml = await lire(url, "application/xml,text/xml");
    if (xml === null) continue;
    const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex/i.test(xml)) {
      for (const l of locs) if (rang(l) < 3) file.push(l);
      continue;
    }
    for (const l of locs) {
      let chemin;
      try {
        chemin = new URL(l).pathname;
      } catch {
        continue;
      }
      adressesSitemap++;
      const nature = natureAdresse(l, url);
      preuve(nature === "page" ? "page_sitemap" : nature === "article" ? "article" : "adresse_produit", chemin, l, `sitemap : ${url}`);
    }
  }
  if (file.length) notes.push(`${file.length} sitemap(s) déclaré(s) non lu(s) (limite de ${MAX_SITEMAPS})`);
  if (!declares.length && !inaccessible) notes.push("aucun sitemap déclaré dans robots.txt");

  // 5. Pages et API de produits déjà parcourues par le pipeline.
  for (const url of cfg.produits ?? []) {
    const d = await json(url);
    if (d === null) break;
    lireProduitsJson(d, url);
    const liste = Array.isArray(d) ? d : (d.products ?? null);
    if (liste && liste.length === 0) break;
  }
  // Source dont le collecteur lit l'accueil : titres et badges déjà lus à l'étape 2.
  for (const depart of cfg.pagesHtml ?? []) {
    let url = depart;
    for (let i = 0; url && i < 4; i++) {
      const corps = await lire(url);
      if (corps === null) break;
      url = lireHtml(corps, url, { menu: i === 0 });
    }
  }

  // 6. Pages d'événement trouvées : statut actuel.
  const verifications = [];
  for (const p of preuves.filter((p) => ["page_menu", "page_sitemap", "categorie_api"].includes(p.type) && /^https?:/.test(p.adresse))) {
    if (verifications.length >= MAX_VERIFICATIONS || inaccessible) break;
    if (p.adresse.includes("/wp-json/") || verifications.some((v) => v.adresse === p.adresse)) continue;
    const corps = await lire(p.adresse);
    const lue = pages.findLast((x) => x.url === p.adresse);
    const titre = corps === null ? null : extrait(cheerio.load(corps)("h1").first().text() || cheerio.load(corps)("title").text());
    verifications.push({ adresse: p.adresse, statut: lue?.statut ?? null, titre });
  }

  return {
    source: nom,
    methode: cfg.methode,
    domaine: cfg.domaine,
    classe: classer(preuves, inaccessible),
    inaccessible,
    preuves,
    totaux,
    verifications,
    requetes,
    pages,
    adresses_sitemap: adressesSitemap,
    sitemaps_lus: [...vus],
    ecartees_robots: ecartees,
    refus_client: client.incidents.filter((i) => i.type === "refus"),
    incidents: client.incidents,
    hors_domaine_bloquees: horsDomaine,
    hotes: [...new Set(journal.map((l) => new URL(l.url).host))],
    delais: client.delais(),
    signature: cleSignature === undefined ? null : client.signe(),
    notes,
    campagnes_autres: [...campagnes],
    badges_et_etiquettes: [...badges],
    intitules: [...intitules],
    duree_s: Math.round((Date.now() - debut) / 1000),
  };
}

export async function lancer(dossier, noms, options = {}) {
  mkdirSync(dossier, { recursive: true });
  const debut = Date.now();
  const resultats = [];
  // Une source à la fois par domaine ; les domaines sont distincts, donc en parallèle par lots de 4.
  const file = [...noms];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let nom = file.shift(); nom; nom = file.shift()) {
        const r = await auditer(nom, SOURCES[nom], { dossier, ...options });
        writeFileSync(join(dossier, `${nom}.json`), JSON.stringify(r, null, 1));
        console.log(`${nom} : classe ${r.classe}, ${r.requetes} requêtes, ${r.duree_s} s${r.inaccessible ? ` (${r.inaccessible})` : ""}`);
        resultats.push(r);
      }
    }),
  );
  const synthese = {
    lance_le: new Date(debut).toISOString(),
    duree_s: Math.round((Date.now() - debut) / 1000),
    requetes_total: resultats.reduce((n, r) => n + r.requetes, 0),
    requetes_par_source: Object.fromEntries(resultats.map((r) => [r.source, r.requetes])),
    classes: Object.fromEntries(resultats.map((r) => [r.source, r.classe])),
    domaines_contactes: [...new Set(resultats.flatMap((r) => r.hotes))].sort(),
    refus_client: resultats.flatMap((r) => r.refus_client),
    ecartees_robots: resultats.flatMap((r) => r.ecartees_robots),
    hors_domaine_bloquees: resultats.flatMap((r) => r.hors_domaine_bloquees),
    signature: resultats.map((r) => r.signature).every((s) => s === true),
  };
  writeFileSync(join(dossier, "synthese.json"), JSON.stringify(synthese, null, 1));
  console.log(JSON.stringify(synthese, null, 1));
  return synthese;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dossier, ...noms] = process.argv.slice(2);
  if (!dossier) throw new Error("dossier de sortie manquant");
  const cle = process.env.WEB_BOT_AUTH_PRIVATE_KEY;
  if (!cle) throw new Error("WEB_BOT_AUTH_PRIVATE_KEY absente : aucune requête non signée pour cet audit");
  await lancer(dossier, noms.length ? noms : Object.keys(SOURCES), { cleSignature: cle });
}
