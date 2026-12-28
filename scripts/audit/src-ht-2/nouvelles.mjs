// ============================================================
// FIDWASTAFID — SRC-HT-2, lot B : nouvelles enseignes, puis simulation. NON BRANCHÉ AU PIPELINE.
//
// Premier passage : 12 requêtes au plus par site. Approfondissement (40 au total) seulement si le premier passage
// laisse une promotion gardée. Critères : README.md du dossier, figés avant le premier essai.
// Usage (runner GitHub, secret WEB_BOT_AUTH_PRIVATE_KEY) :
//   AUDIT_ETAT=<dossier> apps/pipeline/node_modules/.bin/tsx scripts/audit/src-ht-2/nouvelles.mjs [nom…]
//   REJEU=1 … : relit les pages gardées, aucun envoi.
// Sorties : lot-b.json, simulation.json, journal.jsonl. Aucune écriture en base.
// ============================================================
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { enParallele, ouvrirSite, SignatureImpossible } from "./commun.mjs";
import * as A from "./analyse.mjs";
import { parseShopify, parseWoo, parsePrestashop, categoriser } from "../../../apps/pipeline/_lib/collecteSrc5.mjs";
import { evaluerRemise } from "../../../packages/ingestion/lib/remise.mjs";
import { parRemise, PLAFOND_ENSEIGNE } from "../../../packages/ingestion/lib/plafondInsertion.mjs";
import { clesPlates, clesProduit, indexerPrixAilleurs, prixBarreGonfle } from "../../../packages/ingestion/lib/prixBarreGonfle.mjs";
import { estEpuise } from "../../../packages/ingestion/lib/disponibilite.mjs";
import { termeExclu } from "../../../packages/schemas/src/contenuExclu.ts";

export const BUDGET_1 = 12;
export const BUDGET_TOTAL = 40;
const FICHES = 10;
const JSON_ACCEPT = { accept: "application/json" };
const enJson = (p) => {
  if (p?.statut !== 200) return null;
  try {
    return JSON.parse(p.corps);
  } catch {
    return null;
  }
};
const sourceDe = (c) => new URL(c.accueil).hostname.replace(/^www\./, "");

/** Produit lu → forme commune { titre, prix, barre, lien, image, rayon, sku, ean, marque, disponible }. */
const depuisReleve = (r) => ({ titre: r.titre, prix: r.prix, barre: r.prixNormal > r.prix ? r.prixNormal : null, lien: r.lien, image: r.photoUrl ?? null, rayon: r.origine ?? "", sku: r.sku ?? null, ean: r.ean ?? null, marque: r.marque ?? null, disponible: r.disponible ?? null });

// ---------- lecteurs : { suivant(): Promise<Produit[] | null> } (null : fin ou échec) ----------
function lecteurShopify(site, cfg, info) {
  let page = 0;
  const domaine = new URL(info.base).hostname;
  return async () => {
    const j = enJson(await site.lire(`https://${domaine}/products.json?limit=250&page=${++page}`, JSON_ACCEPT));
    if (!j?.products?.length) return null;
    const rel = parseShopify(j, sourceDe(cfg), { ...cfg, domaine }).releves.filter((r) => r.principal);
    const parLien = new Map(j.products.map((p) => [`https://${domaine}/products/${p.handle}`, p]));
    const lus = rel.map((r) => ({ ...depuisReleve(r), rayon: [r.origine, ...[parLien.get(r.lien)?.tags ?? []].flat()].filter(Boolean).join(" · ") }));
    // Épuisés sans variante remisée : absents des relevés, comptés comme lus.
    info.lusTotal += j.products.length;
    if (j.products.length < 250) info.catalogueComplet = true;
    return Object.assign(lus, { fin: j.products.length < 250 });
  };
}
function lecteurWoo(site, cfg, info) {
  let page = 0;
  const origine = new URL(info.base).origin;
  return async () => {
    const p = await site.lire(`${origine}/wp-json/wc/store/v1/products?on_sale=true&per_page=100&page=${++page}`, JSON_ACCEPT);
    const j = enJson(p);
    if (!Array.isArray(j) || !j.length) return null;
    info.enPromotionTotal = Number(p.entetes["x-wp-total"]) || null;
    info.devise ??= j[0]?.prices?.currency_code ?? null;
    info.lusTotal += j.length;
    const lus = parseWoo(j, sourceDe(cfg), cfg).releves.map(depuisReleve);
    return Object.assign(lus, { fin: page >= (Number(p.entetes["x-wp-totalpages"]) || 1) });
  };
}
const REQUETE_MAGENTO = (page) =>
  `{products(filter:{price:{from:"1"}},pageSize:100,currentPage:${page}){total_count page_info{total_pages} items{name sku url_key url_suffix stock_status small_image{url} categories{name} price_range{minimum_price{regular_price{value currency} final_price{value}}}}}}`;
function lecteurMagento(site, cfg, info) {
  let page = 0;
  const origine = new URL(info.base).origin;
  return async () => {
    const j = enJson(await site.lire(`${origine}/graphql`, { ...JSON_ACCEPT, method: "POST", body: JSON.stringify({ query: REQUETE_MAGENTO(++page) }) }));
    const pr = j?.data?.products;
    if (!pr?.items?.length) return null;
    info.catalogueTotal = pr.total_count;
    info.lusTotal += pr.items.length;
    info.devise ??= pr.items[0].price_range?.minimum_price?.regular_price?.currency ?? null;
    const lus = pr.items.map((x) => {
      const m = x.price_range?.minimum_price ?? {};
      const prix = m.final_price?.value ?? null;
      const normal = m.regular_price?.value ?? null;
      return { titre: x.name, prix, barre: normal > prix ? normal : null, lien: `${origine}/${x.url_key}${x.url_suffix ?? ".html"}`, image: x.small_image?.url ?? null, rayon: (x.categories ?? []).map((c) => c.name).join(" · "), sku: x.sku ?? null, ean: null, marque: null, disponible: x.stock_status ? x.stock_status === "IN_STOCK" : null };
    });
    return Object.assign(lus, { fin: page >= (pr.page_info?.total_pages ?? 1) });
  };
}
/** Pages de liste HTML : PrestaShop (lecteur du pipeline), sinon cartes à prix barré, JSON-LD et JSON embarqué. */
export function lireListe(html, url, cfg) {
  const presta = parsePrestashop(html, sourceDe(cfg), cfg, url);
  const parLien = new Map();
  for (const r of presta.releves) parLien.set(r.lien, depuisReleve(r));
  for (const c of A.cartesHtml(html, url)) {
    const deja = parLien.get(c.lien);
    if (!deja?.barre) parLien.set(c.lien, { ...c, rayon: "", sku: null, ean: null, marque: null });
  }
  for (const l of A.jsonLdProduits(html).map(A.lireLd)) {
    if (!l.nom || !l.prix.length || !l.url) continue;
    const lien = new URL(l.url, url).href.split("#")[0];
    if (!parLien.has(lien)) parLien.set(lien, { titre: l.nom, prix: Math.min(...l.prix), barre: null, lien, image: null, rayon: "", sku: l.ref, ean: l.ean, marque: null, disponible: l.disponible });
  }
  const titres = new Set([...parLien.values()].map((p) => p.titre));
  for (const e of A.jsonEmbarque(html)) {
    if (titres.has(e.titre)) continue;
    let lien = null;
    try {
      lien = e.lien && /^(https?:|\/)/.test(e.lien) ? new URL(e.lien, url).href : null;
    } catch {
      /* lien illisible : produit gardé sans lien direct */
    }
    parLien.set(lien ?? `sans-lien:${e.titre}`, { titre: e.titre, prix: e.prix, barre: e.barre > e.prix ? e.barre : null, lien, image: null, rayon: "", sku: null, ean: null, marque: null, disponible: e.disponible });
  }
  return { produits: [...parLien.values()], suivante: presta.suivante };
}
function lecteurListes(site, cfg, info) {
  const file = [...info.listes];
  const vues = new Set();
  return async () => {
    let url;
    do url = file.shift();
    while (url && vues.has(url));
    if (!url) return null;
    vues.add(url);
    const p = await site.lire(url);
    if (p.statut !== 200) return site.etat.arret || p.type === "budget" ? null : [];
    const { produits, suivante } = lireListe(p.corps, p.finale, cfg);
    if (suivante && !vues.has(suivante)) file.unshift(suivante);
    info.pagesListe.push({ url: p.finale, produits: produits.length, barres: produits.filter((x) => x.barre).length, prixVisibles: A.montantsVisibles(p.corps).length });
    info.lusTotal += produits.length;
    return produits;
  };
}

// ---------- règles ----------
/** Pourquoi une promotion n'entrerait pas, dans l'ordre de l'insertion ; null si gardée. */
export function motifRejet(p) {
  if (A.estOccasion(p.titre, p.rayon)) return "occasion";
  if (!p.barre) return "sans_prix_barre";
  if (termeExclu(p.titre, p.rayon, p.categorie)) return "contenu_exclu";
  if (estEpuise({ disponible: p.disponible })) return "epuise";
  const r = evaluerRemise(p.prix, p.barre, p.categorie);
  return r.retenu ? null : r.motif;
}
const compter = (liste, cle) => liste.reduce((t, x) => ((t[cle(x)] = (t[cle(x)] ?? 0) + 1), t), {});
const parFamille = (liste) => {
  const t = compter(liste.filter((p) => p.famille), (p) => p.famille);
  return Object.fromEntries(A.FAMILLES.filter((f) => t[f]).map((f) => [f, t[f]]));
};
/** `n` éléments répartis régulièrement, premier et dernier compris. */
export const repartir = (liste, n) => (liste.length <= n ? [...liste] : Array.from({ length: n }, (_, i) => liste[Math.round((i * (liste.length - 1)) / (n - 1))]));

/** Adresse d'une fiche qui n'existe pas, du même modèle que `lien`. */
export function ficheInexistante(lien) {
  const u = new URL(lien);
  u.search = "";
  const seg = u.pathname.split("/");
  const i = seg.findLastIndex((s) => s !== "");
  const html = /\.html?$/.exec(seg[i])?.[0] ?? "";
  seg[i] = `${/^\d+-/.test(seg[i]) ? "99999999-" : ""}produit-inexistant-essai${html}`;
  u.pathname = seg.join("/");
  return u.href;
}

export async function auditer(cfg, essai = {}) {
  const site = ouvrirSite({ nom: cfg.nom, budget: BUDGET_1, dossier: process.env.AUDIT_ETAT, rejeu: process.env.REJEU === "1", ...essai });
  await site.verifierSignature();
  const r = { nom: cfg.nom, groupe: cfg.groupe, officiel: cfg.officiel ?? false, accueil: cfg.accueil };
  const finir = (x) => ({ ...r, ...x, arret: site.etat.arret, requetes: site.etat.requetes });
  const robots = await site.robots(cfg.accueil);
  r.robots = { statut: robots.statut, crawlDelay: robots.crawlDelay ?? null, erreur: robots.erreur, nature: robots.nature, contenu: robots.contenu?.slice(0, 3000) };
  if (robots.contenu === undefined) return finir({ proposition: "bloqué ou injoignable", raison: robots.nature?.detail });
  const accueil = await site.lire(cfg.accueil);
  if (accueil.statut !== 200) return finir({ proposition: "bloqué ou injoignable", raison: accueil.nature?.detail || accueil.erreur || `accueil ${accueil.statut}`, nature: accueil.nature });
  const l = A.liens(accueil.corps, accueil.finale);
  const info = { base: accueil.finale, lusTotal: 0, catalogueTotal: null, enPromotionTotal: null, devise: null, catalogueComplet: false, pagesListe: [], listes: [...new Set([...(cfg.listes ?? []), ...l.promos.slice(0, 3), ...l.familles.slice(0, 3)])] };
  r.titre = A.titrePage(accueil.corps);
  r.plateforme = A.plateforme(accueil.corps, accueil.entetes);
  r.pdf = l.pdf.slice(0, 10);
  r.identite = A.identite(accueil.corps);
  if (/shopify/.test(r.plateforme)) info.devise = /Shopify\.currency\s*=\s*\{"active":"(\w+)"/.exec(accueil.corps)?.[1] ?? null;

  const produits = new Map();
  const ajouter = (lus) => {
    for (const p of lus) {
      const k = p.lien ?? p.titre;
      if (!p.titre || !(p.prix > 0) || produits.get(k)?.barre) continue;
      const categorie = categoriser(sourceDe(cfg), cfg, p.titre, [p.rayon].filter(Boolean));
      const categorieBrute = categoriser(sourceDe(cfg), { ...cfg, categorieDefaut: "Autre" }, p.titre, [p.rayon].filter(Boolean));
      produits.set(k, { ...p, categorie, categorieBrute, famille: A.famille(p.titre, p.rayon) });
    }
  };
  /** Lit des pages tant qu'il reste plus de `reserve` requêtes. */
  const derouler = async (suivant, reserve, max = Infinity) => {
    for (let n = 0; n < max && site.reste() > reserve && !site.etat.arret; n++) {
      const lus = await suivant();
      if (lus === null) return "fin";
      ajouter(lus);
      if (lus.fin) return "fin";
    }
    return "suite";
  };

  // Premier passage : API de la plateforme, sinon pages de liste ; 5 requêtes gardées (conditions, mentions, fiches).
  ajouter(lireListe(accueil.corps, accueil.finale, cfg).produits);
  const api = { shopify: ["Shopify products.json", lecteurShopify], woo: ["WooCommerce Store API", lecteurWoo], magento: ["Magento GraphQL", lecteurMagento] }[r.plateforme];
  const avantApi = produits.size;
  let suivant = null;
  if (api) {
    suivant = api[1](site, cfg, info);
    if (r.plateforme === "woo") {
      const t = await site.lire(`${new URL(info.base).origin}/wp-json/wc/store/v1/products?per_page=1`, JSON_ACCEPT);
      info.catalogueTotal = Number(t.entetes?.["x-wp-total"]) || null;
    }
    r.finApi = await derouler(suivant, 5, 3);
    if (info.lusTotal > 0) {
      r.methode = api[0];
      // L'API fait foi : les cartes de l'accueil ne servent plus.
      if (avantApi && produits.size > avantApi) for (const k of [...produits.keys()].slice(0, avantApi)) if (!produits.get(k).sku && produits.get(k).rayon === "") produits.delete(k);
    }
  }
  if (!r.methode) {
    suivant = lecteurListes(site, cfg, info);
    r.finApi = await derouler(suivant, 5);
    r.methode = [...produits.values()].some((p) => p.barre) ? "HTML des listes" : null;
  }
  const lireJuridique = async () => {
    for (const [cle, url] of [["cgu", l.cgu[0]], ["mentions", l.legal[0]]]) {
      if (!url || site.reste() < 3) continue;
      const p = await site.lire(url);
      if (p.statut !== 200) continue;
      r[cle] = { url: p.finale, clauses: A.clauses(p.corps) };
      const id = A.identite(p.corps);
      for (const k of Object.keys(id)) r.identite[k] ??= id[k];
    }
  };
  await lireJuridique();

  const promotions = () => [...produits.values()].filter((p) => p.barre);
  const gardees = () => parRemise([...produits.values()].filter((p) => p.lien && motifRejet(p) === null).map((p) => ({ ...p, prix_promo: p.prix, prix_normal: p.barre })));
  const premiere = gardees()[0] ?? [...produits.values()].find((p) => p.lien) ?? null;

  // Prix de référence : une fiche connue si aucune liste ne donne de prix.
  if (!premiere && cfg.fiches?.length && site.reste() > 0 && !site.etat.arret) {
    const p = await site.lire(cfg.fiches[0]);
    r.ficheReference = { url: cfg.fiches[0], statut: p.statut ?? p.erreur, ld: p.corps ? A.jsonLdProduits(p.corps).map(A.lireLd).slice(0, 5) : [], prixVisibles: p.corps ? A.montantsVisibles(p.corps).slice(0, 10) : [] };
  }
  if (premiere?.lien && site.reste() > 1 && !site.etat.arret) {
    const u = ficheInexistante(premiere.lien);
    const p = await site.lire(u);
    r.ficheInexistante = { url: u, statut: p.statut ?? p.erreur, finale: p.finale };
  }

  // Approfondissement : seulement s'il reste une promotion gardée.
  if (gardees().length && !site.etat.arret) {
    site.etendre(essai.budgetTotal ?? BUDGET_TOTAL);
    if (r.finApi === "suite") r.finApi = await derouler(suivant, FICHES + 1);
    r.controles = [];
    for (const d of repartir(gardees(), FICHES)) {
      if (site.etat.arret || site.reste() < 1) break;
      r.controles.push({ titre: d.titre, prix: d.prix, barre: d.barre, ...A.verifierFiche(await site.lire(d.lien), d) });
    }
  } else if (premiere?.lien && site.reste() > 0 && !site.etat.arret) {
    const p = await site.lire(premiere.lien);
    r.ficheReference = { url: premiere.lien, statut: p.statut ?? p.erreur, ld: p.corps ? A.jsonLdProduits(p.corps).map(A.lireLd).slice(0, 3) : [], prixVisibles: p.corps ? A.montantsVisibles(p.corps).slice(0, 10) : [] };
  }

  const tous = [...produits.values()];
  const g = gardees();
  r.devise = info.devise ?? r.controles?.find((c) => c.devise)?.devise ?? (A.montantsVisibles(accueil.corps).length ? "MAD (texte)" : null);
  r.catalogue = { lus: info.lusTotal || tous.length, distincts: tous.length, total: info.catalogueTotal, enPromotionTotal: info.enPromotionTotal, lectureComplete: r.finApi === "fin" };
  r.pagesListe = info.pagesListe;
  r.promotions = promotions().length;
  // Woo ne rend que les promotions : part calculée sur les totaux annoncés par l'API ; ailleurs, sur les produits lus.
  r.partEnPromotion = info.enPromotionTotal && info.catalogueTotal ? info.enPromotionTotal / info.catalogueTotal : /Shopify|Magento/.test(r.methode ?? "") && info.lusTotal ? promotions().length / info.lusTotal : null;
  r.gardees = g.length;
  r.rejets = compter(tous.filter((p) => motifRejet(p)), motifRejet);
  r.familles = { tous: parFamille(tous), enPromotion: parFamille(promotions()), gardees: parFamille(g) };
  r.avecImage = g.filter((p) => p.image).length;
  r.avecRef = g.filter((p) => p.sku || p.ean).length;
  r.avecEan = g.filter((p) => clesProduit(p).eans.length).length;
  r.stockListe = tous.filter((p) => p.disponible !== null).length;
  r.parfumsGeneriques = tous.filter((p) => p.famille === "parfum" && A.estParfumGenerique(p.titre, p.rayon)).length;
  r.occasions = tous.filter((p) => A.estOccasion(p.titre, p.rayon)).length;
  r.justes = r.controles?.filter((c) => c.juste).length ?? 0;
  const id = r.identite;
  const reserves = [];
  if (!(r.controles?.length && r.justes === r.controles.length && (r.controles.length === FICHES || r.controles.length === g.length))) reserves.push(`fiches justes : ${r.justes}/${r.controles?.length ?? 0}`);
  if (!/MAD/.test(r.devise ?? "")) reserves.push(`devise : ${r.devise ?? "non lue"}`);
  if (!r.officiel && !(id.ice || id.rc || (id.forme && (id.ville || id.telephone)))) reserves.push("société marocaine non identifiée");
  if (!r.stockListe && !r.controles?.some((c) => c.stock !== null)) reserves.push("stock illisible");
  if (r.partEnPromotion > 0.8) reserves.push(`${Math.round(r.partEnPromotion * 100)} % du catalogue en promotion`);
  if (r.controles?.some((c) => c.conditions?.length)) reserves.push("conditions de prix à relire");
  r.reserves = reserves;
  r.proposition = g.length && !reserves.length && !site.etat.arret ? "candidat A" : g.length ? "à relire" : tous.length || r.ficheReference?.ld.some((x) => x.prix.length) ? (cfg.groupe === "constructeur" ? "candidat R" : "aucune promotion gardée") : "aucun prix lisible";
  return { ...finir({}), produits: tous };
}

/** Phase 4 : ce que l'insertion ferait le premier jour, par site. Prix ailleurs : les autres sites de l'audit. */
export function simuler(sites) {
  return sites.filter((s) => s.produits?.some((p) => motifRejet(p) === null)).map((s) => {
    const rejets = {};
    const noter = (m) => (rejets[m] = (rejets[m] ?? 0) + 1);
    const candidats = s.produits.filter((p) => p.barre && p.lien);
    const ailleurs = sites.flatMap((x, i) => (x === s || !x.produits ? [] : x.produits.filter((p) => p.disponible !== false && p.prix > 0).map((p) => ({ id: 0, enseigne_id: i, ean: p.ean, sku: p.sku, titre: p.titre, prix: p.prix }))));
    const cles = new Map(candidats.map((p) => [p, clesPlates(clesProduit(p))]));
    const prix = indexerPrixAilleurs(ailleurs, [...cles.values()].flat());
    const entrees = [];
    for (const p of parRemise(candidats.map((p) => Object.assign(p, { prix_promo: p.prix, prix_normal: p.barre })))) {
      const m = motifRejet(p);
      if (m) noter(m);
      else if (prixBarreGonfle({ prixNormal: p.barre, cles: cles.get(p) }, prix)) noter("prix_barre_gonfle");
      else if (entrees.length >= PLAFOND_ENSEIGNE) noter("plafond");
      else entrees.push(p);
    }
    const part = (cle) => (entrees.length ? Math.round((entrees.filter((p) => p[cle] === "Autre").length / entrees.length) * 1000) / 10 : 0);
    return {
      nom: s.nom, proposition: s.proposition, entrees: entrees.length, familles: parFamille(entrees), partAutre: part("categorie"), partAutreSansDefaut: part("categorieBrute"),
      categories: compter(entrees, (p) => p.categorie), rejets, exemples: repartir(entrees, 5).map((p) => ({ titre: p.titre, prix: p.prix, barre: p.barre, lien: p.lien })),
      dansFamilles: entrees.filter((p) => p.famille).map((p) => ({ famille: p.famille, titre: p.titre, prix: p.prix, barre: p.barre, lien: p.lien })),
    };
  });
}

async function main() {
  const dossier = process.env.AUDIT_ETAT;
  if (!dossier) throw new Error("AUDIT_ETAT manquant (dossier hors dépôt)");
  mkdirSync(dossier, { recursive: true });
  const filtre = process.argv.slice(2);
  const cibles = JSON.parse(readFileSync(new URL("./nouvelles.json", import.meta.url), "utf8")).filter((c) => !filtre.length || filtre.includes(c.nom));
  const sites = await enParallele(cibles, 12, async (c) => {
    try {
      return await auditer(c);
    } catch (err) {
      if (err instanceof SignatureImpossible) throw err;
      console.error(`::warning::${c.nom} : analyse interrompue — ${err.stack}`);
      return { nom: c.nom, groupe: c.groupe, proposition: "erreur d'analyse", raison: err.message };
    }
  });
  const simulation = simuler(sites);
  writeFileSync(join(dossier, "lot-b.json"), JSON.stringify(sites, null, 1));
  writeFileSync(join(dossier, "simulation.json"), JSON.stringify(simulation, null, 1));
  console.log("| Enseigne | Méthode | Lus | Promotions | Gardées | Fiches justes | Proposition | Réserves | Requêtes |\n|---|---|---:|---:|---:|---|---|---|---:|");
  for (const s of sites) console.log(`| ${s.nom} | ${s.methode ?? "—"} | ${s.catalogue?.lus ?? 0} | ${s.promotions ?? 0} | ${s.gardees ?? 0} | ${s.justes ?? 0}/${s.controles?.length ?? 0} | ${s.proposition} | ${[s.raison, ...(s.reserves ?? [])].filter(Boolean).join(" ; ")} | ${s.requetes ?? "?"} |`);
  console.log(JSON.stringify(simulation.map(({ exemples: _e, dansFamilles: _d, ...x }) => x)));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`::error::${err instanceof SignatureImpossible ? "signature impossible : arrêt complet" : err.stack}`);
    process.exit(1);
  });
}
