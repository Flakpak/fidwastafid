// SRC-7 — lecture des pages (fonctions pures, aucun réseau). NON BRANCHÉ AU PIPELINE.
import { createRequire } from "node:module";
import * as A from "../src-ht-2/analyse.mjs";
import * as L from "../src-ht-3/lecture.mjs";
const cheerio = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url))("cheerio");
const net = (s) => String(s ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const egal = (a, b) => a != null && b != null && Math.abs(a - b) < 0.51;
const texteCorps = (html) => {
  const $ = cheerio.load(html);
  $("script,style,noscript,template").remove();
  $("br,p,div,li,td,th,h1,h2,h3,h4,span,a").append(" ");
  return net($("body").text());
};

/** Montants en dirhams du texte affiché, éléments voisins séparés (« 600 DH » suivi de « Ajouter »). */
export const montantsAffiches = (html) => A.montantsTexte(texteCorps(html.replace(/<\/?(?:button|del|ins|s|strike|td|th|p|div|li|a|br|label|option|h\d)\b[^>]*>/gi, " $& ")));

// ---------- société ----------
const RE_ICE = /\bI\.?\s?C\.?\s?E\.?\b[^\d]{0,15}(\d(?:[\s.]?\d){13,14})(?!\d)/i;
const RE_RC = /(?:\bR\.?\s?C\.?\b|registre (?:de|du) commerce)[^\d]{0,45}(\d[\d\s.]{2,9}\d)/i;
/** Société d'après le texte affiché : numéros et extraits à relire. Aucun numéro lu : null. */
export function societe(html) {
  const t = texteCorps(html);
  const ice = RE_ICE.exec(t)?.[1].replace(/\D/g, "") ?? null;
  const rc = RE_RC.exec(t)?.[1].replace(/\D/g, "") ?? null;
  const extraits = [];
  for (const re of [RE_ICE, RE_RC, /\bS\.?A\.?R\.?L\b\.?|soci[ée]t[ée] anonyme|\bS\.A\.?S?\b/i, /si[èe]ge social/i, /[ée]dit[ée] par|exploit[ée] par|distributeur (?:exclusif|officiel)|propri[ée]t[ée] de/i]) {
    const m = re.exec(t);
    if (m) extraits.push(t.slice(Math.max(0, m.index - 90), m.index + 130));
  }
  return { ice, rc, extraits: [...new Set(extraits)] };
}

// ---------- liens ----------
const HORS_RAYON = /compte|account|login|connexion|panier|cart|checkout|wishlist|favoris|compare|contact|blog|actualit|news|recette|cgv|cgu|condition|mention|legal|privacy|confidential|cookie|propos|about|faq|aide|help|support|service|sav\b|garantie|magasin|store-?locat|livraison|retour|recrut|carri|presse|newsletter|search|recherche|plan-?du-?site|sitemap|tel:|mailto:|\.(?:pdf|jpe?g|png|webp|svg)$/i;
/** Liens de rayons du menu, dans l'ordre de la page. */
export function liensRayons(html, base) {
  const $ = cheerio.load(html);
  const hote = new URL(base).hostname.replace(/^www\./, "");
  const racine = new URL(base).pathname;
  const out = new Set();
  $("nav a[href], header a[href], [class*='menu'] a[href], [class*='categor'] a[href]").each((_, a) => {
    try {
      const u = new URL($(a).attr("href"), base);
      u.hash = "";
      if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, "") !== hote || u.pathname === "/" || u.pathname === racine) return;
      if (!HORS_RAYON.test(decodeURIComponent(u.href.slice(u.origin.length)))) out.add(u.href);
    } catch {
      /* lien illisible */
    }
  });
  return [...out];
}
/** Pages légales, les plus parlantes d'abord. */
export function liensLegaux(html, base) {
  const $ = cheerio.load(html);
  const hote = new URL(base).hostname.replace(/^www\./, "");
  const rang = [/mention|legal|juridique/i, /cgv|cgu|condition|terms/i, /propos|about|qui-sommes|notre-histoire/i, /contact/i];
  const vus = new Map();
  $("a[href]").each((_, a) => {
    try {
      const u = new URL($(a).attr("href"), base);
      u.hash = "";
      if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, "") !== hote || /\.pdf$|suivi|compte|login|panier/i.test(u.pathname)) return;
      const cle = `${decodeURIComponent(u.pathname)} ${net($(a).text()).slice(0, 50)}`;
      const r = rang.findIndex((re) => re.test(cle));
      if (r >= 0 && !vus.has(u.href)) vus.set(u.href, r);
    } catch {
      /* lien illisible */
    }
  });
  const tries = [...vus].sort((a, b) => a[1] - b[1]);
  // Un lien par genre d'abord, puis les autres.
  const premiers = rang.map((_, r) => tries.find((x) => x[1] === r)).filter(Boolean);
  return [...premiers, ...tries.filter((x) => !premiers.includes(x))].map((x) => x[0]);
}

// ---------- produits exclus ----------
/** Mentions qui font écarter un produit de l'audit (contrefaçon probable). */
export const MENTION_COPIE = /inspir[ée]|\btype\b(?!\s*[-:]?\s*(?:c\b|usb|a\b|b\b))|g[ée]n[ée]rique|\bcopie\b|r[ée]plique|\bdupe\b|high copy|master copy|\b1:1\b|testeu?r\b/i;
const CONDITION = /avec (?:le |votre )?code\b[^.]{0,40}|code (?:promo|de r[ée]duction)\s*:\s*\w+|(?:prix|tarif|offre|remise) (?:membre|club|abonn[ée]|fid[ée]lit[ée]|carte)[^.]{0,30}|r[ée]serv[ée]e?s? aux (?:membres|abonn[ée]s|clients|professionnels|entreprises)|avec (?:engagement|abonnement|forfait)/gi;
export const conditionsFiche = (html) => [...L.texteProduit(html).matchAll(CONDITION)].slice(0, 3).map((m) => m[0]);

// ---------- variantes et données structurées d'une fiche ----------
/** WooCommerce : null si aucune variante ; { lisible: false } si la fiche ne les publie pas toutes. */
export function variantesWoo(html) {
  const $ = cheerio.load(html);
  const f = $("form.variations_form").first();
  if (!f.length) return null;
  try {
    const l = JSON.parse(f.attr("data-product_variations") ?? "false");
    if (Array.isArray(l)) return { lisible: true, liste: l.map((v) => ({ id: v.variation_id, prix: v.display_price, barre: v.display_regular_price, stock: v.is_in_stock === true, attributs: Object.values(v.attributes ?? {}).join(" / ") })) };
  } catch {
    /* illisible */
  }
  return { lisible: false, liste: [] };
}
/** PrestaShop : déclinaison affichée, d'après data-product. */
export function produitPresta(html) {
  const $ = cheerio.load(html);
  const brut = $("[data-product]").toArray().map((e) => $(e).attr("data-product")).find((s) => /price_amount/.test(s ?? ""));
  if (!brut) return null;
  try {
    const p = JSON.parse(brut);
    const q = Number(p.quantity);
    return { prix: Number(p.price_amount) || null, barre: Number(p.price_without_reduction ?? p.regular_price_amount) || null, stock: p.availability === "unavailable" ? false : q > 0 ? true : p.available_for_order === false || p.available_for_order === 0 ? false : null, declinaison: Number(p.id_product_attribute) > 0, attributs: Object.values(p.attributes ?? {}).map((a) => a?.name).filter(Boolean).join(" / "), etat: p.condition?.type ?? p.condition ?? null };
  } catch {
    return null;
  }
}
/** Shopify : variante `id` dans les données de la fiche (JSON du thème, en centimes). */
export function varianteShopify(html, id) {
  if (!id) return null;
  for (const m of html.matchAll(new RegExp(`"id":\\s*"?${id}"?[,}]`, "g"))) {
    const bloc = html.slice(m.index, m.index + 2500).split(/(?<=.)\{"id":/)[0];
    const lu = (k) => new RegExp(`"${k}":\\s*(true|false|null|"?[\\d.]+"?)`).exec(bloc)?.[1]?.replace(/"/g, "") ?? null;
    const dispo = lu("available");
    const prix = lu("price");
    if (dispo === null || prix === null) continue;
    const enDh = (v) => (v === null || v === "null" ? null : /\./.test(v) ? Number(v) : Number(v) / 100);
    return { prix: enDh(prix), barre: enDh(lu("compare_at_price")), stock: dispo === "true" };
  }
  return null;
}
const SEL_ACHAT = "button[name='add'],button[class*='add-to-cart'],button[class*='add_to_cart'],.single_add_to_cart_button,#product-addtocart-button,button[data-button-action='add-to-cart'],[id*='add-to-cart'],[id*='addtocart']";
const SEL_CHOIX = "form[action*='cart'] select, .product-variants select, .product-variants input[type=radio], .swatch-attribute, [data-role='swatch-options'], .super-attribute-select, variant-selects, variant-radios, [class*='size-select'], form [class*='swatch']";
/** Prix de la fiche écrits sans « DH » (thèmes Shopify) : montants des blocs de prix. */
const montantsBlocs = ($) => [...$("[class*='price']").map((_, e) => net($(e).text())).get().join(" ").matchAll(/\d{1,3}(?:[ .,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g)].map((m) => A.parseMontant(m[0]));
/** Stock de la variante `id` d'après les offres JSON-LD (« …?variant=ID ») ; l'offre unique de la page sinon ; null si inconnu. */
export function stockOffres(html, id) {
  const offres = [...html.matchAll(/"availability"\s*:\s*"([^"]+)"/g)].map((m) => ({ dispo: /InStock|LimitedAvailability/i.test(m[1]), id: [...html.slice(Math.max(0, m.index - 250), m.index).matchAll(/variant=(\d+)/g)].at(-1)?.[1] ?? null, prix: Number(/"price"\s*:\s*"?([\d.]+)/.exec(html.slice(m.index, m.index + 200))?.[1]) || null }));
  const sienne = id ? offres.find((o) => o.id === String(id)) : null;
  return sienne ? { stock: sienne.dispo, prix: sienne.prix, variante: true } : offres.length === 1 ? { stock: offres[0].dispo, prix: offres[0].prix, variante: false } : null;
}
/** Cartes PrestaShop « 530,00 MAD — À l'origine : 1 060,00 MAD » : le premier montant est le prix, le second le prix barré. */
export function cartesOrigine(html, base) {
  const $ = cheerio.load(html);
  const out = [];
  $(".product-miniature").each((_, e) => {
    const zone = $(e).find(".product-description").length ? $(e).find(".product-description") : $(e);
    const t = net(zone.text());
    if (!/[àa] l['’]origine/i.test(t)) return;
    const m = A.montantsTexte(t);
    const a = $(e).find(".product-title a[href], a.product-thumbnail[href]").first();
    if (m.length < 2 || m[1] <= m[0] || !a.length) return;
    const src = $(e).find("img").attr("src");
    out.push({ titre: net($(e).find(".product-title").text()) || net(a.text()), prix: m[0], barre: m[1], lien: new URL(a.attr("href"), base).href.split("#")[0], image: src ? new URL(src, base).href : null, rayon: "", sku: null, ean: null, marque: null, disponible: null });
  });
  return out;
}

/** Cartes d'un thème précis, lues par les sélecteurs de la source ({ el, titre, lien, prix, barre, epuise }). */
export function cartesChoisies(html, base, c) {
  const $ = cheerio.load(html);
  const out = new Map();
  const montant = (z, sel) => {
    const e = z.find(sel).first();
    const brut = Number(e.attr("data-price-amount"));
    return brut > 0 ? Math.round(brut) : e.length ? (A.montantsTexte(net(e.text()))[0] ?? A.parseMontant(net(e.text()))) : null;
  };
  $(c.el).each((_, el) => {
    const z = $(el);
    const a = c.lien === "soi" ? z : z.find(c.lien).first();
    const href = a.attr("href");
    const titre = net(z.find(c.titre).first().text());
    const prix = montant(z, c.prix);
    if (!href || titre.length < 4 || !(prix > 0)) return;
    const lien = new URL(href, base).href.split("#")[0];
    if (out.has(lien)) return;
    const barre = montant(z, c.barre);
    const img = z.find("img").first();
    const src = img.attr("data-src") || img.attr("src") || null;
    out.set(lien, { titre, prix, barre: barre > prix ? barre : null, lien, image: src && !src.startsWith("data:") ? new URL(src, base).href : null, rayon: "", sku: null, ean: null, marque: null, disponible: /\boutofstock\b/.test(z.attr("class") ?? "") ? false : /\binstock\b/.test(z.attr("class") ?? "") ? true : /rupture|[ée]puis[ée]|out of stock|indisponible/i.test(net(z.text())) ? false : null });
  });
  return [...out.values()];
}

/**
 * Fiche contrôlée. Juste si : lue ; prix retrouvé (donnée structurée d'abord, sinon texte) ; prix barré visible ; en
 * stock ; photo ; ni occasion ni reconditionné ; aucun code, carte ou abonnement ; variante retrouvée avec son prix
 * et son stock quand le produit a des tailles ou coloris. Sinon `raison` dit le premier défaut.
 */
export function controlerFiche(page, d) {
  if (page.statut !== 200 || !page.corps) return { lien: d.lien, juste: false, raison: `fiche non lue (${page.erreur ?? page.statut})` };
  const html = page.corps;
  const $ = cheerio.load(html);
  const ld = A.jsonLdProduits(html).map(A.lireLd);
  const metas = $("[data-price-type='finalPrice'][data-price-amount]").slice(0, 1).map((_, m) => Math.round(Number($(m).attr("data-price-amount")) * 100) / 100).get().concat($("meta[property='product:price:amount'],meta[property='og:price:amount'],[itemprop='price'][content]").map((_, m) => A.parseMontant($(m).attr("content"))).get());
  const visibles = montantsAffiches(html);
  const presta = produitPresta(html);
  const woo = variantesWoo(html);
  const shop = varianteShopify(html, d.varianteId);
  const offreLd = stockOffres(html, d.varianteId);
  const vWoo = woo?.liste.filter((v) => egal(v.prix, d.prix) && egal(v.barre, d.barre)) ?? [];
  const structures = [...(ld[0]?.prix ?? []), ...metas, ...(presta?.prix ? [presta.prix] : []), ...(shop?.prix ? [shop.prix] : []), ...vWoo.map((v) => v.prix)];
  const promo = structures.length ? structures.some((n) => egal(n, d.prix)) : visibles.some((n) => egal(n, d.prix));
  const barre = visibles.some((n) => egal(n, d.barre)) || egal(presta?.barre, d.barre) || egal(shop?.barre, d.barre) || vWoo.length > 0 || montantsBlocs($).some((n) => egal(n, d.barre));
  const rupture = L.texteRupture(html);
  const bouton = $(SEL_ACHAT).filter((_, b) => !$(b).is("[disabled], .disabled")).length > 0;
  // PrestaShop : la page affiche une déclinaison précise (« 1021-49238-… »), son JSON-LD en donne le prix et le stock.
  const declinaisonLue = /\/\d+-\d+-[^/]+\.html/.test(d.lien ?? "") && typeof ld[0]?.disponible === "boolean" && ld[0].prix.some((n) => egal(n, d.prix));
  const variante = vWoo.find((v) => v.stock) ?? vWoo[0] ?? (shop ? { ...shop, attributs: d.varianteNom ?? "" } : presta?.declinaison ? presta : offreLd?.variante && egal(offreLd.prix, d.prix) ? { ...offreLd, barre: d.barre, attributs: d.varianteNom ?? "" } : declinaisonLue ? { prix: d.prix, barre: d.barre, stock: ld[0].disponible, attributs: "déclinaison affichée" } : null);
  const simple = /product-type-simple/.test($("div.product").first().attr("class") ?? "");
  const aVariantes = !simple && (woo !== null || (d.nbVariantes ?? 0) > 1 || presta?.declinaison === true || $(SEL_CHOIX).filter((_, e) => !$(e).closest(".product-miniature").length).length > 0);
  const lues = [variante?.stock, presta?.stock, offreLd?.stock, ld[0]?.disponible].filter((s) => s === true || s === false);
  const enStock = /(?<!\bplus )(?<!\bpas )\ben stock\b|exp[ée]dition imm[ée]diate|produit disponible/i.exec(L.texteProduit(html))?.[0] ?? null;
  const stock = lues.length ? lues[0] : rupture ? false : bouton || enStock ? true : null;
  const photo = $("meta[property='og:image']").attr("content") || $(".woocommerce-product-gallery img, .product-cover img, .product img, .product-media img").first().attr("src") || d.image || null;
  const etat = L.mentionsEtat(html);
  const conditions = conditionsFiche(html);
  const h1 = net($("h1").first().text());
  const raison = !promo ? "prix absent ou différent sur la fiche"
    : !barre ? "prix barré absent de la fiche"
    : stock === false ? "épuisé"
    : stock === null ? "stock illisible"
    : !photo ? "photo absente"
    : etat.length || (presta?.etat && !/^new$/i.test(presta.etat)) ? "mention d'état (occasion ou reconditionné) à relire"
    : conditions.length ? "prix sous condition à relire"
    : aVariantes && !variante ? "variante non lue"
    : null;
  return { lien: d.lien, titre: d.titre, h1: h1.slice(0, 120), prix: d.prix, barre: d.barre, prixStructure: [...new Set(structures)].slice(0, 4), stock, preuveStock: lues.length ? "donnée de la fiche" : rupture ? `texte : ${rupture}` : bouton ? "bouton d'achat actif" : enStock ? `texte : ${enStock}` : null, photo, variante: variante ? { attributs: variante.attributs ?? "", prix: variante.prix, barre: variante.barre, stock: variante.stock } : null, aVariantes, etat, conditions, ean: ld[0]?.ean ?? null, devise: ld[0]?.devise ?? null, vendeur: net($("[class*='seller'],[class*='vendor']").first().text()).slice(0, 60) || null, juste: raison === null, raison };
}

// ---------- fausses promotions ----------
export function indicesFaussePromo(promos, part) {
  const remises = promos.map((p) => Math.round((1 - p.prix / p.barre) * 100));
  const t = remises.reduce((m, r) => m.set(r, (m.get(r) ?? 0) + 1), new Map());
  const [mode, n] = [...t].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return { partEnPromotion: part, alertePart: part !== null && part > 0.5, remiseLaPlusFrequente: mode, partMemeRemise: remises.length ? n / remises.length : null, alerteIdentiques: remises.length >= 10 && n / remises.length > 0.9 };
}
