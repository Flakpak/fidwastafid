// SRC-HT-3 — lecteurs propres au second essai (fonctions pures, aucun réseau). NON BRANCHÉ AU PIPELINE.
import { createRequire } from "node:module";
import * as A from "../src-ht-2/analyse.mjs";
const cheerio = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url))("cheerio");

const net = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const HORS_PRODUIT = "script,style,noscript,template,nav,header,footer,aside,[class*='related'],[class*='upsell'],[class*='cross-sell'],[class*='similar'],[class*='recommend'],[class*='review'],[class*='testimonial'],[class*='menu'],[class*='breadcrumb'],[class*='drawer'],[class*='popup']";
/** Texte affiché de la fiche, hors menus, produits liés et avis ; titre toujours compris. */
export function texteProduit(html) {
  const $ = cheerio.load(html);
  const h1 = net($("h1").first().text());
  $(HORS_PRODUIT).remove();
  $("br,p,div,li,td,th,h1,h2,h3,h4,span").append(" ");
  return `${h1} ▪ ${net($("body").text())}`;
}
// « l'occasion », « toutes les occasions » : moment, pas un état.
const ETAT = /(?<![\p{L}])(?:(?<!\b(?:l['’]|les |toutes? |chaque |une |des |cette |votre |aux |grandes? |belles? |vos ))occasions?|comme neufs?|quasi[- ]?neufs?|reconditionn[ée]\p{L}*|renewed|refurbished|remis [àa] neuf|seconde main|grade [abc]\+?)(?![\p{L}])/giu;
/** Mentions d'état trouvées dans le texte affiché : extraits de 100 caractères. */
export const mentionsEtat = (html) => {
  const t = texteProduit(html);
  return [...t.matchAll(ETAT)].slice(0, 6).map((m) => t.slice(Math.max(0, m.index - 50), m.index + 50));
};
export const texteRupture = (html) => /(?:en )?rupture de stock|pas de stock|[ée]puis[ée]|out of stock|indisponible/i.exec(texteProduit(html))?.[0] ?? null;

/** Capacité lisible d'un libellé : « 12go-256go » → « 12/256 Go », « 1 To » → « 1 To » ; null sinon. */
export function capacite(texte) {
  const t = String(texte ?? "");
  const lus = [...t.matchAll(/(\d+)\s*(go|gb|to|tb)(?![a-z])/gi)].map((m) => ({ n: Number(m[1]), u: /^t/i.test(m[2]) ? "To" : "Go" }));
  const nu = /(?<!\d)(\d{1,2})\s*(?:go|gb)?\s*[/+-]\s*(\d{2,4})(?!\d)/i.exec(t);
  if (lus.length >= 2) {
    const [ram, memoire] = [...lus].sort((a, b) => a.n * (a.u === "To" ? 1024 : 1) - b.n * (b.u === "To" ? 1024 : 1)).filter((x, i, l) => i === 0 || i === l.length - 1);
    return ram.n === memoire.n && ram.u === memoire.u ? `${ram.n} ${ram.u}` : `${ram.n}/${memoire.n} ${memoire.u}`;
  }
  if (nu && [64, 128, 256, 512, 1024].includes(Number(nu[2]))) return `${nu[1]}/${nu[2]} Go`;
  return lus[0] ? `${lus[0].n} ${lus[0].u}` : null;
}
const prixWoo = (v, u) => (v === null || v === undefined || v === "" ? null : Number(v) / 10 ** (u ?? 2) || null);
/** Produit ou variante de la Store API → forme commune. */
export function depuisWoo(p) {
  const u = p.prices?.currency_minor_unit;
  const variante = net(typeof p.variation === "string" ? p.variation : (p.attributes ?? []).map((a) => `${a.name}: ${a.value ?? ""}`).join(", "));
  const nom = net(cheerio.load(`<i>${p.name ?? ""}</i>`)("i").text());
  const cap = capacite(variante) ?? capacite(nom);
  return {
    id: p.id, parent: p.parent || p.id, nom, variante, capacite: cap,
    titre: cap && !capacite(nom) ? `${nom} ${cap}` : nom,
    prix: prixWoo(p.prices?.price, u), normal: prixWoo(p.prices?.regular_price, u),
    lien: p.permalink ?? null, image: p.images?.[0]?.src ?? null, sku: p.sku || null, disponible: typeof p.is_in_stock === "boolean" ? p.is_in_stock : null,
    rayon: (p.categories ?? []).map((c) => c.name).join(" · "),
  };
}
/** Une offre par produit et capacité : la moins chère en stock, sinon la moins chère. */
export function parCapacite(variantes) {
  const g = new Map();
  for (const v of variantes) {
    const k = `${v.parent}|${v.capacite ?? ""}`;
    const a = g.get(k);
    if (!a || (v.disponible === true) > (a.disponible === true) || ((v.disponible === true) === (a.disponible === true) && v.prix < a.prix)) g.set(k, v);
  }
  return [...g.values()];
}
const egal = (a, b) => Math.abs(a - b) < 0.51;
/** Contrôle d'une variante sur sa fiche (données que la fiche affiche au choix de la variante). */
export function verifierVariante(page, v) {
  if (page.statut !== 200) return { juste: false, raison: `fiche non lue (${page.statut ?? page.erreur})` };
  const $ = cheerio.load(page.corps);
  let liste = null;
  try {
    liste = JSON.parse($("form.variations_form").attr("data-product_variations") ?? "null");
  } catch {
    /* illisible : traitée comme absente */
  }
  const etat = mentionsEtat(page.corps);
  const x = Array.isArray(liste) ? liste.find((y) => y.variation_id === v.id) : null;
  const raison = !x ? "variante absente de la fiche" : !egal(x.display_price, v.prix) ? "prix différent sur la fiche" : !egal(x.display_regular_price, v.normal) ? "prix barré différent sur la fiche" : x.is_in_stock !== true ? "variante épuisée" : etat.length ? "mention d'état à relire" : null;
  return { juste: raison === null, raison, etat, fiche: x ? { prix: x.display_price, barre: x.display_regular_price, stock: x.is_in_stock, attributs: x.attributes } : null };
}
/** Contrôle général d'une fiche : celui de SRC-HT-2, puis rupture et état d'après le texte affiché. */
export function verifierNeuf(page, d) {
  const r = A.verifierFiche(page, d);
  if (page.statut !== 200) return r;
  const etat = mentionsEtat(page.corps);
  const rupture = r.stock === true ? null : texteRupture(page.corps);
  const raison = r.raison === "occasion ou reconditionné" ? null : (r.raison ?? null);
  const fin = raison ?? (rupture ? `texte : ${rupture}` : etat.length ? "mention d'état à relire" : null);
  return { ...r, etat, rupture, juste: fin === null, raison: fin };
}
/** Cartes SITE123 (Jabador Maroc). */
export function cartesSite123(html, base) {
  const $ = cheerio.load(html);
  const out = new Map();
  $(".e-commerce-product-box").each((_, el) => {
    const c = $(el);
    const barreEl = c.find(".price-before-sale").first();
    const barre = A.montantsTexte(net(barreEl.text()))[0] ?? A.parseMontant(barreEl.text());
    const boite = c.find(".product-price").first().clone();
    boite.find(".price-before-sale,style").remove();
    const prix = A.montantsTexte(net(boite.text())).filter((n) => !barre || n < barre)[0] ?? null;
    const a = c.find("a.product-image[href]").first();
    if (!a.attr("href") || !prix) return;
    const lien = new URL(a.attr("href"), base).href;
    out.set(lien, { titre: net(a.attr("aria-label")), prix, barre: barre > prix ? barre : null, lien, image: a.attr("data-bg") ?? null, rayon: "", disponible: null });
  });
  return [...out.values()];
}
/** Cartes Decathlon : prix avec ou sans centimes. */
export function cartesDecathlon(html) {
  const $ = cheerio.load(html);
  const prix = (e) => {
    const c = e.clone();
    c.find(".u-sr-only").remove();
    return A.parseMontant(c.text());
  };
  return $("article.product-card").map((_, el) => {
    const c = $(el);
    return { titre: net(c.find("h2").first().text()), marque: net(c.find("[data-testid=product-card-brand]").text()), prix: prix(c.find("[data-testid=current-price]").first()), barre: prix(c.find("[data-testid=price-before-reduction]").first()), lien: c.find("a[href*='/p/']").first().attr("href") ?? null, image: c.find("img").first().attr("src") ?? null, rayon: "", disponible: null };
  }).get();
}
export function dernierePageDecathlon(html) {
  const $ = cheerio.load(html);
  const info = net($("[data-testid=pagination-info]").text());
  const produits = Number(/(\d[\d\s]*)/.exec(net($("[data-testid=products-count]").text()))?.[1].replace(/\s/g, "")) || null;
  const nombres = [...info.matchAll(/\d+/g)].map((m) => Number(m[0]));
  return { info, produits, derniere: nombres.length > 1 ? Math.max(...nombres) : produits ? Math.ceil(produits / 24) : null };
}
/** inwi : ce que la fiche dit du mode d'achat. */
export function achatInwi(html) {
  const t = texteProduit(html);
  return {
    seul: /smartphone seul/i.test(t),
    mentions: [...t.matchAll(/engagement|forfait|points?(?= |\b)|fid[ée]lit[ée]|abonnement|smartphone seul|avec sim/gi)].slice(0, 10).map((m) => t.slice(Math.max(0, m.index - 50), m.index + 70)),
  };
}
