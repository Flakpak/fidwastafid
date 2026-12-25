// ============================================================
// FIDWASTAFID — SRC-7 : audit de sources, marques puis revendeurs. NON BRANCHÉ AU PIPELINE, aucune écriture en base.
// Critères : README.md, figés avant chaque partie.
// Usage (runner GitHub) : AUDIT_ETAT=<dossier> tsx scripts/audit/src-7/audit.mjs <partie-1|tri|partie-2|complement-…>
//   La partie désigne scripts/audit/src-7/<partie>.json : { mode: "audit" | "tri" | "complement", sites: [...] }.
//   REJEU=1 : relit les pages gardées, aucun envoi.
// ============================================================
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { cleSite, enParallele } from "../src-ht-2/commun.mjs";
import * as A from "../src-ht-2/analyse.mjs";
import { ficheInexistante, lireListe as lireListeHt2, motifRejet, repartir, simuler } from "../src-ht-2/nouvelles.mjs";
import { parseShopify, parseWoo, categoriser } from "../../../apps/pipeline/_lib/collecteSrc5.mjs";
import { parRemise } from "../../../packages/ingestion/lib/plafondInsertion.mjs";
import { BUDGET, DELAI_MIN_MS, intervalleDe, ouvrirSite, SignatureImpossible } from "./commun.mjs";
import * as S from "./lecture.mjs";

const FICHES = 10;
const LARGEUR = 16;
const JSON_ACCEPT = { accept: "application/json" };
const enJson = (p) => {
  if (p?.statut !== 200) return null;
  try {
    return JSON.parse(p.corps);
  } catch {
    return null;
  }
};
const compter = (l, f) => l.reduce((t, x) => ((t[f(x)] = (t[f(x)] ?? 0) + 1), t), {});
const releve = (r) => ({ titre: r.titre, prix: r.prix, barre: r.prixNormal > r.prix ? r.prixNormal : null, lien: r.lien, image: r.photoUrl ?? null, rayon: r.origine ?? "", sku: r.sku ?? null, ean: r.ean ?? null, marque: r.marque ?? null, disponible: r.disponible ?? null });

/** Lecture d'une page de liste ; les cartes « À l'origine » remplacent la lecture commune, qui prenait l'ancien prix. */
const lireListe = (html, url, cfg) => {
  const l = lireListeHt2(html, url, cfg);
  if (cfg.carte) return { ...l, produits: S.cartesChoisies(html, url, cfg.carte) };
  const origine = new Map(S.cartesOrigine(html, url).map((p) => [p.lien, p]));
  return { ...l, produits: [...l.produits.filter((p) => !origine.has(p.lien?.split("#")[0])), ...origine.values()] };
};

// ---------- lecteurs de catalogue ----------
async function lireShopify(site, cfg, base, reserve) {
  const domaine = new URL(base).hostname;
  const out = { produits: [], lus: 0, requetes: 0, complet: false };
  for (let page = 1; site.reste() > reserve && !site.etat.arret; page++) {
    const j = enJson(await site.lire(`https://${domaine}/products.json?limit=250&page=${page}`, JSON_ACCEPT));
    out.requetes++;
    if (!j?.products) break;
    out.lus += j.products.length;
    const parLien = new Map(j.products.map((p) => [`https://${domaine}/products/${p.handle}`, p]));
    for (const r of parseShopify(j, cleSite(base), { ...cfg, domaine }).releves.filter((x) => x.principal)) {
      const p = parLien.get(r.lien);
      const v = p?.variants.filter((x) => Number(x.price) === r.prix).sort((a, b) => (b.available === true) - (a.available === true))[0];
      out.produits.push({ ...releve(r), rayon: [r.origine, ...[p?.tags ?? []].flat()].filter(Boolean).join(" · "), varianteId: v?.id ?? null, varianteNom: v?.title ?? null, nbVariantes: p?.variants.length ?? 0 });
    }
    if (j.products.length < 250) {
      out.complet = true;
      break;
    }
  }
  out.total = out.complet ? out.lus : null;
  return out;
}
async function lireWoo(site, cfg, base, reserve) {
  const api = `${new URL(base).origin}/wp-json/wc/store/v1/products`;
  const out = { produits: [], lus: 0, requetes: 0, complet: false };
  const t = await site.lire(`${api}?per_page=1`, JSON_ACCEPT);
  if (!Array.isArray(enJson(t))) return out;
  out.total = Number(t.entetes["x-wp-total"]) || null;
  for (let page = 1; site.reste() > reserve && !site.etat.arret; page++) {
    const p = await site.lire(`${api}?on_sale=true&per_page=100&page=${page}`, JSON_ACCEPT);
    const j = enJson(p);
    out.requetes++;
    if (!Array.isArray(j)) break;
    out.enPromotion = Number(p.entetes["x-wp-total"]) || 0;
    out.lus += j.length;
    out.produits.push(...parseWoo(j, cleSite(base), cfg).releves.map(releve));
    if (page >= (Number(p.entetes["x-wp-totalpages"]) || 1)) {
      out.complet = true;
      break;
    }
  }
  return out;
}
const REQUETE_MAGENTO = (page) => `{products(filter:{price:{from:"1"}},pageSize:100,currentPage:${page}){total_count page_info{total_pages} items{name sku url_key url_suffix stock_status small_image{url} categories{name} price_range{minimum_price{regular_price{value currency} final_price{value}}}}}}`;
async function lireMagento(site, cfg, base, reserve) {
  const origine = new URL(base).origin;
  const out = { produits: [], lus: 0, requetes: 0, complet: false };
  for (let page = 1; site.reste() > reserve && !site.etat.arret; page++) {
    const pr = enJson(await site.lire(`${origine}/graphql`, { ...JSON_ACCEPT, method: "POST", body: JSON.stringify({ query: REQUETE_MAGENTO(page) }) }))?.data?.products;
    out.requetes++;
    if (!pr?.items) break;
    out.total = pr.total_count;
    out.lus += pr.items.length;
    for (const x of pr.items) {
      const m = x.price_range?.minimum_price ?? {};
      const prix = m.final_price?.value ?? null;
      const normal = m.regular_price?.value ?? null;
      out.produits.push({ titre: x.name, prix, barre: normal > prix ? normal : null, lien: `${origine}/${x.url_key}${x.url_suffix ?? ".html"}`, image: x.small_image?.url ?? null, rayon: (x.categories ?? []).map((c) => c.name).join(" · "), sku: x.sku ?? null, ean: null, marque: null, disponible: x.stock_status ? x.stock_status === "IN_STOCK" : null });
    }
    if (page >= (pr.page_info?.total_pages ?? 1)) {
      out.complet = true;
      break;
    }
  }
  return out;
}
/** Pages de liste HTML, suivantes comprises. */
async function lirePages(site, cfg, urls, reserve, max = Infinity) {
  const file = [...new Set(urls)];
  const vues = new Set();
  const out = { produits: [], pages: [], complet: false };
  while (file.length && vues.size < max && site.reste() > reserve && !site.etat.arret) {
    const url = file.shift();
    if (vues.has(url)) continue;
    vues.add(url);
    const p = await site.lire(url);
    if (p.statut !== 200) {
      out.pages.push({ url, statut: p.statut ?? null, erreur: p.erreur });
      continue;
    }
    const { produits, suivante } = lireListe(p.corps, p.finale, cfg);
    const annonce = /(\d[\d\s]{0,6})\s*(?:produits?|articles?|r[ée]sultats?)\b/i.exec(p.corps.replace(/<[^>]+>/g, " "))?.[1]?.replace(/\s/g, "");
    out.pages.push({ url: p.finale, statut: 200, produits: produits.length, barres: produits.filter((x) => x.barre).length, prixVisibles: S.montantsAffiches(p.corps).length, annonce: Number(annonce) || null });
    out.produits.push(...produits);
    if (suivante && !vues.has(suivante) && cleSite(suivante) === cleSite(url)) file.unshift(suivante);
  }
  out.complet = file.length === 0;
  return out;
}

// ---------- les quatre passes de docs/SPIKE-SOURCES.md (passe 2, navigateur, interdite ici) ----------
async function passes(site, cfg, accueil, robots, reserve) {
  const r = { passe2: "non faite (interdite par les règles de l'essai)" };
  const base = accueil.finale;
  // Passe 1 : points d'API visibles dans les pages et scripts du site. Une API qui demande une clé n'est pas appelée.
  const trouver = (t) => [...t.matchAll(/["'`]((?:https?:\/\/[\w.-]+)?\/[\w./-]*(?:api|graphql|products?|catalog|price)[\w./?=&%-]*)["'`\\]/gi)].map((m) => m[1]).filter((u) => !/\.(?:png|jpe?g|webp|svg|css|js|woff2?)$/i.test(u) && u.length < 160);
  const scripts = [...accueil.corps.matchAll(/<script[^>]+src="([^"]+\.js[^"]*)"/g)].map((m) => new URL(m[1].replace(/&amp;/g, "&"), base).href).filter((u) => cleSite(u) === cleSite(base));
  const choisis = [...scripts.filter((u) => /page|main|app|index|bundle/i.test(u)), ...scripts].filter((u, i, l) => l.indexOf(u) === i).slice(0, 3);
  const points = new Set(trouver(accueil.corps));
  for (const u of choisis) {
    if (site.reste() <= reserve || site.etat.arret) break;
    const p = await site.lire(u, { accept: "*/*" });
    for (const x of trouver(p.corps ?? "")) points.add(x);
  }
  r.passe1 = { scripts: choisis, points: [...points].slice(0, 60), appels: [] };
  for (const u of cfg.api ?? []) {
    if (site.reste() <= reserve || site.etat.arret) break;
    const p = await site.lire(u, JSON_ACCEPT);
    r.passe1.appels.push({ url: u, statut: p.statut ?? p.erreur, debut: (p.corps ?? "").slice(0, 400), montants: [...(p.corps ?? "").matchAll(/"[^"]*price[^"]*":\s*"?[\d.,]+/gi)].slice(0, 10).map((m) => m[0]) });
  }
  // Passe 3 : plan du site déclaré par robots.txt, sinon /sitemap.xml ; index suivi sur deux fichiers au plus.
  const plans = [...(robots.contenu ?? "").matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  const prefixe = cfg.prefixe ?? "/";
  const xml = { accept: "application/xml,text/xml" };
  const locs = (p) => [...(p.corps ?? "").matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)/g)].map((m) => m[1].trim());
  const rangPlan = (u) => (u.includes(prefixe) && prefixe !== "/" ? 0 : 2) + (/produ/i.test(u) ? 0 : 1);
  let urls = [];
  r.passe3 = { plans: [] };
  const file = (plans.length ? plans : [`${new URL(base).origin}/sitemap.xml`]).sort((a, b) => rangPlan(a) - rangPlan(b)).slice(0, 1);
  for (let n = 0; file.length && n < 3 && site.reste() > reserve && !site.etat.arret; n++) {
    const u = file.shift();
    if (/\.gz$/.test(u) || cleSite(u) !== cleSite(base)) continue;
    const p = await site.lire(u, xml);
    const l = locs(p);
    r.passe3.plans.push({ url: u, statut: p.statut ?? p.erreur, adresses: l.length });
    if (/<sitemapindex/i.test(p.corps ?? "")) file.push(...l.sort((a, b) => rangPlan(a) - rangPlan(b)).slice(0, 2));
    else urls.push(...l);
  }
  urls = [...new Set(urls)].filter((u) => u.includes(prefixe) && cleSite(u) === cleSite(base));
  const profondes = urls.filter((u) => /produ|product|\/p\//i.test(u));
  const candidates = profondes.length ? profondes : urls.filter((u) => new URL(u).pathname.split("/").filter(Boolean).length >= 3);
  r.passe3.adresses = urls.length;
  r.passe3.fiches = [];
  for (const u of repartir([...(cfg.fiches ?? []), ...repartir(candidates, 5)], 5)) {
    if (site.reste() <= reserve || site.etat.arret) break;
    const p = await site.lire(u);
    const h = p.corps ?? "";
    r.passe3.fiches.push({ url: u, statut: p.statut ?? p.erreur, ld: A.jsonLdProduits(h).map(A.lireLd).slice(0, 2), visibles: h ? S.montantsAffiches(h).slice(0, 6) : [], embarques: h ? A.jsonEmbarque(h).slice(0, 4) : [], barres: h ? A.cartesHtml(h, u).length : 0 });
  }
  // Passe 4 : catalogues PDF.
  r.passe4 = { pdf: A.liens(accueil.corps, base).pdf.slice(0, 10) };
  r.prixLus = r.passe3.fiches.some((f) => f.ld.some((l) => l.prix.length) || f.visibles.length || f.embarques.length);
  return r;
}

// ---------- pages communes ----------
async function lireLegales(site, accueil, cfg, max) {
  const out = [{ url: accueil.finale, ...S.societe(accueil.corps), clauses: [] }];
  for (const url of [...new Set([...(cfg.legales ?? []), ...S.liensLegaux(accueil.corps, accueil.finale)])].slice(0, max)) {
    if (site.reste() < 1 || site.etat.arret) break;
    const p = await site.lire(url);
    out.push({ url, statut: p.statut ?? p.erreur, ...(p.statut === 200 ? { ...S.societe(p.corps), clauses: A.clauses(p.corps) } : {}) });
  }
  return out;
}
const premier = (l, k) => l.find((x) => x[k])?.[k] ?? null;
/** Le site mondial de la marque renvoie-t-il vers la boutique ? 4 requêtes au plus, site compté à part. */
async function lienMondial(cfg, dossier, rejeu, essai) {
  if (!cfg.mondial) return null;
  const s = ouvrirSite({ nom: `${cfg.nom} mondial`, budget: 4, dossier, rejeu, ...essai });
  const p = await s.lire(cfg.mondial);
  const d = cleSite(cfg.accueil);
  const i = (p.corps ?? "").indexOf(d);
  return { url: cfg.mondial, statut: p.statut ?? p.erreur, trouve: i >= 0, extrait: i >= 0 ? p.corps.slice(Math.max(0, i - 80), i + 60) : null };
}
/** Hébergeur des photos : robots.txt et format. */
async function controlerPhoto(site, url, cfg, dossier, rejeu, essai) {
  if (!url) return null;
  let u;
  try {
    u = new URL(url, cfg.accueil).href;
  } catch {
    return { url, erreur: "adresse illisible" };
  }
  const memeSite = cleSite(u) === cleSite(cfg.accueil);
  const s = memeSite ? site : ouvrirSite({ nom: `${cfg.nom} photos`, budget: 3, dossier, rejeu, ...essai });
  const p = await s.lire(u, { accept: "image/avif,image/webp,image/*;q=0.8", corps: false });
  return { hote: new URL(u).hostname, url: u, statut: p.statut ?? null, autorise: p.type !== "robots" && p.type !== "robots-injoignable", format: p.entetes?.["content-type"] ?? null, octets: Number(p.entetes?.["content-length"]) || null, erreur: p.erreur };
}

// ---------- audit complet ----------
export async function auditer(cfg, { dossier, rejeu = false, budget = BUDGET, ...essai }) {
  const site = ouvrirSite({ nom: cfg.nom, budget: Math.min(budget, cfg.budget ?? budget), dossier, rejeu, ...essai });
  const r = { nom: cfg.nom, marque: cfg.marque ?? null, accueil: cfg.accueil };
  const finir = (x) => ({ ...r, ...x, arret: site.etat.arret, requetes: site.etat.requetes, latenceMoyenneMs: site.etat.latences.length ? Math.round(site.etat.latences.reduce((a, b) => a + b, 0) / site.etat.latences.length) : null });
  const robots = await site.robots(cfg.accueil);
  r.robots = { statut: robots.statut, crawlDelay: robots.crawlDelay ?? null, erreur: robots.erreur, contenu: robots.contenu?.slice(0, 2500) };
  const accueil = robots.contenu === undefined ? robots : await site.lire(cfg.accueil);
  r.mondial = await lienMondial(cfg, dossier, rejeu, essai);
  if (accueil.statut !== 200 || !accueil.corps) return finir({ bilan: "accès refusé ou injoignable", blocage: { etape: robots.contenu === undefined ? "robots.txt" : "accueil", statut: accueil.statut ?? null, erreur: accueil.erreur ?? null, nature: accueil.nature ?? null } });
  r.finale = accueil.finale;
  r.titre = A.titrePage(accueil.corps);
  r.plateforme = A.plateforme(accueil.corps, accueil.entetes);
  r.legales = await lireLegales(site, accueil, cfg, 4);
  r.ice = premier(r.legales, "ice");
  r.rc = premier(r.legales, "rc");

  if (cfg.listeJson) {
    const p = await site.lire(cfg.listeJson, JSON_ACCEPT);
    r.listeJson = { url: cfg.listeJson, statut: p.statut ?? p.erreur, type: p.entetes?.["content-type"] ?? null, debut: (p.corps ?? "").slice(0, 6000) };
    return finir({ bilan: enJson(p) ? "liste JSON lue" : "liste JSON refusée ou illisible" });
  }

  // Catalogue : API publique de la plateforme, sinon pages de promotions, puis trois rayons pour la part en promotion.
  const RESERVE = FICHES + 3; // fiches, fiche inexistante, photo et son robots.txt
  const base = accueil.finale;
  const lecteur = !cfg.htmlSeul && { shopify: ["Shopify products.json", lireShopify], woo: ["WooCommerce Store API", lireWoo], magento: ["Magento GraphQL", lireMagento] }[r.plateforme];
  const cat = lecteur ? await lecteur[1](site, cfg, base, RESERVE) : { produits: [], lus: 0, requetes: 0 };
  let bruts = cat.produits;
  let part = null;
  if (cat.lus > 0 || (r.plateforme === "woo" && cat.total)) {
    r.methode = lecteur[0];
    part = r.plateforme === "woo" ? (cat.total ? (cat.enPromotion ?? 0) / cat.total : null) : bruts.length ? bruts.filter((p) => p.barre).length / cat.lus : null;
    r.catalogue = { lus: cat.lus, total: cat.total ?? null, enPromotion: cat.enPromotion ?? null, complet: cat.complet };
    r.requetesCollecte = r.plateforme === "woo" ? Math.max(1, Math.ceil((cat.enPromotion ?? 0) / 100)) : cat.complet ? cat.requetes : null;
  } else {
    const l = A.liens(accueil.corps, base);
    const listes = await lirePages(site, cfg, [...(cfg.listes ?? []), ...(cfg.listesSeules ? [] : l.promos.slice(0, 4))], RESERVE + 4);
    const rayons = S.liensRayons(accueil.corps, base).filter((u) => !listes.pages.some((p) => p.url === u));
    const echantillon = await lirePages(site, cfg, cfg.listesSeules ? (cfg.rayonsTemoins ?? []) : repartir(rayons, 3), RESERVE, 3);
    const depuisAccueil = lireListe(accueil.corps, base, cfg).produits;
    bruts = [...listes.produits, ...echantillon.produits, ...depuisAccueil];
    r.methode = bruts.some((p) => p.prix > 0) ? "HTML des listes" : null;
    part = echantillon.produits.length ? echantillon.produits.filter((p) => p.barre).length / echantillon.produits.length : null;
    r.catalogue = { lus: bruts.length, total: null, complet: listes.complet, partMesureeSur: echantillon.produits.length };
    r.pages = [...listes.pages, ...echantillon.pages];
    r.requetesCollecte = listes.complet ? listes.pages.filter((p) => p.statut === 200).length : null;
  }
  const produits = new Map();
  for (const p of bruts) {
    const k = p.lien ?? p.titre;
    if (!p.titre || !(p.prix > 0) || produits.get(k)?.barre) continue;
    const rayon = [p.rayon].filter(Boolean);
    produits.set(k, { ...p, categorie: categoriser(cleSite(base), cfg, p.titre, rayon), categorieBrute: categoriser(cleSite(base), { ...cfg, categorieDefaut: "Autre" }, p.titre, rayon), famille: A.famille(p.titre, p.rayon) });
  }
  const exclu = cfg.exclure ? new RegExp(cfg.exclure, "i") : null;
  const rejet = (p) => (exclu?.test(`${p.titre} ${p.rayon}`) ? "hors du périmètre demandé" : S.MENTION_COPIE.test(p.titre) && cfg.revendeur ? "mention de copie" : motifRejet(p));
  const tous = [...produits.values()];
  const promos = tous.filter((p) => p.barre);
  const gardees = parRemise(promos.filter((p) => p.lien && rejet(p) === null).map((p) => ({ ...p, prix_promo: p.prix, prix_normal: p.barre })));
  r.produitsLus = tous.length;
  r.promotions = promos.length;
  r.gardees = gardees.length;
  r.rejets = compter(promos.filter((p) => rejet(p)), rejet);
  r.stockDansLaListe = gardees.filter((p) => p.disponible === true).length;
  r.avecPhoto = gardees.filter((p) => p.image).length;
  r.parCategorie = compter(gardees, (p) => p.categorie);
  r.parRayon = Object.fromEntries(Object.entries(compter(gardees, (p) => String(p.rayon || "non lu").split(" · ")[0])).sort((a, b) => b[1] - a[1]).slice(0, 12));
  r.faussePromo = S.indicesFaussePromo(promos, part);
  r.prixLesPlusBas = [...gardees].sort((a, b) => a.prix - b.prix).slice(0, 5).map((p) => `${p.titre} : ${p.prix} (${p.barre})`);
  r.exemplesSansPromo = tous.filter((p) => !p.barre).slice(0, 5).map((p) => ({ titre: p.titre, prix: p.prix, lien: p.lien }));

  if (!tous.some((p) => p.prix > 0) || cfg.passes) r.passes = await passes(site, cfg, accueil, robots, 1);
  r.fiches = [];
  for (const d of repartir(gardees, FICHES)) {
    if (site.reste() < 1 || site.etat.arret) break;
    r.fiches.push(S.controlerFiche(await site.lire(d.lien), d));
  }
  r.justes = r.fiches.filter((f) => f.juste).length;
  const reference = gardees[0] ?? tous.find((p) => p.lien);
  if (reference?.lien && site.reste() > 0 && !site.etat.arret) {
    const u = ficheInexistante(reference.lien);
    const p = await site.lire(u);
    r.ficheInexistante = { url: u, statut: p.statut ?? p.erreur, finale: p.finale };
  }
  if (site.reste() > 0 || !reference?.image || cleSite(new URL(reference.image, base).href) !== cleSite(base)) r.photo = await controlerPhoto(site, reference?.image ?? r.fiches.find((f) => f.photo)?.photo, cfg, dossier, rejeu, essai);
  // Prix de référence : une fiche sans promotion, si le site n'en a aucune gardée.
  if (!gardees.length && reference?.lien && site.reste() > 0 && !site.etat.arret) {
    const p = await site.lire(reference.lien);
    r.ficheReference = { url: reference.lien, statut: p.statut ?? p.erreur, prixListe: reference.prix, ld: p.corps ? A.jsonLdProduits(p.corps).map(A.lireLd).slice(0, 2) : [], visibles: p.corps ? S.montantsAffiches(p.corps).slice(0, 8) : [] };
  }
  // Durée : pages de liste, plus une fiche par offre gardée si le stock n'est pas dans la liste ; rythme du pipeline (1 s ou Crawl-delay).
  const rythme = Math.max(intervalleDe(base) > DELAI_MIN_MS ? intervalleDe(base) : 1000, finir({}).latenceMoyenneMs ?? 0);
  r.dureeCollecteS = r.requetesCollecte === null ? null : Math.round(((r.requetesCollecte + (r.stockDansLaListe < gardees.length ? Math.min(gardees.length, 100) : 0) + 1) * rythme) / 1000);
  r.bilan = gardees.length ? "promotions gardées" : promos.length ? "promotions lues, aucune gardée" : tous.length || r.passes?.prixLus ? "prix lisibles, aucune promotion" : "aucun prix lisible";
  return { ...finir({}), produits: tous };
}

// ---------- tri rapide des revendeurs : 8 requêtes au plus ----------
export async function trier(cfg, { dossier, rejeu = false, ...essai }) {
  const site = ouvrirSite({ nom: cfg.nom, budget: 8, dossier, rejeu, ...essai });
  const r = { nom: cfg.nom, groupe: cfg.groupe, accueil: cfg.accueil };
  const finir = (x) => ({ ...r, ...x, arret: site.etat.arret, requetes: site.etat.requetes });
  const robots = await site.robots(cfg.accueil);
  const accueil = robots.contenu === undefined ? robots : await site.lire(cfg.accueil);
  r.robots = { statut: robots.statut, crawlDelay: robots.crawlDelay ?? null, erreur: robots.erreur };
  if (accueil.statut !== 200 || !accueil.corps) return finir({ bilan: "accès refusé ou injoignable", blocage: { statut: accueil.statut ?? null, erreur: accueil.erreur ?? null, nature: accueil.nature ?? null } });
  const base = accueil.finale;
  r.finale = base;
  r.titre = A.titrePage(accueil.corps);
  r.plateforme = A.plateforme(accueil.corps, accueil.entetes);
  r.legales = await lireLegales(site, accueil, cfg, 2);
  r.ice = premier(r.legales, "ice");
  r.rc = premier(r.legales, "rc");
  const lecteur = { shopify: lireShopify, woo: lireWoo, magento: lireMagento }[r.plateforme];
  let lus = lecteur ? await lecteur(site, cfg, base, 1) : { produits: [], lus: 0 };
  if (!lus.lus && !lus.total) {
    const l = A.liens(accueil.corps, base);
    const p = await lirePages(site, cfg, [...(cfg.listes ?? []), ...l.promos], 0, 3);
    lus = { produits: [...p.produits, ...lireListe(accueil.corps, base, cfg).produits], lus: p.produits.length, pages: p.pages };
  }
  const uniques = [...new Map(lus.produits.filter((p) => p.prix > 0).map((p) => [p.lien ?? p.titre, { ...p, categorie: categoriser(cleSite(base), cfg, p.titre, [p.rayon].filter(Boolean)) }])).values()];
  const promos = uniques.filter((p) => p.barre);
  r.api = lecteur && (lus.lus || lus.total) ? r.plateforme : null;
  r.catalogue = { lus: lus.lus, total: lus.total ?? null, enPromotion: lus.enPromotion ?? null, complet: lus.complet ?? false };
  r.promotions = promos.length;
  r.gardeesLues = promos.filter((p) => p.lien && motifRejet(p) === null).length;
  r.promotionsAnnoncees = lus.enPromotion ?? null;
  r.partEnPromotion = lus.enPromotion && lus.total ? lus.enPromotion / lus.total : r.api && uniques.length ? promos.length / lus.lus : null;
  r.pages = lus.pages;
  r.occasions = uniques.filter((p) => A.estOccasion(p.titre, p.rayon)).length;
  r.copies = uniques.filter((p) => S.MENTION_COPIE.test(p.titre)).slice(0, 5).map((p) => p.titre);
  r.exemples = repartir(promos, 5).map((p) => ({ titre: p.titre, prix: p.prix, barre: p.barre, lien: p.lien }));
  return finir({ bilan: promos.length ? "promotions lues" : "aucune promotion lue" });
}

// ---------- second passage : fiches et pages légales manquantes seulement ----------
export async function completer(cfg, { dossier, rejeu = false, ...essai }) {
  const site = ouvrirSite({ nom: cfg.nom, budget: Math.min(BUDGET, cfg.budget), dossier, rejeu, ...essai });
  const r = { nom: cfg.nom, legales: [], fiches: [] };
  for (const url of cfg.legales ?? []) {
    if (site.reste() < 1 || site.etat.arret) break;
    const p = await site.lire(url);
    r.legales.push({ url, statut: p.statut ?? p.erreur, ...(p.statut === 200 ? { ...S.societe(p.corps), clauses: A.clauses(p.corps) } : {}) });
  }
  for (const d of cfg.fiches ?? []) {
    if (site.reste() < 1 || site.etat.arret) break;
    r.fiches.push(S.controlerFiche(await site.lire(d.lien), d));
  }
  return { ...r, justes: r.fiches.filter((f) => f.juste).length, arret: site.etat.arret, requetes: site.etat.requetes };
}

async function main() {
  const dossier = process.env.AUDIT_ETAT;
  const partie = process.argv[2];
  if (!dossier || !/^[a-z0-9-]+$/.test(partie ?? "")) throw new Error("usage : AUDIT_ETAT=<dossier> audit.mjs <partie>");
  mkdirSync(dossier, { recursive: true });
  const { mode, sites: cibles } = JSON.parse(readFileSync(new URL(`./${partie}.json`, import.meta.url), "utf8"));
  const tache = { audit: auditer, tri: trier, complement: completer }[mode];
  const sites = await enParallele(cibles, LARGEUR, async (c) => {
    try {
      return await tache(c, { dossier, rejeu: process.env.REJEU === "1" });
    } catch (err) {
      if (err instanceof SignatureImpossible) throw err;
      console.error(`::warning::${c.nom} : analyse interrompue — ${err.stack}`);
      return { nom: c.nom, accueil: c.accueil, bilan: "erreur d'analyse", erreur: err.message };
    }
  });
  writeFileSync(join(dossier, `${partie}.json`), JSON.stringify(sites, null, 1));
  if (mode === "audit") writeFileSync(join(dossier, `${partie}-simulation.json`), JSON.stringify(simuler(sites), null, 1));
  console.log("| Site | Plateforme | Lus | Promotions | Gardées | Fiches justes | ICE ou RC | Requêtes | Bilan | Arrêt |\n|---|---|---:|---:|---:|---|---|---:|---|---|");
  for (const s of sites) console.log(`| ${s.nom} | ${s.plateforme ?? "—"} | ${s.produitsLus ?? s.catalogue?.lus ?? 0} | ${s.promotions ?? 0} | ${s.gardees ?? s.gardeesLues ?? 0} | ${s.justes ?? 0}/${s.fiches?.length ?? 0} | ${s.ice ?? s.rc ?? "—"} | ${s.requetes ?? "?"} | ${s.bilan ?? ""} | ${s.arret ?? s.blocage?.erreur ?? s.erreur ?? ""} |`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`::error::${err instanceof SignatureImpossible ? "signature impossible : arrêt complet" : err.stack}`);
    process.exit(1);
  });
}
