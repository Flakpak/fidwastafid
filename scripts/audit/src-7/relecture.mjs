// SRC-7 — relecture des pages gardées, SANS réseau et sans toucher au contrôle figé (audit.mjs, lecture.mjs).
// Écrite APRÈS l'exécution de la partie 1 : ses chiffres sont toujours donnés à côté du résultat figé, jamais à sa place.
//   AUDIT_ETAT=<dossier du résultat> [COMPARER=<autre résultat .json>] node scripts/audit/src-7/relecture.mjs <partie>
// Trois défauts de lecture corrigés ici : prix PrestaShop « À l'origine » (Puma) ; produit simple pris pour un produit à
// variantes ; prix barré affiché sans « DH » et mention « Épuisé » cachée dans un gabarit Shopify.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import * as A from "../src-ht-2/analyse.mjs";
import { motifRejet } from "../src-ht-2/nouvelles.mjs";
import { controlerFiche, variantesWoo } from "./lecture.mjs";
const cheerio = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url))("cheerio");
const net = (s) => String(s ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const egal = (a, b) => a != null && b != null && Math.abs(a - b) < 0.51;
const nombre = (s) => A.parseMontant(net(s).replace(/[^\d.,\s]/g, ""));

export function pagesDe(dossier, nom) {
  const d = join(dossier, "pages", nom.replace(/[^\w.-]+/g, "_"));
  return existsSync(d) ? readdirSync(d).map((f) => JSON.parse(readFileSync(join(d, f), "utf8"))) : [];
}
/** Cartes PrestaShop du thème Puma : premier montant = prix, montant après « À l'origine » = prix barré. */
export function cartesPuma(html) {
  const $ = cheerio.load(html);
  return $("article.product-miniature, .product-miniature").map((_, e) => {
    const t = net($(e).find(".product-description").text() || $(e).text());
    const m = [...t.matchAll(/(\d[\d ]*,\d{2}) MAD/g)].map((x) => nombre(x[1]));
    const a = $(e).find(".product-title a, a.product-thumbnail").first();
    return { titre: net($(e).find(".product-title").text()), prix: m[0] ?? null, barre: /l['’]origine/i.test(t) && m[1] > m[0] ? m[1] : null, lien: a.attr("href") ?? null, image: $(e).find("img").attr("src") ?? null, categorie: "Mode" };
  }).get().filter((p) => p.lien && p.prix);
}
/** Prix barré et stock relus sur la fiche ; `d` est l'offre lue dans la liste. */
export function relireFiche(page, d) {
  if (page?.statut !== 200) return { juste: false, raison: "fiche non lue" };
  const $ = cheerio.load(page.corps);
  const fige = controlerFiche(page, d);
  const zone = $("[class*='price']").map((_, e) => net($(e).text())).get().join(" ");
  const montants = [...zone.matchAll(/\d{1,3}(?:[ .,]\d{3})*(?:[.,]\d{1,2})?/g)].map((m) => nombre(m[0]));
  const barre = fige.raison !== "prix barré absent de la fiche" || montants.some((n) => egal(n, d.barre));
  const typeWoo = /product-type-(\w+)/.exec($("div.product").attr("class") ?? "")?.[1] ?? null;
  // Offres JSON-LD : une par variante chez Shopify (« …?variant=ID ») ; sinon l'offre unique de la page.
  const offres = [...page.corps.matchAll(/"availability"\s*:\s*"([^"]+)"/g)].map((m) => ({ dispo: /InStock|LimitedAvailability/i.test(m[1]), id: [...page.corps.slice(Math.max(0, m.index - 250), m.index).matchAll(/variant=(\d+)/g)].at(-1)?.[1] ?? null }));
  const sienne = offres.find((o) => d.varianteId && o.id === String(d.varianteId)) ?? null;
  const variantes = variantesWoo(page.corps);
  const vraiesVariantes = variantes !== null || (d.nbVariantes ?? 0) > 1;
  const stock = sienne?.dispo ?? (offres.length === 1 ? offres[0].dispo : typeWoo ? $("div.product").first().hasClass("instock") : fige.stock);
  const vw = variantes?.liste.find((v) => egal(v.prix, d.prix) && egal(v.barre, d.barre) && v.stock);
  const raison = fige.raison === "prix absent ou différent sur la fiche" ? fige.raison : !barre ? "prix barré absent de la fiche" : !stock ? "épuisé" : /relire/.test(fige.raison ?? "") ? fige.raison : vraiesVariantes && !(vw || sienne) ? "variante non lue" : null;
  return { juste: raison === null, raison, fige: fige.raison };
}
/** Références de modèle d'un titre ou d'un code : au moins une lettre, deux chiffres, cinq caractères. */
export const modeles = (p) => [...new Set(`${p.titre ?? ""} ${p.sku ?? ""}`.toUpperCase().match(/[A-Z0-9][A-Z0-9-]{4,}/g) ?? [])].map((x) => x.replace(/-/g, "")).filter((x) => /[A-Z]/.test(x) && (x.match(/\d/g) ?? []).length >= 2 && !/^\d+(?:W|ML|MAH|HZ|GB|GO|TB|RPM|MM|CM|KG|V|X\d+)$/.test(x) && !/^PS5|^4K|^\d+PLUS$/.test(x));

function main() {
  const dossier = process.env.AUDIT_ETAT;
  const sites = JSON.parse(readFileSync(join(dossier, `${process.argv[2]}.json`), "utf8"));
  const autres = process.env.COMPARER ? JSON.parse(readFileSync(process.env.COMPARER, "utf8")) : [];
  const index = new Map();
  for (const s of [...sites, ...autres]) for (const p of s.produits ?? []) for (const m of modeles(p)) index.set(m, [...(index.get(m) ?? []), { site: s.nom, prix: p.prix, barre: p.barre ?? null, titre: p.titre }]);
  for (const s of sites) {
    const pages = pagesDe(dossier, s.nom);
    if (s.nom === "Puma") {
      const cartes = [...new Map(pages.filter((p) => p.statut === 200 && /\/\d+-(?:promos|femme|homme)/.test(p.url)).flatMap((p) => cartesPuma(p.corps)).map((c) => [c.lien, c])).values()];
      const promos = cartes.filter((c) => c.barre);
      const gardees = promos.filter((c) => motifRejet(c) === null);
      console.log(`Puma : ${cartes.length} articles relus, ${promos.length} en promotion, ${gardees.length} gardés`);
      if (process.env.LISTE) console.log(JSON.stringify(gardees));
    }
    if (s.fiches?.length) {
      const relues = s.fiches.map((f) => {
        const d = (s.produits ?? []).find((p) => p.lien === f.lien && egal(p.prix, f.prix)) ?? (s.produits ?? []).find((p) => p.lien === f.lien) ?? f;
        return { titre: f.titre ?? f.lien, ...relireFiche(pages.find((p) => p.url === f.lien), d) };
      });
      console.log(`${s.nom} : contrôle figé ${s.justes}/${s.fiches.length}, relecture ${relues.filter((r) => r.juste).length}/${relues.length}`);
      for (const r of relues.filter((x) => !x.juste)) console.log(`   ✗ ${String(r.titre).slice(0, 60)} : ${r.raison}`);
    }
    const promos = (s.produits ?? []).filter((p) => p.barre);
    const compares = promos.flatMap((p) => {
      const vus = modeles(p).flatMap((m) => index.get(m) ?? []).filter((x) => x.site !== s.nom && x.prix > p.prix * 0.3 && x.prix < p.prix * 4);
      return vus.length ? [{ titre: p.titre, prix: p.prix, barre: p.barre, ailleurs: vus.map((v) => `${v.site} ${v.prix}${v.barre ? ` (barré ${v.barre})` : ""}`), max: Math.max(...vus.flatMap((v) => [v.prix, v.barre ?? 0])) }] : [];
    });
    if (promos.length) console.log(`   comparaison : ${compares.length}/${promos.length} références vues ailleurs, ${compares.filter((c) => c.barre > 2 * c.max).length} prix barrés au-delà du double, ${compares.filter((c) => c.barre <= c.max * 1.1).length} prix barrés confirmés (± 10 %)`);
    if (process.env.DETAIL) for (const c of compares.slice(0, 12)) console.log(`     ${c.titre.slice(0, 60)} | ${c.prix} / ${c.barre} | ${[...new Set(c.ailleurs)].slice(0, 4).join(" ; ")}`);
  }
}
if (process.argv[1]?.endsWith("relecture.mjs")) main();
