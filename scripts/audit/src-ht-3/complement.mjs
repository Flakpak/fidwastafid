// SRC-HT-3 — second essai (audit en lecture seule, NON BRANCHÉ AU PIPELINE). Critères : README.md, figés avant l'envoi.
// Usage (runner GitHub, secret WEB_BOT_AUTH_PRIVATE_KEY) :
//   AUDIT_ETAT=<dossier> apps/pipeline/node_modules/.bin/tsx scripts/audit/src-ht-3/complement.mjs [nom…]
//   REJEU=1 … : relit les pages gardées, aucun envoi.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { enParallele, ouvrirSite, SignatureImpossible } from "../src-ht-2/commun.mjs";
import * as A from "../src-ht-2/analyse.mjs";
import { auditer, ficheInexistante, lireListe, motifRejet, repartir } from "../src-ht-2/nouvelles.mjs";
import { parRemise } from "../../../packages/ingestion/lib/plafondInsertion.mjs";
import * as L from "./lecture.mjs";

const JSON_ACCEPT = { accept: "application/json" };
const FICHES = 10;
const enJson = (p) => {
  try {
    return p?.statut === 200 ? JSON.parse(p.corps) : null;
  } catch {
    return null;
  }
};
const compter = (l, f) => l.reduce((t, x) => ((t[f(x)] = (t[f(x)] ?? 0) + 1), t), {});
const enrichir = (p, categorie) => ({ ...p, barre: p.barre ?? (p.normal > p.prix ? p.normal : null), categorie, famille: A.famille(p.titre, p.rayon ?? "") });
const garder = (l) => parRemise(l.filter((p) => p.lien && motifRejet(p) === null).map((p) => ({ ...p, prix_promo: p.prix, prix_normal: p.barre })));

/** Pages légales : `avant` la liste, dans la limite du budget. */
async function legales(site, urls) {
  const out = [];
  for (const url of urls) {
    if (site.reste() < 1 || site.etat.arret) break;
    const p = await site.lire(url);
    out.push({ url, finale: p.finale, statut: p.statut ?? p.erreur, ...(p.corps && p.statut === 200 ? { identite: A.identite(p.corps), clauses: A.clauses(p.corps) } : {}) });
  }
  return out;
}

/** WooCommerce, variante par variante. Garde `FICHES` requêtes pour les contrôles. */
async function variantes(site, { origine, categorie, pagesVariantes }) {
  const r = { methode: "WooCommerce Store API, par variante" };
  const api = `${origine}/wp-json/wc/store/v1/products`;
  const lire = async (filtre, max) => {
    const out = [];
    let total = null;
    let fin = false;
    for (let page = 1; page <= max && site.reste() > FICHES && !site.etat.arret; page++) {
      const p = await site.lire(`${api}?${filtre}&per_page=100&page=${page}`, JSON_ACCEPT);
      const j = enJson(p);
      if (!Array.isArray(j)) break;
      total = Number(p.entetes["x-wp-total"]) || total;
      out.push(...j.map(L.depuisWoo));
      if (j.length < 100) {
        fin = true;
        break;
      }
    }
    return { out, total, fin };
  };
  const simples = await lire("on_sale=true&type=simple", 3);
  const vars = await lire("on_sale=true&type=variation", pagesVariantes);
  const tous = [...simples.out, ...L.parCapacite(vars.out)].filter((p) => p.titre && p.prix > 0).map((p) => enrichir(p, categorie));
  const sansCapacite = (p) => /^(iPhone|Samsung|Xiaomi|Honor|Oppo|Infinix|Realme|tablette)$/.test(p.famille ?? "") && !p.capacite;
  const g = garder(tous.filter((p) => !sansCapacite(p)));
  r.lus = { simples: simples.out.length, simplesAnnonces: simples.total, variantes: vars.out.length, variantesAnnoncees: vars.total, lectureComplete: simples.fin && vars.fin };
  r.rejets = { ...compter(tous.filter((p) => !sansCapacite(p) && motifRejet(p)), motifRejet), sans_capacite: tous.filter(sansCapacite).length };
  r.controles = [];
  for (const d of repartir(g, FICHES)) {
    if (site.reste() < 1 || site.etat.arret) break;
    const estVariante = d.parent !== d.id;
    const page = await site.lire(d.lien.split("?")[0]);
    r.controles.push({ ...(estVariante ? L.verifierVariante(page, { id: d.id, prix: d.prix, normal: d.barre }) : L.verifierNeuf(page, d)), titre: d.titre, prix: d.prix, barre: d.barre, lien: d.lien });
  }
  return { ...r, gardees: g, produits: tous };
}

/** Lit la fiche de chaque promotion gardée, dans l'ordre de remise. */
async function parFiche(site, promos, extra = () => ({})) {
  const g = garder(promos);
  const out = [];
  for (const d of g) {
    if (site.reste() < 1 || site.etat.arret) break;
    const page = await site.lire(d.lien);
    const c = L.verifierNeuf(page, d);
    out.push({ ...c, ...d, titre: c.h1 || d.titre, famille: A.famille(c.h1 || d.titre), ...(page.corps ? extra(page.corps) : {}) });
  }
  return { candidates: g.length, fiches: out, gardees: out.filter((x) => x.juste) };
}

const TACHES = {
  iStyle: { budget: 3, faire: async (s) => ({ legales: await legales(s, ["https://istyle.ma/pages/terms-and-conditions", "https://istyle.ma/pages/about-us"]) }) },
  Playstore: { budget: 3, faire: async (s) => ({ legales: await legales(s, ["https://playstore.ma/fr/content/qui-sommes-nous", "https://playstore.ma/content/mentions-légales-playstorema"]) }) },
  Mojaa: { budget: 3, faire: async (s) => ({ legales: await legales(s, ["https://ma.mojaa.com/pages/mentions-legales", "https://ma.mojaa.com/policies/legal-notice"]) }) },
  "Chorafa Phone": { budget: 3, faire: async (s) => ({ legales: await legales(s, ["https://chorafaphone.com/contact", "https://chorafaphone.com/politique-confidentialite"]) }) },
  Sentoria: { budget: 3, faire: async (s) => ({ legales: await legales(s, ["https://www.sentoria.ma/policies/contact-information", "https://www.sentoria.ma/pages/contact"]) }) },
  SmartGSM: { budget: 3, faire: woo("https://smartgsm.ma", ["https://smartgsm.ma/contact/", "https://smartgsm.ma/privacy-policy/"]) },
  Teleboutique: { budget: 3, faire: woo("https://teleboutique.ma", ["https://teleboutique.ma/contactez-nous/", "https://teleboutique.ma/regles-de-confidentialite/"]) },
  Digitronics: { complet: { accueil: "https://digitronics.ma/", listes: ["https://digitronics.ma/fr/promotions"] } },
  Iboga: { complet: { accueil: "https://iboga.ma/", listes: [] } },
  "GSM.ma": { complet: { accueil: "https://gsm.ma/", listes: [] } },
  Mediazone: {
    budget: 40,
    faire: async (s) => {
      const promos = new Map();
      for (const url of ["https://mediazone.ma/", "https://mediazone.ma/products/campaign/promo-fin-annee"]) {
        const p = await s.lire(url);
        if (p.statut === 200) for (const x of lireListe(p.corps, p.finale, { accueil: url, categorieDefaut: "High-Tech" }).produits) if (x.barre && !promos.has(x.lien)) promos.set(x.lien, enrichir(x, "High-Tech"));
      }
      return { promotions: promos.size, ...(await parFiche(s, [...promos.values()])) };
    },
  },
  inwi: {
    budget: 40,
    faire: async (s) => {
      const promos = new Map();
      for (const url of ["https://inwi.ma/fr/particuliers/catalogue-smartphones", "https://inwi.ma/fr/particuliers/catalogue-smartphones?page=2"]) {
        const p = await s.lire(url);
        if (p.statut === 200) for (const x of lireListe(p.corps, p.finale, { accueil: url, categorieDefaut: "High-Tech" }).produits) if (x.barre && !promos.has(x.lien)) promos.set(x.lien, enrichir(x, "High-Tech"));
      }
      const f = await parFiche(s, [...promos.values()], (html) => ({ achat: L.achatInwi(html) }));
      return { promotions: promos.size, ...f, gardees: f.gardees.filter((x) => x.achat?.seul) };
    },
  },
  "Samsung Maroc": { budget: 6, faire: async (s) => ({ legales: await legales(s, ["https://www.samsung.com/n_africa/info/legal/", "https://shop.samsung.com/ma/terms-and-conditions", "https://www.samsung.com/n_africa/offer/"]) }) },
  "Jabador Maroc": {
    budget: 12,
    faire: async (s) => {
      const p = await s.lire("https://www.jabadormaroc.com/store/promotion");
      const lus = p.statut === 200 ? L.cartesSite123(p.corps, p.finale).map((x) => enrichir(x, "Mode")) : [];
      const g = garder(lus);
      const controles = [];
      for (const d of repartir(g, FICHES)) if (s.reste() > 0 && !s.etat.arret) controles.push({ ...L.verifierNeuf(await s.lire(d.lien), d), titre: d.titre, prix: d.prix, barre: d.barre });
      return { lus: lus.length, rejets: compter(lus.filter(motifRejet), motifRejet), controles, gardees: g };
    },
  },
  "Lattafa Maroc": {
    budget: 12,
    faire: async (s) => {
      const accueil = await s.lire("https://lattafa.ma/");
      const plan = await s.lire("https://lattafa.ma/sitemap.xml", { accept: "application/xml,text/xml" });
      const bundle = /src="(\/assets\/index-[^"]+\.js)"/.exec(accueil.corps ?? "")?.[1];
      const js = bundle ? await s.lire(`https://lattafa.ma${bundle}`, { accept: "*/*" }) : null;
      const urls = [...(plan.corps ?? "").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      const modeles = compter(urls, (u) => new URL(u).pathname.split("/").slice(0, 2).join("/"));
      const produits = urls.filter((u) => /\/(produit|product|parfum|p)s?\/[^/]+/.test(new URL(u).pathname));
      const fiches = [];
      for (const u of repartir(produits, 6)) {
        const f = await s.lire(u);
        fiches.push({ url: u, statut: f.statut ?? f.erreur, ld: f.corps ? A.jsonLdProduits(f.corps).map(A.lireLd) : [], prix: f.corps ? A.montantsVisibles(f.corps).slice(0, 8) : [] });
      }
      return { urls: urls.length, modeles: Object.fromEntries(Object.entries(modeles).sort((a, b) => b[1] - a[1]).slice(0, 12)), bundle, tailleBundle: js?.corps?.length ?? null, prixBundle: [...(js?.corps ?? "").matchAll(/.{0,50}(?:compare_at|old_price|original_price|sale_price|prix_barre).{0,80}/g)].slice(0, 8).map((m) => m[0]), fiches };
    },
  },
  Decathlon: {
    budget: 10,
    faire: async (s) => {
      const base = "https://www.decathlon.ma/5080-promotions";
      const p1 = await s.lire(base);
      if (p1.statut !== 200) return {};
      const fin = L.dernierePageDecathlon(p1.corps);
      const pages = [p1, await s.lire(`${base}?page=2`)];
      if (fin.derniere > 2) pages.push(await s.lire(`${base}?page=${fin.derniere}`));
      const cartes = pages.map((p) => (p.statut === 200 ? L.cartesDecathlon(p.corps) : []));
      const toutes = cartes.flat().filter((c) => c.lien && c.prix && c.barre);
      const controles = [];
      for (const d of repartir(toutes, 5)) controles.push({ ...L.verifierNeuf(await s.lire(d.lien), { ...d, prix_promo: d.prix, prix_normal: d.barre }), titre: d.titre, prix: d.prix, barre: d.barre });
      const absente = await s.lire("https://www.decathlon.ma/p/999999-999999-produit-inexistant-essai.html");
      return { fin, parPage: cartes.map((c) => c.length), avecDeuxPrix: toutes.length, controles, ficheInexistante: { statut: absente.statut ?? absente.erreur, finale: absente.finale } };
    },
  },
};
function woo(origine, pages) {
  return async (s) => {
    const l = await legales(s, pages);
    if (s.etat.arret) return { legales: l };
    s.etendre(s.etat.requetes + 25);
    return { legales: l, ...(await variantes(s, { origine, categorie: "High-Tech", pagesVariantes: 10 })) };
  };
}
/** Audit complet : accueil, puis variantes si WooCommerce, sinon l'audit du lot B. 40 requêtes au plus en tout. */
async function complet(nom, cfg, dossier, rejeu, essai) {
  const site = ouvrirSite({ nom, budget: 40, dossier, rejeu, ...essai });
  await site.verifierSignature();
  const accueil = await site.lire(cfg.accueil);
  const r = { nom };
  if (accueil.statut !== 200 || site.etat.arret) {
    const robots = await site.robots(cfg.accueil);
    return { ...r, robots, accueil: accueil.statut ?? accueil.erreur, nature: accueil.nature, arret: site.etat.arret, requetes: site.etat.requetes };
  }
  r.plateforme = A.plateforme(accueil.corps, accueil.entetes);
  if (r.plateforme !== "woo") {
    const a = await auditer({ nom, groupe: "complement", categorieDefaut: "High-Tech", ...cfg }, { dossier, rejeu, ...essai, budgetTotal: 40 - site.etat.requetes });
    // Neuf et rupture : sur le texte des fiches déjà lues, aucune requête de plus.
    const relu = ouvrirSite({ nom, budget: 0, dossier, rejeu: true });
    const lus = new Map((a.produits ?? []).map((p) => [p.lien, p]));
    a.controles = await Promise.all((a.controles ?? []).map(async (c) => {
      const d = lus.get(c.lien);
      return d ? { ...L.verifierNeuf(await relu.lire(d.lien), { ...d, prix_promo: d.prix, prix_normal: d.barre }), titre: d.titre, prix: d.prix, barre: d.barre } : { ...c, juste: false, raison: c.raison ?? "fiche non rattachée" };
    }));
    return { ...a, requetes: a.requetes + site.etat.requetes };
  }
  const l = A.liens(accueil.corps, accueil.finale);
  r.identite = A.identite(accueil.corps);
  r.legales = await legales(site, [l.cgu[0], l.legal[0]].filter(Boolean));
  const origine = new URL(accueil.finale).origin;
  const t = await site.lire(`${origine}/wp-json/wc/store/v1/products?per_page=1`, JSON_ACCEPT);
  r.catalogue = Number(t.entetes?.["x-wp-total"]) || null;
  Object.assign(r, await variantes(site, { origine, categorie: "High-Tech", pagesVariantes: 12 }));
  const lien = r.gardees[0]?.lien ?? r.produits[0]?.lien;
  if (lien && site.reste() > 0 && !site.etat.arret) {
    const p = await site.lire(ficheInexistante(lien));
    r.ficheInexistante = { statut: p.statut ?? p.erreur, finale: p.finale };
  }
  return { ...r, arret: site.etat.arret, requetes: site.etat.requetes };
}

export async function executer(nom, dossier, rejeu, essai = {}) {
  const t = TACHES[nom];
  if (t.complet) return complet(nom, t.complet, dossier, rejeu, essai);
  const site = ouvrirSite({ nom, budget: t.budget, dossier, rejeu, ...essai });
  await site.verifierSignature();
  const r = await t.faire(site);
  return { nom, ...r, arret: site.etat.arret, requetes: site.etat.requetes };
}
async function main() {
  const dossier = process.env.AUDIT_ETAT;
  if (!dossier) throw new Error("AUDIT_ETAT manquant (dossier hors dépôt)");
  mkdirSync(dossier, { recursive: true });
  const filtre = process.argv.slice(2);
  const noms = Object.keys(TACHES).filter((n) => !filtre.length || filtre.includes(n));
  const sites = await enParallele(noms, noms.length, async (nom) => {
    try {
      return await executer(nom, dossier, process.env.REJEU === "1");
    } catch (err) {
      if (err instanceof SignatureImpossible) throw err;
      console.error(`::warning::${nom} : analyse interrompue — ${err.stack}`);
      return { nom, erreur: err.message };
    }
  });
  writeFileSync(join(dossier, "complement.json"), JSON.stringify(sites, null, 1));
  console.log("| Site | Requêtes | Promotions gardées | Fiches justes | Arrêt ou erreur |\n|---|---:|---:|---:|---|");
  for (const s of sites) {
    const c = s.controles ?? s.fiches;
    const g = Array.isArray(s.gardees) ? s.gardees.length : (s.gardees ?? "—");
    console.log(`| ${s.nom} | ${s.requetes ?? "?"} | ${g} | ${c ? `${c.filter((x) => x.juste).length}/${c.length}` : "—"} | ${s.arret ?? s.erreur ?? ""} |`);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`::error::${err instanceof SignatureImpossible ? "signature impossible : arrêt complet" : err.stack}`);
    process.exit(1);
  });
}
