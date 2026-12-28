// ============================================================
// FIDWASTAFID — SRC-HT-2, analyse des pages lues (fonctions pures, aucun réseau)
//
// Familles recherchées, produits exclus (occasion), lecture des prix, cartes de promotions, JSON-LD, contrôle
// d'une fiche. Les lecteurs Shopify, WooCommerce et PrestaShop sont ceux du pipeline (collecteSrc5.mjs), et la
// règle de remise est evaluerRemise, appelée telle quelle : aucune copie ici.
// ============================================================
import { createRequire } from "node:module";
const cheerio = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url))("cheerio");

// ---------- prix ----------
/** « 1 299,00 », « 1,299.00 », « 1.299 », « 12 999 » → nombre ; null si illisible. */
export function parseMontant(texte) {
  let s = String(texte ?? "").replace(/[^\d.,]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  if (!/\d/.test(s)) return null;
  const m = /[.,](\d{1,2})$/.exec(s);
  const dec = m ? m[1] : "";
  if (m) s = s.slice(0, m.index);
  const n = Number(s.replace(/[.,]/g, "") + (dec ? `.${dec}` : ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}
const NOMBRE = "\\d{1,3}(?:[\\s\\u00a0\\u202f.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
const DEVISE = "(?:dhs?|mad|درهم|د\\.?\\s?م\\.?)";
const RE_PRIX = new RegExp(`(${NOMBRE})\\s*${DEVISE}(?![a-z])|(?<![a-z])${DEVISE}\\s*(${NOMBRE})`, "gi");
export const montantsTexte = (t) => [...String(t ?? "").matchAll(RE_PRIX)].map((m) => parseMontant(m[1] ?? m[2])).filter((n) => n !== null);

const texteDe = ($, el) => {
  const c = $(el).clone();
  c.find("script,style,noscript,template").remove();
  return c.text().replace(/\s+/g, " ").trim();
};
export function montantsVisibles(html) {
  const $ = cheerio.load(html);
  return montantsTexte(texteDe($, "body"));
}
export const titrePage = (html) => cheerio.load(html)("title").first().text().replace(/\s+/g, " ").trim().slice(0, 120);

// ---------- liens ----------
const RE_PROMO = /promo|solde|sale\b|offre|bon-?s?-?plan|remise|prices-drop|destockage|deals?\b|outlet|تخفيض/i;
const RE_CGU = /cgu|cgv|condition|terms/i;
const RE_LEGAL = /mention|legal|a-propos|about|qui-sommes/i;
const RE_FAMILLE = /smartphone|telephone|mobile|phones?\b|tablet|parfum|laptop|pc-portable|console|basket|sneaker|chaussure|caftan|djellaba|jabador/i;
export function liens(html, base) {
  const $ = cheerio.load(html);
  const vus = new Set();
  const s = { promos: [], cgu: [], legal: [], familles: [] };
  const hote = new URL(base).hostname.replace(/^www\./, "");
  $("a[href]").each((_, a) => {
    let u;
    try {
      u = new URL($(a).attr("href"), base);
    } catch {
      return;
    }
    u.hash = "";
    if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, "") !== hote || vus.has(u.href) || /\.(pdf|jpe?g|png|webp)$/i.test(u.pathname)) return;
    vus.add(u.href);
    const cle = `${decodeURIComponent(u.pathname).toLowerCase()} ${$(a).text().toLowerCase().trim().slice(0, 60)}`;
    if (RE_CGU.test(cle)) s.cgu.push(u.href);
    else if (RE_LEGAL.test(cle)) s.legal.push(u.href);
    else if (RE_PROMO.test(cle)) s.promos.push(u.href);
    else if (RE_FAMILLE.test(cle)) s.familles.push(u.href);
  });
  const pdf = [...new Set($("a[href$='.pdf'], a[href*='.pdf?']").map((_, a) => $(a).attr("href")).get())];
  return { ...s, pdf };
}

// ---------- plateforme ----------
export function plateforme(html, entetes = {}) {
  if (/cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i.test(html) || entetes["x-shopify-stage"]) return "shopify";
  if (/woocommerce/i.test(html)) return "woo";
  if (/prestashop|\/modules\/ps_|js-product-miniature|id_product/i.test(html)) return "prestashop";
  if (/Magento_|data-mage-init|mage\/cookies|\/static\/version\d+\/frontend/i.test(html)) return "magento";
  if (/__NEXT_DATA__|self\.__next_f/.test(html)) return "next";
  return "inconnue";
}

// ---------- JSON-LD et JSON embarqué ----------
export function jsonLdProduits(html) {
  const $ = cheerio.load(html);
  const out = [];
  const visiter = (n) => {
    if (Array.isArray(n)) return n.forEach(visiter);
    if (!n || typeof n !== "object") return;
    const types = [n["@type"]].flat();
    if (types.includes("Product") || types.includes("ProductGroup")) out.push(n);
    for (const v of Object.values(n)) if (v && typeof v === "object") visiter(v);
  };
  $('script[type="application/ld+json"]').each((_, s) => {
    try {
      visiter(JSON.parse($(s).text().replace(/[\u0000-\u001f]+/g, " ")));
    } catch {
      /* bloc illisible : ignoré, compté comme absent */
    }
  });
  return out;
}
const offresDe = (p) => [p.offers].flat().filter(Boolean).flatMap((o) => (o.offers ? [o, ...[o.offers].flat()] : [o]));
export function lireLd(p) {
  const offres = offresDe(p);
  const prix = offres.flatMap((o) => [o.price, o.lowPrice, ...[o.priceSpecification].flat().map((s) => s?.price)]).map(Number).filter((n) => n > 0);
  const dispo = offres.map((o) => String(o.availability ?? "")).filter(Boolean);
  return {
    nom: typeof p.name === "string" ? p.name : null,
    prix,
    devise: offres.map((o) => o.priceCurrency ?? [o.priceSpecification].flat()[0]?.priceCurrency).find(Boolean) ?? null,
    disponible: dispo.length ? dispo.some((d) => /InStock|LimitedAvailability|PreOrder|OnlineOnly/i.test(d)) : null,
    ean: [p.gtin13, p.gtin, p.gtin12, p.gtin14, p.gtin8, ...offres.map((o) => o.gtin13 ?? o.gtin)].find(Boolean) ?? null,
    ref: p.sku ?? p.mpn ?? null,
    url: p.url ?? offres[0]?.url ?? null,
  };
}
const nombre = (v) => (typeof v === "number" ? v : typeof v === "string" ? parseMontant(v) : typeof v === "object" && v ? nombre(v.value ?? v.amount ?? v.centAmount) : null);
const CLES_PRIX = ["special_price", "specialPrice", "salePrice", "sale_price", "promoPrice", "promotionPrice", "finalPrice", "final_price", "discountedPrice", "currentPrice", "price"];
const CLES_BARRE = ["oldPrice", "old_price", "regularPrice", "regular_price", "originalPrice", "original_price", "compareAtPrice", "compare_at_price", "crossedPrice", "priceBefore", "marketPrice", "market_price", "listPrice", "msrp"];
/** Produits { nom, prix, barre, url } dans les JSON embarqués de la page (Next.js, états initiaux). */
export function jsonEmbarque(html) {
  const out = new Map();
  const visiter = (n, profondeur = 0) => {
    if (profondeur > 40 || !n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach((x) => visiter(x, profondeur + 1));
    const nom = n.name ?? n.title ?? n.productName ?? n.product_name;
    if (typeof nom === "string" && nom.length > 3) {
      const prix = CLES_PRIX.map((k) => nombre(n[k])).find((v) => v > 0) ?? null;
      const barre = CLES_BARRE.map((k) => nombre(n[k])).find((v) => v > 0) ?? null;
      const lien = n.url ?? n.url_key ?? n.slug ?? n.href ?? n.link ?? null;
      if (prix) out.set(`${nom}|${prix}`, { titre: nom, prix, barre, lien: typeof lien === "string" ? lien : null, disponible: typeof n.inStock === "boolean" ? n.inStock : null });
    }
    for (const v of Object.values(n)) visiter(v, profondeur + 1);
  };
  const $ = cheerio.load(html);
  let flux = "";
  $("script").each((_, s) => {
    const t = $(s).text().trim();
    const type = $(s).attr("type") ?? "";
    if (/ld\+json/.test(type)) return;
    if (/json/.test(type) || $(s).attr("id") === "__NEXT_DATA__") {
      try {
        visiter(JSON.parse(t));
      } catch {
        /* illisible : ignoré */
      }
    }
    for (const m of t.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
      try {
        flux += JSON.parse(m[1]);
      } catch {
        /* idem */
      }
    }
  });
  for (const ligne of flux.split("\n")) {
    const i = ligne.indexOf(":");
    if (i < 0 || !/^[\w$]+$/.test(ligne.slice(0, i))) continue;
    try {
      visiter(JSON.parse(ligne.slice(i + 1).replace(/^I/, "")));
    } catch {
      /* ligne non JSON du flux */
    }
  }
  return [...out.values()];
}

// ---------- cartes HTML génériques ----------
const SEL_BARRE = "del, s, strike, .old-price, .regular-price, .price-old, .old_price, [class*='line-through'], [class*='compare-at'], [class*='price--compare'], [class*='was-price'], [class*='original-price'], [class*='crossed']";
/** Cartes à prix barré, tout thème : la plus petite boîte qui porte un prix barré, un prix plus bas et un lien. */
export function cartesHtml(html, base) {
  const $ = cheerio.load(html);
  const vus = new Map();
  $(SEL_BARRE).each((_, el) => {
    const t = texteDe($, el);
    const barre = montantsTexte(t)[0] ?? (/^[\d\s\u00a0\u202f.,]+$/.test(t) ? parseMontant(t) : null);
    if (!barre) return;
    let boite = $(el).parent();
    for (let i = 0; i < 9 && boite.length; i++, boite = boite.parent()) {
      const prix = montantsTexte(texteDe($, boite)).filter((n) => n < barre);
      if (!prix.length) continue;
      const a = boite.find("a[href]").filter((_, x) => !/^(#|javascript|.*(add-to-cart|wishlist|compare))/.test($(x).attr("href"))).first();
      if (!a.length) continue;
      if (boite.find(SEL_BARRE).length > 3) return;
      const titre = (boite.find("h1,h2,h3,h4,h5,[class*='title'],[class*='name']").first().text() || a.attr("title") || boite.find("img[alt]").first().attr("alt") || a.text()).replace(/\s+/g, " ").trim();
      if (titre.length < 4) continue;
      let lien;
      try {
        lien = new URL(a.attr("href"), base).href.split("#")[0];
      } catch {
        return;
      }
      const img = boite.find("img").first();
      const src = img.attr("data-src") || img.attr("src") || null;
      if (!vus.has(lien)) vus.set(lien, { titre: titre.slice(0, 200), prix: Math.min(...prix), barre, lien, image: src && !src.startsWith("data:") ? new URL(src, base).href : null, disponible: /rupture|[ée]puis[ée]|out of stock/i.test(texteDe($, boite)) ? false : null });
      return;
    }
  });
  return [...vus.values()];
}

// ---------- familles recherchées ----------
const ACCESSOIRE = /coques?\b|[ée]tuis?\b|housses?\b|pochettes?\b|c[âa]bles?\b|chargeurs?\b|charger\b|verre tremp|protection|protecteur|film\b|supports?\b|batterie (?:externe|de secours)|power ?bank|adaptateur|bracelet|stylet|stylus|sacoche|sac [àa] dos|\bcase\b|\bcover\b|compatible|pour (?:iphone|samsung|xiaomi|ipad|macbook|ps5|ps4|galaxy)|autocollant|skin\b|refroidisseur|clavier|dock\b/i;
const HORS_TELEPHONE = /watch|montre|\bbuds|[ée]couteur|casque|\bband\b|\btv\b|t[ée]l[ée]viseur|tablette|\btab\b|\bpad\b|aspirateur|trottinette|cam[ée]ra|purificateur|\bbrosse|enceinte|souris|r[ée]frig|lave|climatiseur|moniteur|[ée]cran\b|soundbar|barre de son|projecteur|imprimante|tondeuse|rasoir|balance|friteuse|router|routeur|ssd|disque|carte m[ée]moire/i;
const estTelephone = (t, r) => !ACCESSOIRE.test(t) && !HORS_TELEPHONE.test(t) && (/smartphone|t[ée]l[ée]phone/i.test(`${t} ${r}`) || /\b\d+\s?(?:go|gb|to|tb|g)\b/i.test(t) || /\b\d+\s?[+/|]\s?\d{2,4}\b/.test(t));
export const FAMILLES = ["iPhone", "Samsung", "Xiaomi", "Honor", "Oppo", "Infinix", "Realme", "tablette", "PC portable", "console", "parfum", "soin", "baskets", "caftan ou djellaba"];
/** Famille recherchée d'un produit, ou null. Accessoires (coques, câbles…) jamais comptés. */
export function famille(titre, rayon = "") {
  const t = String(titre);
  const r = String(rayon);
  if (/\biphone\b/i.test(t) && !ACCESSOIRE.test(t) && !HORS_TELEPHONE.test(t)) return "iPhone";
  if (/\bipad\b|tablette (?!.*(?:chocolat|lave))|galaxy tab|redmi pad|xiaomi pad|matepad|honor pad|\btab [as]\d/i.test(t) && !ACCESSOIRE.test(t) && !/graphique|[ée]criture|dessin/i.test(t)) return "tablette";
  if (/pc portable|ordinateur portable|laptop|macbook|notebook|thinkpad|ideapad|vivobook|zenbook|elitebook|probook|chromebook|matebook/i.test(t) && !/pour (?:pc|ordinateur|laptop)|\bsac\b|refroid|support|souris|chargeur|housse|sacoche|batterie|\bram\b|[ée]tui|coque/i.test(t)) return "PC portable";
  if (/\bconsole\b|(?:playstation ?[45]|\bps[45]\b).*(?:slim|\bpro\b|digital|standard|\b1 ?to\b|825)|xbox series [xs]|nintendo switch (?:2|oled|lite)\b|steam deck/i.test(t) && !/manette|\bjeu\b|\bjeux\b|casque|volant|dualsense|controller|carte|abonnement|table|meuble/i.test(t) && !ACCESSOIRE.test(t)) return "console";
  if (estTelephone(t, r)) {
    if (/samsung|\bgalaxy\b/i.test(t)) return "Samsung";
    if (/xiaomi|redmi|\bpoco\b/i.test(t)) return "Xiaomi";
    if (/\bhonor\b/i.test(t)) return "Honor";
    if (/\boppo\b/i.test(t)) return "Oppo";
    if (/infinix/i.test(t)) return "Infinix";
    if (/realme/i.test(t)) return "Realme";
  }
  if (/caftan|kaftan|dj?ellaba|jellaba|gandoura|jabador|takchita|قفطان|جلاب/i.test(t)) return "caftan ou djellaba";
  if (/eau de (?:parfum|toilette|cologne)|\bparfum\b|\bed[pt]\b|extrait de parfum|عطر/i.test(t) && !/sans parfum|gel douche|d[ée]odorant|bougie|ambiance|diffuseur|savon|cr[èe]me|shampo|voiture|lait/i.test(t)) return "parfum";
  if (/baskets?\b|sneakers?\b|running/i.test(`${t} ${/chaussure/i.test(`${t} ${r}`) ? r : ""}`) && !/ballon|panier|t-?shirt|short|pantalon|legging|chaussettes?|veste|sac\b/i.test(t)) return "baskets";
  if (/cr[èe]me|s[ée]rum|\bsoins?\b|shampo+ing|lotion|[ée]cran solaire|spf|masque (?:visage|cheveux|capillaire)|nettoyant|hydratant|baume|d[ée]maquillant|huile (?:de |d['’])?(?:argan|corps|cheveux)|apr[èe]s-shampo|gel douche/i.test(t) && !/cuisine|vaisselle|sol\b|vitre|automobile|glac[ée]e/i.test(t)) return "soin";
  return null;
}

// ---------- produits exclus ou signalés ----------
const OCCASION = /occasion|reconditionn|refurb|quasi[- ]?neuf|comme neuf|seconde main|remis [àa] neuf|open[- ]?box|\bgrade [abc]\b|\bused\b|déjà servi/i;
/** Occasion, reconditionné, « quasi neuf » : toujours exclu. */
export const estOccasion = (titre, rayon = "") => OCCASION.test(`${titre} ${rayon}`);
/** Parfum générique ou « inspiré de », testeur : signalé à part. */
export const estParfumGenerique = (titre, rayon = "") => /inspir[ée]|g[ée]n[ée]rique|\bdupe\b|testeu?r\b|similaire [àa]/i.test(`${titre} ${rayon}`);

// ---------- contrôle d'une fiche ----------
const egal = (a, b) => Math.abs(a - b) < 0.51;
/**
 * Promotion contrôlée sur sa fiche. Juste si : page 200 ; prix actuel retrouvé (JSON-LD, méta ou texte visible) ;
 * prix barré visible dans le texte de la page ; pas annoncée épuisée ; ni occasion ni reconditionné.
 */
export function verifierFiche(page, { prix_promo, prix_normal, lien }) {
  if (page.statut !== 200) return { juste: false, raison: `fiche non lue (${page.statut ?? page.erreur})` };
  const $ = cheerio.load(page.corps);
  const ld = jsonLdProduits(page.corps).map(lireLd);
  const visibles = montantsVisibles(page.corps);
  const metas = $("meta[property='product:price:amount'],meta[property='og:price:amount'],meta[itemprop='price'],[itemprop='price'][content]").map((_, m) => parseMontant($(m).attr("content"))).get();
  const promo = [...ld.flatMap((l) => l.prix), ...metas, ...visibles].some((n) => egal(n, prix_promo));
  const barre = visibles.some((n) => egal(n, prix_normal)) || $(SEL_BARRE).toArray().some((e) => egal(parseMontant(texteDe($, e)) ?? 0, prix_normal));
  const principal = ld[0];
  const h1 = $("h1").first().text().replace(/\s+/g, " ").trim();
  const texte = `${h1} ${principal?.nom ?? ""} ${typeof jsonLdProduits(page.corps)[0]?.description === "string" ? jsonLdProduits(page.corps)[0].description : ""}`;
  const base = { lien, promo, barre, stock: principal?.disponible ?? null, ean: principal?.ean ?? null, ref: principal?.ref ?? null, devise: principal?.devise ?? null, h1: h1.slice(0, 120), conditions: conditionsPrix($("body").text()) };
  const raison = !promo ? "prix actuel absent de la fiche" : !barre ? "prix barré absent de la fiche" : principal?.disponible === false ? "fiche épuisée" : estOccasion(texte) ? "occasion ou reconditionné" : null;
  return { ...base, juste: raison === null, ...(raison ? { raison } : {}) };
}
/** Mentions qui peuvent réserver un prix (à relire) : extraits de 60 caractères. */
export const conditionsPrix = (texte) => [...String(texte).replace(/\s+/g, " ").matchAll(/(?:prix (?:membre|club|abonn[ée])|avec (?:engagement|abonnement|forfait)|r[ée]serv[ée]e? aux (?:membres|abonn[ée]s|clients))/gi)].slice(0, 3).map((m) => m[0]);

// ---------- textes juridiques ----------
/** Phrases des conditions qui visent la collecte ou la reproduction : 3 extraits de 12 mots au plus. */
export function clauses(html) {
  const $ = cheerio.load(html);
  const phrases = texteDe($, "body").split(/(?<=[.;!?])\s+/);
  const rob = /robot|scrap|spider|crawl|aspir|automatis[ée]|collecte (?:syst|automat|de donn[ée]es)|extraction|fouille/i;
  const rep = /reproduction|r[ée]utilisation|exploitation non autoris/i;
  const extrait = (p, re) => {
    const mots = p.split(/\s+/);
    const i = mots.findIndex((m) => re.test(m));
    return mots.slice(Math.max(0, i - 4), Math.max(0, i - 4) + 12).join(" ");
  };
  return [...phrases.filter((p) => rob.test(p)).slice(0, 2).map((p) => ({ type: "collecte", extrait: extrait(p, rob) })), ...phrases.filter((p) => rep.test(p) && !rob.test(p)).slice(0, 1).map((p) => ({ type: "reproduction", extrait: extrait(p, rep) }))];
}
/** Indices d'une société marocaine identifiée. */
export function identite(html) {
  const t = texteDe(cheerio.load(html), "body");
  const un = (re) => re.exec(t)?.[0].slice(0, 80) ?? null;
  return {
    ice: un(/\bI\.?C\.?E\.?\s*(?:n°)?\s*:?\s*\d{9,15}/i),
    rc: un(/\bR\.?C\.?\s*(?:n°|:)?\s*:?\s*\d{3,}/),
    forme: un(/\bS\.?A\.?R\.?L\.?(?:\s?A\.?U\.?)?\b|\bSoci[ée]t[ée] Anonyme\b|\bS\.A\.S?\b/),
    telephone: un(/(?:\+212|00212)[\s\d.()-]{8,}/),
    ville: un(/Casablanca|Rabat|Marrakech|Tanger|F[èe]s\b|Agadir|Mekn[èe]s|K[ée]nitra|Mohammedia|T[ée]touan|Oujda|Sal[ée]\b/),
    livraison: un(/livraison[^.]{0,50}(?:maroc|gratuite)/i),
  };
}
