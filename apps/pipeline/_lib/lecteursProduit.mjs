// ============================================================
// FIDWASTAFID — Lecture d'un produit chez l'enseigne (lot SEO-2f, CONTRAT-V1
// §3, trente et unième amendement)
//
// Un lecteur par source : prix, prix barré, disponibilité d'UN produit, par
// l'API publique déjà utilisée par son scraper, à défaut par les données
// structurées de sa page. Fonctions pures (aucun réseau).
//
// Offre lue : { disponible, prix, barre }. `barre` null = pas de prix barré ;
// undefined = inconnu (la source ne permet pas de le savoir ici). `null` à la
// place de l'offre = illisible. Jamais de prix deviné. `dateFin` : voir dateFinFiche.mjs ; absente si la source n'en donne pas.
// ============================================================

import * as cheerio from "cheerio";
import { evaluerRemise } from "../remise.mjs";
import { choisirVariante } from "../scraper-kiabi.mjs";
import { prixDepuisCentimes } from "./wooStoreApi.mjs";
import { MOTIF_HORS_TAXE, semblePrixHorsTaxe } from "@fidwastafid/ingestion/lib/prixTtc.mjs";
import { dateFinPrestashop, dateFinWoo, rapprocherDates } from "./dateFinFiche.mjs";

/**
 * Sources SANS extraction fiable du prix d'UN produit : leurs deals expirent à
 * 7 jours sans être revus, si leur page répond 200. Aucune à ce jour.
 */
export const SOURCES_SANS_EXTRACTION = new Set();

const nombre = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const json = (texte) => {
  try {
    return JSON.parse(texte);
  } catch {
    return null;
  }
};

/** Premier Offer du Product des données structurées d'une page. */
export function offreJsonLd(html) {
  for (const [, bloc] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const donnees = json(bloc);
    const noeuds = Array.isArray(donnees) ? donnees : [donnees, ...(donnees?.["@graph"] ?? [])];
    const produit = noeuds.find((n) => n?.["@type"] === "Product");
    const offre = [produit?.offers].flat()[0];
    if (offre) return offre;
  }
  return null;
}

/**
 * WooCommerce (ab-maroc, aswakassalam) : Store API `?slug=`, comme le scraper.
 * Un produit en rupture peut y être masqué : repli sur les données structurées
 * de la page, qui ne disent rien du prix barré (`undefined`).
 */
export function lireWoo(texteApi, html) {
  const produits = json(texteApi);
  const p = Array.isArray(produits) && produits.length === 1 ? produits[0] : null;
  if (p) {
    const prix = nombre(prixDepuisCentimes(p.prices?.price, p.prices?.currency_minor_unit));
    const regulier = nombre(prixDepuisCentimes(p.prices?.regular_price, p.prices?.currency_minor_unit));
    return { disponible: p.is_in_stock === true, prix, barre: p.on_sale === true ? regulier : null };
  }
  const offre = offreJsonLd(html);
  if (!offre) return null;
  return {
    disponible: /InStock$/.test(offre.availability ?? ""),
    prix: nombre(offre.price ?? [offre.priceSpecification].flat()[0]?.price),
    barre: undefined,
  };
}

/**
 * Kiabi (Shopify) : `/products/<handle>.js`, prix en centimes. Un produit a
 * plusieurs prix selon la taille : si une variante disponible porte encore le
 * prix de la fiche, c'est elle qui compte ; sinon la variante de l'offre, même
 * règle que le scraper (`choisirVariante`), à défaut la moins chère.
 */
export function lireKiabi(texteApi, prixFiche) {
  const p = json(texteApi);
  if (!p || !Array.isArray(p.variants) || p.variants.length === 0) return null;
  const variantes = p.variants.map((v) => ({
    available: v.available,
    price: nombre(v.price) === null ? null : v.price / 100,
    compare_at_price: nombre(v.compare_at_price) === null ? null : v.compare_at_price / 100,
  }));
  const dispo = variantes.filter((v) => v.available === true && v.price !== null);
  if (dispo.length === 0) return variantes.some((v) => v.available === true) ? null : { disponible: false, prix: null, barre: null };
  const v =
    dispo.find((x) => memePrix(x.price, prixFiche)) ??
    choisirVariante(variantes) ??
    dispo.reduce((a, b) => (a.price <= b.price ? a : b));
  // Shopify laisse parfois compare_at_price égal au prix : pas un prix barré.
  return { disponible: true, prix: v.price, barre: v.compare_at_price === v.price ? null : v.compare_at_price };
}

/** Carrefour : `/api/products/slug/<slug>`, même API que le scraper. */
export function lireCarrefour(texteApi) {
  const p = json(texteApi);
  if (!p?.slug) return null;
  return { disponible: p.status === "in_stock" && p.isActive !== false, prix: nombre(p.price), barre: nombre(p.crossedPrice) };
}

/** Univers Para Discount (PrestaShop) : attribut `data-product` de la page. */
export function lireUniversPara(html) {
  const brut = html.match(/\bdata-product="([^"]*)"/)?.[1];
  if (!brut) return null;
  const p = json(
    brut
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
  );
  if (!p) return null;
  return {
    disponible: p.availability !== "unavailable" && String(p.available_for_order) === "1" && Number(p.quantity) > 0,
    prix: nombre(p.price_amount),
    barre: p.has_discount === true ? nombre(p.price_without_reduction) : null,
    // Historique des prix (lot SEO-5a) : identifiants de la fiche déjà lue.
    ean: p.ean13 || null,
    sku: p.reference || null,
  };
}

/** « 1.399,00 MAD » → 1399 ; tout autre texte → null. */
function prixBringo(texte) {
  const m = /^(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})\s*MAD$/.exec(texte.replace(/\s+/g, " ").trim());
  return m ? nombre(`${m[1].replace(/\./g, "")}.${m[2]}`) : null;
}

/**
 * Bringo : pas d'API produit publique (la passerelle exige un jeton client).
 * Lecture du BLOC PRINCIPAL de la page, l'élément qui porte le nom du produit :
 * rupture = #sylius-product-out-of-stock, prix = .product-price, prix barré =
 * .product-price-discount. Les produits similaires sont hors de ce bloc, avec
 * d'autres classes (.bringo-product-price) : jamais lues.
 */
export function lireBringo(html) {
  const $ = cheerio.load(html);
  const bloc = $("#sylius-product-name").first().parent();
  if (bloc.length === 0) return null;
  if (bloc.find("#sylius-product-out-of-stock").length > 0) return { disponible: false, prix: null, barre: null };
  const prix = bloc.find(".product-price");
  const barre = bloc.find(".product-price-discount");
  // Deux prix dans le bloc : lequel est le bon n'est pas su, rien n'est deviné.
  if (prix.length !== 1 || barre.length > 1) return null;
  const valeurBarre = barre.length === 1 ? prixBringo(barre.text()) : null;
  if (barre.length === 1 && valeurBarre === null) return null;
  return { disponible: true, prix: prixBringo(prix.text()), barre: valeurBarre };
}

/**
 * Biougnach (lot SRC-HT-1) : API produit du site, `Catalog/ProductItem/?ProductCode=`.
 * Prix barré seulement si le site affiche la remise (`isDiscount`).
 */
export function lireBiougnach(texteApi) {
  const a = json(texteApi)?.item;
  if (!a) return null;
  return {
    disponible: a.isActiveItem !== false && Number(a.availableStock) > 0,
    prix: nombre(a.price),
    barre: a.isDiscount === true ? nombre(a.oldPrice) : null,
  };
}

/** Égalité à 1 % près du prix de la fiche. */
export function memePrix(prix, prixFiche) {
  return Math.abs(prix - prixFiche) <= prixFiche * 0.01 + 1e-9;
}

// ---------- Sources du lot SRC-5 (52ᵉ amendement) ----------

/**
 * Shopify générique : `/products/<handle>.js` (prix en centimes, `available`). La variante qui compte
 * est la variante disponible au prix de la fiche (`prixFiche`), sinon la moins chère des disponibles.
 * `barre` : son compare_at_price s'il dépasse son prix, sinon null.
 */
export function lireShopifyJs(texteApi, prixFiche) {
  const p = json(texteApi);
  if (!p || !Array.isArray(p.variants) || p.variants.length === 0) return null;
  const dispo = p.variants.filter((v) => v?.available === true && nombre(v.price) !== null);
  if (dispo.length === 0) return { disponible: false, prix: nombre(p.price) === null ? null : nombre(p.price) / 100, barre: undefined };
  const memeFiche = typeof prixFiche === "number" ? dispo.find((v) => memePrix(v.price / 100, prixFiche)) : null;
  const v = memeFiche ?? dispo.reduce((a, b) => (a.price <= b.price ? a : b));
  const prix = v.price / 100;
  const compare = nombre(v.compare_at_price);
  return { disponible: true, prix, barre: compare !== null && compare / 100 > prix ? compare / 100 : null };
}

/** Prix « 1 316,00 MAD » ou attribut `content` → nombre, ou null. */
const prixTexte = (t) => {
  let s = String(t ?? "").replace(/[^\d,.]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return nombre(s);
};

/**
 * PrestaShop (Diamantine, Excellence, Electro Bousfiha) : bloc `.js-product-prices` de la fiche. Une page
 * sans ce bloc n'est pas une fiche produit (Diamantine répond 200 sur une fiche inexistante : le contenu
 * décide, pas le statut HTTP) : offre `null`, illisible. Le prix courant vient de l'attribut `content`.
 */
export function lirePrestashop(html) {
  const $ = cheerio.load(html);
  const bloc = $(".js-product-prices").first();
  if (bloc.length === 0) return null;
  const courant = bloc.find(".current-price-value").first();
  const prix = nombre(courant.attr("content")) ?? prixTexte(courant.text());
  if (prix === null) return null;
  const barre = prixTexte(bloc.find(".regular-price").first().text());
  const stock = ($("#product-availability").text() || "").toLowerCase();
  const rupture = /rupture|épuis|indisponible|out of stock/.test(stock) || bloc.find(".product-unavailable").length > 0;
  return { disponible: !rupture, prix, barre: barre !== null && barre > prix ? barre : null };
}

/** Pays que PrestaShop attribue au visiteur (classe `country-xx` du corps de page) : c'est lui qui décide de la taxe. */
const paysPrestashop = (html) => /<body[^>]*\bcountry-([a-z]{2})\b/i.exec(html)?.[1].toLowerCase() ?? null;

/**
 * Page de LISTE toutes taxes comprises (81ᵉ amendement) ? Il faut la preuve : pays Maroc annoncé par la page, et des prix
 * pleins qui ne sont pas, pour plus de la moitié, des prix ronds amputés de la taxe. Sans preuve : non.
 */
export function listeToutesTaxes(html, prixPleins) {
  if (paysPrestashop(html) !== "ma") return false;
  return prixPleins.filter(semblePrixHorsTaxe).length * 2 <= prixPleins.length;
}

const meta = (html, nom) => {
  const balise = new RegExp(`<meta[^>]*property="${nom}"[^>]*>`, "i").exec(html)?.[0] ?? "";
  return nombre(/content="([^"]*)"/i.exec(balise)?.[1]);
};

/**
 * FICHE toutes taxes comprises ? La page donne les deux prix : celui affiché doit dépasser celui hors taxe. À défaut, le
 * libellé « TTC » de la fiche, sauf si le pays ou le prix plein le contredit. Rien de lisible : non.
 */
export function ficheToutesTaxes(html, offre) {
  const horsTaxe = meta(html, "product:pretax_price:amount");
  const affiche = meta(html, "product:price:amount");
  if (horsTaxe !== null && affiche !== null) return affiche > horsTaxe * 1.01 && offre.prix > horsTaxe * 1.01;
  const libelle = cheerio.load(html)(".tax-shipping-delivery-label").first().text();
  return /\bTTC\b/.test(libelle) && [null, "ma"].includes(paysPrestashop(html)) && !semblePrixHorsTaxe(offre.barre ?? offre.prix);
}

/** Fiche d'une source à prix toutes taxes comprises exigé : un prix hors taxe n'est jamais rendu, il lève. */
export function lirePrestashopTtc(html) {
  const offre = lirePrestashop(html);
  if (offre && !ficheToutesTaxes(html, offre)) throw new Error(MOTIF_HORS_TAXE);
  return offre;
}

/** La fiche existe-t-elle ? PrestaShop : le bloc prix de la fiche est présent (marqueur de contenu, pas de statut). */
export const ficheProduitPrestashop = (html) => /class="[^"]*js-product-prices/.test(html);

/** Yves Rocher : microdonnées Offer de la fiche (prix, disponibilité), prix barré de la page si présent. */
export function lireYvesRocher(html) {
  const $ = cheerio.load(html);
  const offre = $("[itemprop=offers]").first();
  if (offre.length === 0) return null;
  const prix = nombre(offre.find("[itemprop=price]").first().text().replace(",", ".").trim());
  if (prix === null) return null;
  const dispo = offre.find("link[itemprop=availability]").attr("href") ?? "";
  const barre = prixTexte(offre.find("del").first().text());
  return { disponible: /InStock/.test(dispo), prix, barre: barre !== null && barre > prix ? barre : null };
}

// ---------- Sources du lot SRC-6 (65ᵉ amendement) ----------

/** Identifiant « modèle-coloris » d'un lien Decathlon : /p/<modèle>-<coloris>-<slug>.html. */
export const idDecathlon = (url) => {
  try {
    return /^\/p\/(\d+-\d+)-/.exec(new URL(url).pathname)?.[1] ?? null;
  } catch {
    return null;
  }
};

/** Prix affiché par Decathlon : « 299 MAD », « 1 299 MAD », « 259,00 MAD » → nombre ; tout autre texte → null. */
export function prixDecathlon(texte) {
  const m = /(\d{1,3}(?:\s\d{3})+|\d+)(?:,(\d{2}))?\s*MAD/.exec(String(texte ?? ""));
  return m ? nombre(`${m[1].replace(/\s/g, "")}.${m[2] ?? "00"}`) : null;
}

/**
 * Decathlon : le JSON-LD de la fiche décrit chaque coloris (`hasVariant`) avec son prix et sa disponibilité, toutes
 * tailles confondues ; on lit celui du lien, jamais un voisin. InStock = au moins une taille en stock. Le prix barré vient
 * du bloc prix de la page, seulement si son prix courant est bien celui du coloris.
 */
export function lireDecathlon(html, lien) {
  const id = idDecathlon(lien);
  if (!id) return null;
  let offre = null;
  for (const [, bloc] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    // Retours à la ligne bruts dans les descriptions : JSON invalide sans ce nettoyage (vu sur une fiche réelle).
    const d = json(bloc.replace(/\p{Cc}+/gu, " "));
    if (!/^Product(?:Group)?$/.test(d?.["@type"] ?? "")) continue;
    offre = [d.hasVariant ?? d].flat().flatMap((v) => [v.offers].flat()).find((o) => o?.url && idDecathlon(o.url) === id) ?? offre;
  }
  if (!offre || typeof offre.availability !== "string") return null;
  const prix = nombre(offre.price);
  if (!/InStock$/.test(offre.availability)) return { disponible: false, prix, barre: undefined };
  const $ = cheerio.load(html);
  const courant = prixDecathlon($('[data-testid="current-price"]').first().text());
  if (prix === null || courant === null || !memePrix(courant, prix)) return null;
  const barre = prixDecathlon($('[data-testid="price-before-reduction"]').first().text());
  return { disponible: true, prix, barre: barre !== null && barre > prix ? barre : null };
}

/** Playstore (PrestaShop, thème sans classes `js-`) : bloc `.product-prices` de la fiche. */
export function lirePlaystore(html) {
  const $ = cheerio.load(html);
  if ($("#product-details").length === 0) return null;
  const bloc = $(".product-prices").first();
  const courant = bloc.find(".current-price .price").first();
  const prix = nombre(courant.attr("content")) ?? prixTexte(courant.text());
  if (prix === null) return null;
  const barre = prixTexte(bloc.find(".regular-price").first().text());
  const stock = $("#product-availability");
  const rupture = /rupture|épuis|indisponible|out of stock/i.test(stock.text()) || stock.find(".product-unavailable").length > 0;
  // Même logiciel que Le Mobilier : la date est dans les données du produit (toujours 0000-00-00 au 23/12/2026).
  const dateFin = dateFinPrestashop(json($("#product-details").attr("data-product") ?? "null")?.specific_prices?.to);
  return { disponible: !rupture, prix, barre: barre !== null && barre > prix ? barre : null, ...(dateFin === undefined ? {} : { dateFin }) };
}

/** `to` des variables `product_specific_price` et `specific_price` (-1 quand la seconde est vide) : la fin la plus proche. */
function dateFinPresta16(html) {
  const fins = [...html.matchAll(/\bvar (?:product_)?specific_price\s*=\s*(\{[^\n]*?\});/g)].map(([, objet]) => dateFinPrestashop(json(objet)?.to)).filter((d) => d !== undefined);
  return fins.length === 0 ? undefined : (fins.filter(Boolean).sort()[0] ?? null);
}

/**
 * Le Mobilier (PrestaShop 1.6) : prix, prix barré, texte de disponibilité (« précommander » n'est pas du stock), grande image,
 * et date de fin : champ `to` du prix remisé, comparé au bandeau « Jusqu'au … » du bloc prix.
 */
export function lireLeMobilier(html, aujourdhui = undefined) {
  const $ = cheerio.load(html);
  const prix = prixTexte($("#our_price_display").first().text());
  const texte = $("#availability_value").first().text().trim();
  const structure = $("link[itemprop=availability]").first().attr("href") ?? "";
  if (prix === null || (!texte && !structure)) return null;
  const rupture = /rupture|pr[ée]command|plus en stock|indisponible|[ée]puis[ée]/i.test(texte) || (structure !== "" && !/InStock$/.test(structure));
  const barre = prixTexte($("#old_price_display").first().text().replace(/T\.T\.C/i, ""));
  const { dateFin, ecart } = rapprocherDates(dateFinPresta16(html), $(".lmpf b").first().text(), aujourdhui);
  return {
    disponible: !rupture,
    prix,
    barre: barre !== null && barre > prix ? barre : null,
    photo: $("meta[property='og:image']").attr("content") || null,
    ...(dateFin === undefined ? {} : { dateFin }),
    ...(ecart ? { ecartDate: ecart } : {}),
  };
}

// ---------- Sources du lot SRC-8 (69ᵉ amendement) ----------

/**
 * Puma : la fiche affiche un seul prix, commun aux tailles, et la liste des tailles ; celles qui manquent portent
 * `out-of-stock`. En stock = au moins une taille disponible. Sans liste de tailles (accessoires) : bouton d'achat actif.
 */
export function lirePuma(html) {
  const $ = cheerio.load(html);
  const bloc = $(".js-product-prices").first();
  const courant = bloc.find(".current-price-value").first();
  const prix = nombre(courant.attr("content")) ?? prixTexte(courant.text());
  if (prix === null) return null;
  const barres = bloc.find(".regularPrice").not(".current-price-value");
  const barre = prixTexte(barres.first().text());
  const tailles = $(".pdpSizes label");
  const bouton = $("button.add-to-cart").first();
  if (tailles.length === 0 && bouton.length === 0) return null;
  const disponible = tailles.length > 0 ? tailles.not(".out-of-stock").length > 0 : bouton.attr("disabled") === undefined;
  return { disponible, prix, barre: barre !== null && barre > prix ? barre : null, photo: $("meta[property='og:image']").attr("content") || null };
}

/** Prix à point décimal des fiches WooCommerce en anglais ou en français : « 1,199.00 MAD », « 1350.00 dhs ». */
const prixPoint = (t) => {
  const m = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\d,.])/.exec(String(t ?? "").replace(/\s+/g, " "));
  return m ? nombre(`${m[1].replace(/,/g, "")}${m[2] ?? ""}`) : null;
};

/** Montant au centime : WooCommerce écrit parfois « 1394.9775 » dans ses variantes et affiche « 1 394,98 ». */
const auCentime = (v) => (v === null ? null : Math.round(v * 100) / 100);

/** Variantes d'une fiche WooCommerce : `data-product_variations`, ou null (produit simple, ou variantes trop nombreuses). */
export function variantesWoo($) {
  const v = json($("form.variations_form").first().attr("data-product_variations") ?? "null");
  return Array.isArray(v) && v.length > 0
    ? v.map((x) => ({ attributs: x.attributes ?? {}, prix: auCentime(nombre(x.display_price)), barre: auCentime(nombre(x.display_regular_price)), disponible: x.is_in_stock === true && x.is_purchasable !== false, photo: x.image?.url ?? null }))
    : null;
}

/**
 * Fiche WooCommerce sans Store API (Skechers, King Jouet). Variantes lisibles : celle en stock au prix de l'offre
 * (`prixFiche`), sinon la moins chère en stock ; prix, prix barré et stock viennent de la même. Sinon prix affiché et classe
 * `instock` / `outofstock` de la fiche, jamais celle des produits voisins.
 */
export function lirePageWoo(html, prixFiche) {
  const $ = cheerio.load(html);
  const fiche = $("div.product.type-product").first();
  if (fiche.length === 0) return null;
  const photo = $("meta[property='og:image']").attr("content") || null;
  const variantes = variantesWoo($);
  if (variantes) {
    const enStock = variantes.filter((v) => v.disponible && v.prix !== null);
    if (enStock.length === 0) return { disponible: false, prix: null, barre: undefined, photo };
    const v = (typeof prixFiche === "number" ? enStock.find((x) => memePrix(x.prix, prixFiche)) : null) ?? enStock.reduce((a, b) => (a.prix <= b.prix ? a : b));
    return { disponible: true, prix: v.prix, barre: v.barre !== null && v.barre > v.prix ? v.barre : null, photo: v.photo ?? photo };
  }
  const prixBloc = fiche.find(".summary .price, p.price").first();
  const remise = prixPoint(prixBloc.find("ins").first().text());
  const barre = prixPoint(prixBloc.find("del").first().text());
  // Une fourchette (deux montants sans <ins>) ne dit pas le prix d'une variante.
  const prix = remise ?? (prixBloc.find(".amount").length === 1 ? prixPoint(prixBloc.find(".amount").first().text()) : null);
  if (prix === null) return null;
  if (!fiche.hasClass("instock") && !fiche.hasClass("outofstock")) return null;
  return { disponible: fiche.hasClass("instock"), prix, barre: barre !== null && barre > prix ? barre : null, photo };
}

/** Paramètres de variante d'un lien WooCommerce (« ?attribute_pa_dimensions=190-x-140-cm »), ou null. */
export function varianteDuLien(lien) {
  const p = [...new URL(lien).searchParams].filter(([k]) => k.startsWith("attribute_"));
  return p.length > 0 ? p : null;
}

/** Dolidol : fin de promotion, absente du texte affiché mais écrite dans les données de la fiche. `{}` si elle manque. */
export function dateFinDolidol(html, aujourdhui = undefined) {
  const iso = cheerio.load(html)("meta[property='product:sale_price_dates:end']").attr("content");
  const dateFin = dateFinWoo({ iso, jusquAu: offreJsonLd(html)?.priceValidUntil }, aujourdhui);
  return dateFin === undefined ? {} : { dateFin };
}

/**
 * Dolidol : chaque dimension a son prix, son prix barré et son stock ; ils sont lus ENSEMBLE (69ᵉ amendement).
 *  - lien d'une offre en ligne (avec sa dimension) : cette dimension-là, jamais une voisine ; disparue = indisponible ;
 *  - lien de la liste : la dimension en stock la moins chère que la règle de remise retient, à défaut la moins chère remisée.
 *    `variante` donne le libellé à écrire dans le titre et le lien qui ouvre la fiche sur elle.
 */
export function lireDolidol(html, lien, categorie = null) {
  const $ = cheerio.load(html);
  const variantes = variantesWoo($);
  if (!variantes) return null;
  const voulue = varianteDuLien(lien);
  if (voulue) {
    const v = variantes.find((x) => voulue.every(([k, val]) => (x.attributs[k] ?? "") === val));
    if (!v || !v.disponible) return { disponible: false, prix: v?.prix ?? null, barre: undefined };
    return { disponible: true, prix: v.prix, barre: v.barre !== null && v.barre > v.prix ? v.barre : null, photo: v.photo, ...dateFinDolidol(html) };
  }
  const enStock = variantes.filter((v) => v.disponible && v.prix !== null);
  if (enStock.length === 0) return { disponible: false, prix: null, barre: undefined };
  // Une dimension « au choix » n'a pas de libellé : son offre ne dirait pas à quoi le prix correspond.
  const precises = (v) => Object.entries(v.attributs).filter(([, val]) => val !== "");
  const remisees = enStock.filter((v) => v.barre !== null && v.barre > v.prix && precises(v).length > 0).sort((a, b) => a.prix - b.prix);
  const v = remisees.find((x) => evaluerRemise(x.prix, x.barre, categorie).retenu) ?? remisees[0];
  if (!v) return { disponible: true, prix: Math.min(...enStock.map((x) => x.prix)), barre: null, variante: null };
  const libelle = precises(v)
    .map(([k, val]) => {
      const option = $("form.variations_form select").filter((_, s) => $(s).attr("name") === k).find("option").filter((_, o) => $(o).attr("value") === val).first();
      return (option.text() || val.replace(/-/g, " ")).replace(/\s+/g, " ").trim();
    })
    .join(", ");
  const url = new URL(lien);
  for (const [k, val] of precises(v)) url.searchParams.set(k, val);
  return { disponible: true, prix: v.prix, barre: v.barre, photo: v.photo, variante: { libelle, lien: url.href }, ...dateFinDolidol(html) };
}

/** Lecteurs de fiche des sources dont le stock se lit avant l'insertion. */
export function lireFicheSource(source, html, lien, categorie = null) {
  if (source === "decathlon") return lireDecathlon(html, lien);
  if (source === "lemobilier") return lireLeMobilier(html);
  if (source === "playstore") return lirePlaystore(html);
  if (source === "puma") return lirePuma(html);
  if (source === "king-jouet") return lirePageWoo(html);
  if (source === "dolidol") return lireDolidol(html, lien, categorie);
  throw new Error(`aucun lecteur de fiche pour « ${source} »`);
}
