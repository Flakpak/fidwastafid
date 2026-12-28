// SRC-9 — lecture hors ligne des pages gardées (aucun réseau). Écrit après le passage 1 ; aucun critère ici, tous viennent de regles.mjs.
// Usage : tsx scripts/audit/src-9/lecture.mjs <dossier déchiffré> <autres.json> <sortie.json>
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { categoriser, parseShopify, parseWoo } from "../../../apps/pipeline/_lib/collecteSrc5.mjs";
import * as R from "./regles.mjs";

export const SITES = {
  connecto: { domaine: "connecto.ma", methode: "shopify", categorieDefaut: "High-Tech" },
  techspace: { domaine: "techspace.ma", methode: "shopify", categorieDefaut: "High-Tech" },
  iboga: { domaine: "iboga.ma", methode: "woo", categorieDefaut: "High-Tech" },
  smartgsm: { domaine: "smartgsm.ma", methode: "woo", categorieDefaut: "High-Tech" },
  babyfive: { domaine: "babyfive.ma", methode: "woo", categorieDefaut: "Enfants & Jouets" },
  duga: { domaine: "duga.ma", methode: "woo", categorieDefaut: "High-Tech" },
};
export const pagesDe = (d) => readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(d, f), "utf8")));
const numero = (u) => Number(/[?&]page=(\d+)/.exec(u)?.[1] ?? 1);
export const catalogue = (pages, re) => pages.filter((p) => p.statut === 200 && re.test(p.url)).sort((a, b) => numero(a.url) - numero(b.url)).map((p) => JSON.parse(p.corps));

/** Promotions d'un site { titre, prix, barre, lien, rayon, categorie, disponible, image, sku, ean, varianteId }, une par produit ou version. */
export function promotions(nom, pages) {
  const cfg = SITES[nom];
  const vus = new Map();
  if (cfg.methode === "shopify") {
    const produits = catalogue(pages, /\/products\.json\?limit=250/).flatMap((j) => j.products);
    const uniques = [...new Map(produits.map((p) => [p.id, p])).values()];
    const parLien = new Map(uniques.map((p) => [`https://${cfg.domaine}/products/${p.handle}`, p]));
    for (const d of parseShopify({ products: uniques }, nom, cfg).deals) {
      const p = parLien.get(d.lien);
      const v = p.variants.find((x) => Number(x.price) === d.prix_promo && Number(x.compare_at_price) === d.prix_normal && x.available === d.disponible) ?? null;
      vus.set(d.lien, { titre: d.titre, version: v && v.title !== "Default Title" ? v.title : null, prix: d.prix_promo, barre: d.prix_normal, lien: d.lien, rayon: d.rayon ?? "", categorie: d.categorie, disponible: d.disponible, image: d.photo_url, sku: v?.sku || null, ean: v?.barcode || null, marque: p.vendor, varianteId: v?.id ?? null, nbVersions: p.variants.length, tags: [p.tags].flat(), description: p.body_html ?? "" });
    }
    return { promos: [...vus.values()], lus: uniques.length, doublonsPagination: produits.length - uniques.length, tous: uniques };
  }
  const produits = catalogue(pages, /products\?on_sale=true/).flat();
  const uniques = [...new Map(produits.map((p) => [p.id, p])).values()];
  for (const p of uniques) {
    const u = 10 ** (p.prices?.currency_minor_unit ?? 2);
    const [r] = parseWoo([p], nom, cfg).releves;
    const prix = Number(p.prices?.sale_price) / u;
    const barre = Number(p.prices?.regular_price) / u;
    const rayon = (p.categories ?? []).map((c) => c.name).join(" | ");
    const version = typeof p.variation === "string" && p.variation ? p.variation : null;
    vus.set(p.id, { titre: r?.titre ?? p.name, version, prix, barre, lien: p.permalink, rayon, categorie: r?.categorie ?? categoriser(nom, cfg, p.name, (p.categories ?? []).map((c) => c.name)), disponible: p.is_in_stock ?? null, image: p.images?.[0]?.src ?? null, sku: p.sku || null, ean: null, marque: p.brands?.[0]?.name ?? null, varianteId: version ? p.id : null, type: p.type, description: `${p.short_description ?? ""} ${p.description ?? ""}` });
  }
  return { promos: [...vus.values()], lus: uniques.length, doublonsPagination: produits.length - uniques.length };
}
const compter = (l, f) => Object.fromEntries(Object.entries(l.reduce((t, x) => ((t[f(x)] = (t[f(x)] ?? 0) + 1), t), {})).sort((a, b) => b[1] - a[1]));

export function bilan(nom, pages, autres) {
  const { promos, lus, doublonsPagination } = promotions(nom, pages);
  const gonfle = new Map(R.gonfles(promos.filter((p) => R.motif(p) === null), autres.filter((a) => a.enseigne !== nom)).map((x) => [x.p, x]));
  const retenues = promos.filter((p) => R.motif(p) === null && !gonfle.has(p));
  const familles = compter(retenues.filter((p) => R.familleManquante(p.titre, p.rayon)), (p) => R.familleManquante(p.titre, p.rayon));
  const mentions = promos.map((p) => ({ p, m: [...new Set([...`${p.titre} ${p.description.replace(/<[^>]+>/g, " ")}`.matchAll(R.MENTIONS)].map((x) => x[0].toLowerCase()))] })).filter((x) => x.m.length);
  return {
    nom, lus, doublonsPagination, promotions: promos.length, enStock: promos.filter((p) => p.disponible === true).length, stockInconnu: promos.filter((p) => p.disponible === null).length,
    retenues: retenues.length, ecartees: compter(promos.filter((p) => R.motif(p)), R.motif), gonfles: [...gonfle.values()].map((x) => ({ titre: x.p.titre, prix: x.p.prix, barre: x.p.barre, ailleurs: `${x.ailleurs.enseigne} ${x.ailleurs.prix}` })),
    familles, rapportsToutes: R.rapports(promos), rapportsRetenues: R.rapports(retenues), auDessusDuDouble: retenues.filter((p) => p.barre > 2 * p.prix).map((p) => `${p.titre.slice(0, 70)} : ${p.prix} (${p.barre})`),
    categories: compter(retenues, (p) => p.categorie), mentions: { nombre: mentions.length, dansRetenues: mentions.filter((x) => retenues.includes(x.p)).length, valeurs: compter(mentions.flatMap((x) => x.m), (x) => x) },
    avecVersion: retenues.filter((p) => p.version).length, sansPhoto: retenues.filter((p) => !p.image).length,
    tirage: R.tirer(retenues, 10, `${R.GRAINE}:${nom}`, (x) => `${x.lien}#${x.varianteId ?? ""}`), offres: retenues,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , dossier, fAutres, sortie] = process.argv;
  const autres = JSON.parse(readFileSync(fAutres, "utf8"));
  const out = {};
  for (const nom of readdirSync(dossier).filter((n) => SITES[n])) {
    const pages = pagesDe(join(dossier, nom));
    if (!pages.some((p) => /products/.test(p.url) && p.statut === 200)) continue;
    out[nom] = bilan(nom, pages, autres);
    const { tirage: _t, offres: _o, ...r } = out[nom];
    console.log(JSON.stringify(r, null, 1));
  }
  writeFileSync(sortie, JSON.stringify(out));
}
