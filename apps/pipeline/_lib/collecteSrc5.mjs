// ============================================================
// FIDWASTAFID — Lecture des dix sources SRC-5 (CONTRAT-V1 §3, 52ᵉ amendement)
//
// Quatre méthodes, toutes en fonctions pures (aucun réseau) : Shopify (/products.json), WooCommerce
// (Store API), PrestaShop (cartes d'une page de promotions) et Yves Rocher (microdonnées). Chaque
// parseur rend { deals, rejets, releves } au format des autres scrapers ; SEUIL-1, prix barré gonflé,
// alcool et porc, plafond de 100 et déduplication sont appliqués par insert-deals.mjs, point de
// passage commun (jamais ici). Un produit épuisé à la source garde `disponible: false` : insert-deals
// le rejette avec le motif « epuise ».
// Jamais de prix deviné : sans deux prix cohérents, pas de deal.
// ============================================================

import * as cheerio from "cheerio";
import { mapCategorie } from "./categoriser.mjs";
import { SEPARATEUR_ORIGINES } from "./categories-origine.mjs";
import { prixDepuisCentimes, dateFinDepuisISO } from "./wooStoreApi.mjs";
import { decoderEntitesHtml } from "../entites-html.mjs";
import { categorieParRayon } from "./sourcesSrc6.mjs";
import { termeNonNeuf } from "./produitNeuf.mjs";
import { listeToutesTaxes } from "./lecteursProduit.mjs";
import { MOTIF_HORS_TAXE } from "@fidwastafid/ingestion/lib/prixTtc.mjs";

const positif = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** « 1 880,00 MAD », « 1 499,00 Dh », « 89.00 Dh » → nombre ; tout autre texte → null. */
export function parsePrix(texte) {
  if (!texte) return null;
  let s = String(texte).replace(/[^\d,.]/g, "");
  if (!/\d/.test(s)) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return positif(s);
}

/** Catégorie Fidwastafid : mots-clés du titre, table d'origine CLS-1, repli sur la catégorie du site mono-domaine. */
export function categoriser(source, cfg, titre, origines) {
  // Lot SRC-6 : règle propre à l'enseigne d'après ses rayons ; sans rayon connu, règles communes puis « Autre », visible.
  if (cfg.rayons) return categorieParRayon(cfg, origines) ?? mapCategorie("", titre, origines.join(" "), { source, origines });
  const rayon = origines.join(" ");
  const c = mapCategorie("", titre, rayon, { source, origines });
  // OFFRES-1 : un magasin de meubles ne vend ni télévision ni console de jeux (« CONSOLE », « COSMO-TV »).
  if (c === "High-Tech" && cfg.categorieDefaut === "Maison" && MEUBLE_NOMME_TV.test(titre.toLowerCase())) return cfg.categorieDefaut;
  return c === "Autre" ? cfg.categorieDefaut : c;
}

const MEUBLE_NOMME_TV = /(?<!\p{L})(?:console|tv)(?!\p{L})/u;

// ---------- Shopify ----------

/** Variante disponible ET remisée la moins chère, sinon la remisée la moins chère, sinon null. */
function varianteRemisee(variantes, disponible) {
  const candidates = (variantes || []).filter((v) => {
    if (disponible !== undefined && (v?.available === true) !== disponible) return false;
    const prix = positif(v?.price);
    const compare = positif(v?.compare_at_price);
    return prix !== null && compare !== null && compare > prix;
  });
  if (candidates.length === 0) return null;
  return candidates.reduce((a, b) => (positif(a.price) <= positif(b.price) ? a : b));
}

/** products.json → { deals, rejets, releves }. Fonction pure. */
export function parseShopify(payload, source, cfg) {
  const deals = [];
  const rejets = [];
  const releves = [];
  for (const produit of payload?.products || []) {
    const titre = decoderEntitesHtml(String(produit?.title || "").replace(/\s+/g, " ").trim());
    if (titre.length < 3) {
      rejets.push({ nom: produit?.handle || "(sans titre)", raison: "titre absent ou trop court" });
      continue;
    }
    if (!produit.handle) {
      rejets.push({ nom: titre, raison: "handle absent — lien produit non constructible" });
      continue;
    }
    const lien = `https://${cfg.domaine}/products/${produit.handle}`;
    const origines = [produit.product_type].map((o) => String(o ?? "").trim()).filter(Boolean);
    const categorie = categoriser(source, cfg, titre, origines);
    const photo = produit.images?.[0]?.src || null;

    // Épuisé : aucune variante disponible (available=false sur toutes). Motif « epuise » à l'insertion.
    const disponibles = (produit.variants || []).filter((v) => v?.available === true && positif(v?.price) !== null);
    const epuise = disponibles.length === 0;
    const variante = epuise ? varianteRemisee(produit.variants) : varianteRemisee(produit.variants, true);

    // Relevés : un par prix distinct des variantes disponibles (épuisé : le prix de la variante retenue).
    const representante =
      variante ?? disponibles.reduce((a, b) => (a && positif(a.price) <= positif(b.price) ? a : b), null);
    const sources = epuise ? (variante ? [variante] : []) : disponibles;
    const vus = new Set();
    for (const v of sources) {
      const prix = positif(v.price);
      if (vus.has(prix)) continue;
      vus.add(prix);
      releves.push({
        titre,
        prix,
        prixNormal: positif(v.compare_at_price),
        lien,
        dateFin: null,
        photoUrl: photo,
        principal: representante !== null && prix === positif(representante.price),
        categorie,
        origine: origines.join(SEPARATEUR_ORIGINES) || null,
        sku: v.sku || null,
        ean: v.barcode || null,
        marque: produit.vendor || null,
        disponible: !epuise,
      });
    }

    if (!variante) {
      rejets.push({ nom: titre, raison: epuise ? "epuise" : "aucune variante disponible ET remisée" });
      continue;
    }
    const prixPromo = positif(variante.price);
    const prixNormal = positif(variante.compare_at_price);
    deals.push({
      titre,
      prix_promo: prixPromo,
      prix_normal: prixNormal,
      categorie,
      rayon: origines.join(SEPARATEUR_ORIGINES) || null,
      description: null,
      photo_url: photo,
      lien,
      date_fin: null, // Shopify n'expose aucune date de fin de promotion
      disponible: !epuise,
    });
    if (epuise) rejets.push({ nom: titre, raison: "epuise" });
  }
  // Les épuisés sont dans `deals` (insert-deals les écarte, motif « epuise », journalisé) : retirés des rejets du scraper.
  return { deals, rejets: rejets.filter((r) => r.raison !== "epuise" || !deals.some((d) => d.titre === r.nom)), releves };
}

// ---------- WooCommerce Store API ----------

/** Réponse de /wp-json/wc/store/v1/products?on_sale=true → { deals, rejets, releves, dateFinManquante }. */
export function parseWoo(produits, source, cfg) {
  const deals = [];
  const rejets = [];
  const releves = [];
  let dateFinManquante = 0;
  for (const p of produits || []) {
    const titre = decoderEntitesHtml(String(p?.name || "").replace(/\s+/g, " ").trim());
    if (titre.length < 3) {
      rejets.push({ nom: p?.slug || "(sans titre)", raison: "titre absent ou trop court" });
      continue;
    }
    const origines = (p?.categories || []).map((c) => decoderEntitesHtml(c?.name || "").trim()).filter((n) => n && n !== ".");
    const categorie = categoriser(source, cfg, titre, origines);
    // 69ᵉ amendement : prix, prix barré et stock d'une même variante. La liste rend le plus petit prix et le plus petit prix
    // barré, parfois de deux variantes différentes : la fiche tranche, ou l'offre est laissée. Aucun relevé de prix ici.
    if (p?.type === "variable" && cfg.variantes === "fiche") {
      if (!p?.permalink) rejets.push({ nom: titre, raison: "permalink absent — lien produit non constructible" });
      else {
        const prix = prixDepuisCentimes(p?.prices?.price, p?.prices?.currency_minor_unit);
        deals.push({ titre, prix_promo: prix, prix_normal: null, categorie, rayon: origines.join(SEPARATEUR_ORIGINES) || null, description: null, photo_url: p?.images?.[0]?.src || null, lien: p.permalink, date_fin: dateFinDepuisISO(p?.date_on_sale_to), disponible: p?.is_in_stock === false ? false : null, a_variantes: true });
      }
      continue;
    }
    if (p?.type === "variable" && cfg.variantes === "uniformes" && !/<del\b/i.test(p?.price_html ?? "")) {
      rejets.push({ nom: titre, raison: "prix ou prix barré différents d'une variante à l'autre" });
      continue;
    }
    const unite = p?.prices?.currency_minor_unit;
    const prixPromo = prixDepuisCentimes(p?.prices?.sale_price, unite);
    const prixNormal = prixDepuisCentimes(p?.prices?.regular_price, unite);
    const disponible = typeof p?.is_in_stock === "boolean" ? p.is_in_stock : null;
    if (prixPromo !== null && prixPromo > 0) {
      releves.push({
        titre,
        prix: prixPromo,
        prixNormal,
        lien: p?.permalink || null,
        dateFin: dateFinDepuisISO(p?.date_on_sale_to),
        photoUrl: p?.images?.[0]?.src || null,
        categorie,
        origine: origines.join(SEPARATEUR_ORIGINES) || null,
        sku: p?.sku || null,
        marque: p?.brands?.[0]?.name || null,
        disponible,
      });
    }
    if (prixPromo === null || prixPromo <= 0) {
      rejets.push({ nom: titre, raison: "prix promo (sale_price) absent ou non numérique" });
      continue;
    }
    if (prixNormal === null || prixNormal <= 0) {
      rejets.push({ nom: titre, raison: "prix normal (regular_price) absent ou non numérique" });
      continue;
    }
    if (prixNormal <= prixPromo) {
      rejets.push({ nom: titre, raison: `prix incohérent (normal ${prixNormal} <= promo ${prixPromo})` });
      continue;
    }
    if (!p?.permalink) {
      rejets.push({ nom: titre, raison: "permalink absent — lien produit non constructible" });
      continue;
    }
    const dateFin = dateFinDepuisISO(p?.date_on_sale_to);
    if (dateFin === null) dateFinManquante++;
    deals.push({
      titre,
      prix_promo: prixPromo,
      prix_normal: prixNormal,
      categorie,
      rayon: origines.join(SEPARATEUR_ORIGINES) || null,
      description: null,
      photo_url: p?.images?.[0]?.src || null,
      lien: p.permalink,
      date_fin: dateFin,
      disponible,
    });
  }
  return { deals, rejets, releves, dateFinManquante };
}

// ---------- HTML : JSON-LD, PrestaShop, Yves Rocher ----------

/** PrestaShop 1.6 : textes de disponibilité qui ne veulent pas dire « en stock » (précommande comprise). */
export const RUPTURE_PRESTA16 = /rupture|pr[ée]command|plus en stock|indisponible|[ée]puis[ée]/i;

const sansAncre = (url) => String(url ?? "").split("#")[0];
const cleLien = (url) => {
  try {
    const u = new URL(sansAncre(url));
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
};

/** Produits des données structurées JSON-LD d'une page, indexés par lien : { nom, prix, disponible, image }. */
export function produitsJsonLd(html) {
  const index = new Map();
  for (const [, bloc] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let donnees;
    try {
      donnees = JSON.parse(bloc);
    } catch {
      continue;
    }
    const noeuds = [donnees].flat().flatMap((n) => [n, ...(n?.["@graph"] ?? []), ...(n?.itemListElement ?? []).map((e) => e?.item ?? e)]);
    for (const n of noeuds) {
      if (n?.["@type"] !== "Product") continue;
      const offre = [n.offers].flat()[0];
      const cle = cleLien(n.url ?? offre?.url);
      if (!cle || !offre) continue;
      index.set(cle, {
        nom: n.name ?? null,
        prix: positif(offre.price ?? [offre.priceSpecification].flat()[0]?.price),
        disponible: typeof offre.availability === "string" ? /InStock$/.test(offre.availability) : null,
        image: [n.image].flat()[0] ?? null,
      });
    }
  }
  return index;
}

/** « 1,199.00 MAD », « 1350.00 dhs » (point décimal, virgule des milliers) → nombre ; tout autre texte → null. */
export function parsePrixPoint(texte) {
  const m = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\d,.])/.exec(String(texte ?? "").replace(/\s+/g, " "));
  return m ? positif(`${m[1].replace(/,/g, "")}${m[2] ?? ""}`) : null;
}

/** Plus grande image d'un `srcset`, sans les images de remplacement (`data:`). */
const plusGrande = (srcset) =>
  String(srcset ?? "")
    .split(/,\s+/)
    .map((s) => /^(https?:\S+)\s+(\d+)w$/.exec(s.trim()))
    .filter(Boolean)
    .sort((a, b) => Number(b[2]) - Number(a[2]))[0]?.[1] ?? null;

/**
 * Liste WooCommerce en HTML (Skechers, King Jouet : pas de Store API) → { deals, rejets, releves, lus, suivante }.
 * `<del>` et `<ins>` : WooCommerce ne les affiche pour un produit à variantes que si toutes ont le même prix et le même prix
 * barré ; une fourchette n'en porte pas, elle est donc laissée (69ᵉ amendement).
 */
export function parseWooHtml(html, source, cfg, urlPage) {
  const $ = cheerio.load(html);
  const deals = [];
  const rejets = [];
  const releves = [];
  const vus = new Set();
  let lus = 0;
  $("li.product").each((_, el) => {
    const c = $(el);
    const href = c.find(cfg.carte.lien).first().attr("href") ?? "";
    const lien = href ? new URL(sansAncre(href), urlPage).href : null;
    const a = c.find(cfg.carte.titre).first().text() || c.find(cfg.carte.lien).first().attr("aria-label") || "";
    const titre = decoderEntitesHtml(a.replace(/\s+/g, " ").trim());
    if (lien && vus.has(lien)) return;
    lus++;
    // « __trashed » : fiche mise à la corbeille par le site, encore présente dans une liste.
    if (!lien || titre.length < 3 || new URL(lien).hostname.replace(/^www\./, "") !== cfg.domaine || /__trashed/.test(lien)) {
      rejets.push({ nom: titre || "(sans nom)", raison: "nom ou lien introuvable" });
      return;
    }
    vus.add(lien);
    const barre = parsePrixPoint(c.find(".price del").first().text());
    const remise = parsePrixPoint(c.find(".price ins").first().text());
    const prix = remise ?? (c.find(".price .amount").length === 1 ? parsePrixPoint(c.find(".price .amount").first().text()) : null);
    const disponible = c.hasClass("outofstock") ? false : c.hasClass("instock") && !cfg.stockSurFiche ? true : null;
    const chemin = new URL(lien).pathname.split("/").filter(Boolean).slice(1, -1).reverse().map((s) => decoderSegment(s).replace(/-/g, " "));
    const gammes = [...String(c.attr("class")).matchAll(/product_cat-([\w-]+)/g)].map((m) => m[1].replace(/-/g, " "));
    const origines = chemin.length > 0 ? chemin : gammes;
    const categorie = categoriser(source, cfg, titre, origines);
    const img = c.find("img").last();
    const photo = plusGrande(img.attr("data-srcset")) ?? plusGrande(img.attr("srcset")) ?? img.attr("data-orig-src") ?? img.attr("src") ?? null;
    const photoUrl = photo && !photo.startsWith("data:") ? new URL(photo, urlPage).href : null;
    const origine = origines.join(SEPARATEUR_ORIGINES) || null;
    const sku = c.find("[data-product_sku]").first().attr("data-product_sku") || null;
    if (prix !== null) releves.push({ titre, prix, prixNormal: barre, lien, dateFin: null, photoUrl, categorie, origine, sku, disponible });
    if (remise === null || barre === null) {
      rejets.push({ nom: titre, raison: `non remisé (promo=${remise ?? "?"}, normal=${barre ?? "?"})`, silencieux: true });
      return;
    }
    if (barre <= remise) {
      rejets.push({ nom: titre, raison: `prix incohérent (normal ${barre} <= promo ${remise})` });
      return;
    }
    deals.push({ titre, prix_promo: remise, prix_normal: barre, categorie, rayon: origine, description: null, photo_url: photoUrl, lien, date_fin: null, disponible });
  });
  const suivante = $("link[rel=next]").attr("href") || $("a.next").first().attr("href") || null;
  return { deals, rejets, releves, lus, suivante: suivante ? new URL(suivante, urlPage).href : null };
}

/**
 * Puma (PrestaShop, thème de la marque) : à l'inverse du thème standard, `.price` porte « À l'origine : 850,00 MAD », donc
 * le prix BARRÉ, et `.regular-price` le prix courant. Le lien d'une carte contient le numéro d'une taille, qui change avec
 * le stock : il est ramené à l'adresse du produit, que le site utilise aussi. Le stock n'est jamais dans la liste.
 */
export function parsePuma(html, source, cfg, urlPage) {
  const $ = cheerio.load(html);
  const deals = [];
  const rejets = [];
  const releves = [];
  const vus = new Set();
  let lus = 0;
  $(".js-product-miniature").each((_, el) => {
    const c = $(el);
    const href = sansAncre(c.find("a.product-thumbnail").first().attr("href") ?? "");
    const attribut = c.attr("data-id-product-attribute") ?? "";
    const lien = href ? new URL(attribut ? href.replace(`-${attribut}-`, "-") : href, urlPage).href : null;
    const titre = decoderEntitesHtml(c.find(".product-title").first().text().replace(/\s+/g, " ").trim());
    if (lien && vus.has(lien)) return;
    lus++;
    if (!lien || titre.length < 3) {
      rejets.push({ nom: titre || "(sans nom)", raison: "nom ou lien introuvable" });
      return;
    }
    vus.add(lien);
    const affiche = c.find(".price").first().text();
    const barre = /origine/i.test(affiche) ? parsePrix(affiche) : null;
    const prix = parsePrix(barre === null ? affiche : c.find(".regular-price").first().text());
    const origines = origineDepuisLien(lien, true);
    const categorie = categoriser(source, cfg, titre, origines);
    const img = c.find("a.product-thumbnail img").first();
    const photo = img.attr("data-full-size-image-url") || img.attr("src") || null;
    const origine = origines.join(SEPARATEUR_ORIGINES) || null;
    if (prix !== null) releves.push({ titre, prix, prixNormal: barre, lien, dateFin: null, photoUrl: photo, categorie, origine, marque: "Puma", disponible: null });
    if (prix === null || barre === null) {
      rejets.push({ nom: titre, raison: `non remisé (promo=${prix ?? "?"}, normal=${barre ?? "?"})`, silencieux: true });
      return;
    }
    if (barre <= prix) {
      rejets.push({ nom: titre, raison: `prix incohérent (normal ${barre} <= promo ${prix})` });
      return;
    }
    deals.push({ titre, prix_promo: prix, prix_normal: barre, categorie, rayon: origine, description: null, photo_url: photo, lien, date_fin: null, disponible: null });
  });
  const suivante = $("link[rel=next]").attr("href") || $("a[rel=next]").first().attr("href") || null;
  return { deals, rejets, releves, lus, suivante: suivante ? new URL(suivante, urlPage).href : null };
}

const SELECTEURS_PROMO = [".product-price-and-shipping .price-sale", ".product-price-and-shipping .price", ".product-price-and-shipping .product-price", ".price"];

/** Carte PrestaShop (.js-product-miniature) → lecture brute. */
function lireCartePresta($, carte, base) {
  const c = $(carte);
  const lien = sansAncre(c.find("a.product-thumbnail").first().attr("href") || c.find(".product-title a, .product_name a").first().attr("href") || "");
  const titre = decoderEntitesHtml(
    (c.find(".product-title a, .product_name a, h2 a, h3 a").first().text() || c.find("img").first().attr("alt") || "").replace(/\s+/g, " ").trim()
  );
  let prix = null;
  for (const sel of SELECTEURS_PROMO) {
    prix = parsePrix(c.find(sel).first().text());
    if (prix !== null) break;
  }
  const barre = parsePrix(c.find(".regular-price").first().text());
  const indisponible =
    c.find(".out_of_stock, .out-of-stock, .product-unavailable, .product-flag.out_of_stock").length > 0 ||
    /rupture|épuisé|epuise/i.test(c.find(".product-flags").text());
  const img = c.find("img[data-src], img[src]").first();
  const photo = img.attr("data-full-size-image-url") || img.attr("data-src") || img.attr("src") || null;
  return { lien: lien ? new URL(lien, base).href : null, titre, prix, barre, indisponible, photo: photo && !photo.startsWith("data:") ? new URL(photo, base).href : null };
}

const decoderSegment = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Rayon d'une fiche PrestaShop : segment de catégorie du lien (/<categorie>/<id>-<slug>.html). */
const origineDepuisLien = (lien, decoder = false) => {
  const seg = new URL(lien).pathname.split("/").filter(Boolean).map((s) => (decoder ? decoderSegment(s) : s));
  return seg.length >= 2 ? [seg[seg.length - 2].replace(/-+$/, "").replace(/-/g, " ")].filter((s) => !/^(fr|ar|en)$/.test(s)) : [];
};

/**
 * Page de liste PrestaShop → { deals, rejets, releves, suivante }. Ordre de lecture : JSON-LD Product de la
 * page d'abord (prix, disponibilité), sélecteurs en repli ; le prix barré vient toujours du sélecteur
 * `.regular-price` (les données structurées ne le portent pas).
 */
export function parsePrestashop(html, source, cfg, urlPage) {
  const $ = cheerio.load(html);
  const ld = produitsJsonLd(html);
  const deals = [];
  const rejets = [];
  const releves = [];
  const vus = new Set();
  let lus = 0;
  $(".js-product-miniature").each((_, el) => {
    const l = lireCartePresta($, el, urlPage);
    lus++;
    if (!l.lien || l.titre.length < 3) {
      rejets.push({ nom: l.titre || "(sans nom)", raison: "nom ou lien introuvable" });
      return;
    }
    if (vus.has(l.lien)) return;
    vus.add(l.lien);
    const structure = ld.get(cleLien(l.lien));
    const prix = structure?.prix ?? l.prix;
    const disponible = structure?.disponible === false || l.indisponible ? false : (structure?.disponible ?? null);
    const origines = origineDepuisLien(l.lien, Boolean(cfg.rayons));
    const categorie = categoriser(source, cfg, l.titre, origines);
    // 65ᵉ amendement : l'état lu dans la description affichée sur la carte (jamais recopiée).
    const etat = cfg.rayons ? termeNonNeuf({ textes: [$(el).find(".product-desc").first().text()], categorie }) : null;
    if (prix !== null) {
      releves.push({ titre: l.titre, prix, prixNormal: l.barre, lien: l.lien, dateFin: null, photoUrl: l.photo, categorie, origine: origines.join(SEPARATEUR_ORIGINES) || null, disponible });
    }
    if (prix === null || l.barre === null) {
      rejets.push({ nom: l.titre, raison: `non remisé (promo=${prix ?? "?"}, normal=${l.barre ?? "?"})`, silencieux: true });
      return;
    }
    if (l.barre <= prix) {
      rejets.push({ nom: l.titre, raison: `prix incohérent (normal ${l.barre} <= promo ${prix})` });
      return;
    }
    deals.push({ titre: l.titre, prix_promo: prix, prix_normal: l.barre, categorie, rayon: origines.join(SEPARATEUR_ORIGINES) || null, description: null, photo_url: l.photo, lien: l.lien, date_fin: null, disponible, ...(etat ? { etat_affiche: etat } : {}) });
  });
  const suivante = $("link[rel=next]").attr("href") || $("a.next, a[rel=next]").first().attr("href") || null;
  const suite = suivante ? new URL(suivante, urlPage).href : null;
  // 81ᵉ amendement : sans preuve de prix toutes taxes comprises, rien ne sort de la page, ni offre ni relevé de prix.
  if (cfg.prixTtcExige && lus > 0 && !listeToutesTaxes(html, releves.map((r) => r.prixNormal ?? r.prix))) {
    return { deals: [], rejets: Array.from({ length: lus }, () => ({ nom: source, raison: MOTIF_HORS_TAXE })), releves: [], lus, suivante: suite, horsTaxe: lus };
  }
  return { deals, rejets, releves, lus, suivante: suite };
}

/**
 * PrestaShop 1.6 (Le Mobilier) → { deals, rejets, releves, lus }. Deux présentations sur la même page : les cartes
 * principales (`.product-container`, stock en microdonnée) et le bloc des promotions (`li` avec `.old-price`), qui les
 * porte toutes mais SANS stock : `disponible` reste null, la fiche tranche (65ᵉ amendement).
 */
export function parsePresta16(html, source, cfg, urlPage) {
  const $ = cheerio.load(html);
  const deals = [];
  const rejets = [];
  const releves = [];
  const vus = new Set();
  let lus = 0;
  const cartes = [...$(".product-container").get(), ...$("ul.products > li").filter((_, e) => $(e).find(".old-price").length > 0).get()];
  for (const el of cartes) {
    const c = $(el);
    const a = c.find("a.product-name").first();
    const href = sansAncre(a.attr("href") ?? "");
    const lien = href ? new URL(href, urlPage).href : null;
    // Titre complet dans l'attribut : le texte de la carte est coupé (« … »).
    const titre = decoderEntitesHtml(String(a.attr("title") || a.text() || "").replace(/\s+/g, " ").trim());
    if (lien && vus.has(lien)) continue;
    lus++;
    if (!lien || titre.length < 3) {
      rejets.push({ nom: titre || "(sans nom)", raison: "nom ou lien introuvable" });
      continue;
    }
    vus.add(lien);
    const prix = parsePrix(c.find("[itemprop=price], .special-price").first().text());
    const barre = parsePrix(c.find(".old-price").first().text());
    const dispo = c.find("link[itemprop=availability]").attr("href") ?? "";
    const disponible = !dispo ? null : /InStock$/.test(dispo) && !RUPTURE_PRESTA16.test(c.find("[itemprop=offers]").first().text());
    const img = c.find("img").first();
    const src = img.attr("data-lmsrc") || img.attr("src") || "";
    // Même fichier, grand format : c'est celui que la fiche affiche.
    const photo = src && !src.startsWith("data:") ? new URL(src.replace(/-(?:small|home|medium)_default\//, "-large_default/"), urlPage).href : null;
    const origines = origineDepuisLien(lien, true);
    const categorie = categoriser(source, cfg, titre, origines);
    if (prix !== null) releves.push({ titre, prix, prixNormal: barre, lien, dateFin: null, photoUrl: photo, categorie, origine: origines.join(SEPARATEUR_ORIGINES) || null, disponible });
    if (prix === null || barre === null || barre <= prix) {
      rejets.push({ nom: titre, raison: `non remisé ou incohérent (promo=${prix ?? "?"}, normal=${barre ?? "?"})` });
      continue;
    }
    deals.push({ titre, prix_promo: prix, prix_normal: barre, categorie, rayon: origines.join(SEPARATEUR_ORIGINES) || null, description: null, photo_url: photo, lien, date_fin: null, disponible });
  }
  return { deals, rejets, releves, lus, suivante: null };
}

const PAGE_YVES_ROCHER = /^(\/[^/]+)\/page\/(\d+)(\/.*)?$/;
/** Une liste n'a jamais dépassé 25 pages (26/12/2026) : au-delà de 100, le numéro annoncé est faux. */
const MAX_SUITES_PAR_LISTE = 100;

/** Adresses des pages 2 à la dernière annoncée. Vide sur la page finale, sur une page 2 et plus, ou pour une autre liste. */
function pagesSuivantes(annoncees, urlPage) {
  const page = new URL(urlPage);
  const liens = annoncees.map((u) => ({ u, m: PAGE_YVES_ROCHER.exec(u.pathname) })).filter(({ u, m }) => m && u.host === page.host && m[1] === page.pathname);
  if (liens.length === 0) return [];
  const derniere = Math.min(Math.max(...liens.map(({ m }) => Number(m[2]))), MAX_SUITES_PAR_LISTE);
  const fin = liens[0].m[3] ?? "";
  return Array.from({ length: Math.max(derniere - 1, 0) }, (_, i) => `${page.origin}${page.pathname}/page/${i + 2}${fin}`);
}

/** « /fiche?s=26792 » et « /fiche » sont la même offre. */
const sansParametres = (u) => `${u.origin}${u.pathname}`;

/** Page Yves Rocher (cartes `.prod-tile`, microdonnées) → { deals, rejets, releves, lus, suites }. */
export function parseYvesRocher(html, source, cfg, urlPage) {
  const $ = cheerio.load(html);
  const deals = [];
  const rejets = [];
  const releves = [];
  const vus = new Set();
  let lus = 0;
  $(".prod-tile").each((_, el) => {
    const c = $(el);
    lus++;
    const titre = decoderEntitesHtml(c.find("[itemprop=name]").first().text().replace(/\s+/g, " ").trim());
    const lienBrut = c.find("meta[itemprop=url]").attr("content") || c.find("a[href]").first().attr("href") || "";
    const lien = lienBrut ? sansParametres(new URL(lienBrut, urlPage)) : null;
    if (!lien || titre.length < 3) {
      rejets.push({ nom: titre || "(sans nom)", raison: "nom ou lien introuvable" });
      return;
    }
    if (vus.has(lien)) return;
    vus.add(lien);
    const prix = positif(c.find(".price-container [itemprop=price]").attr("content"));
    const barre = positif(c.find(".price-container [itemprop=oldPrice]").attr("content")) ?? parsePrix(c.find(".price-container del").first().text());
    const dispo = c.find("link[itemprop=availability]").attr("href");
    const disponible = c.hasClass("unavailable") || c.find(".unavailable").length > 0 || /OutOfStock/.test(dispo ?? "") ? false : /InStock/.test(dispo ?? "") ? true : null;
    const origine = (c.find("meta[itemprop=category]").attr("content") || "").trim();
    const origines = origine ? [origine] : [];
    const rayonLu = categoriser(source, cfg, titre, origines);
    const categorie = cfg.rayonsImpossibles?.includes(rayonLu) ? cfg.categorieDefaut : rayonLu;
    const photo = c.find("meta[itemprop=image]").attr("content") || null;
    if (prix !== null) releves.push({ titre, prix, prixNormal: barre, lien, dateFin: null, photoUrl: photo, categorie, origine: origine || null, sku: c.find("meta[itemprop=sku]").first().attr("content") || null, disponible });
    if (prix === null || barre === null) {
      rejets.push({ nom: titre, raison: `non remisé (promo=${prix ?? "?"}, normal=${barre ?? "?"})`, silencieux: true });
      return;
    }
    if (barre <= prix) {
      rejets.push({ nom: titre, raison: `prix incohérent (normal ${barre} <= promo ${prix})` });
      return;
    }
    deals.push({ titre, prix_promo: prix, prix_normal: barre, categorie, rayon: origine || null, description: null, photo_url: photo, lien, date_fin: null, disponible });
  });
  // Pages suivantes annoncées (« /liste/page/2/… ») : lues à part par le collecteur, avec une limite par jour (OFFRES-1).
  const annoncees = $(".result-list-products-pagination a[href]").get().map((a) => new URL($(a).attr("href"), urlPage));
  return { deals, rejets, releves, lus, suivante: null, suites: pagesSuivantes(annoncees, urlPage) };
}
