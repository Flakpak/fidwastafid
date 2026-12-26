// Dix sources SRC-5 (52ᵉ amendement) : parseurs sur fixtures RÉELLES enregistrées le 12/12/2026
// (tests/fixtures/src5 : produits tels que servis par chaque site, fiches réduites au bloc lu), collecte
// avec faux réseau et horloge simulée, lecteurs de fiche, cohérence du registre. Aucun réseau.
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { creerClient, creerBudgetTemps } from "@fidwastafid/robot";
import { SOURCES_SRC5, SLUGS_SRC5 } from "../_lib/sourcesSrc5.mjs";
import { categoriser, parseShopify, parseWoo, parsePrestashop, parseYvesRocher, parsePrix, produitsJsonLd } from "../_lib/collecteSrc5.mjs";
import { collecter, MAX_PAGES } from "../scraper-src5.mjs";
import { evaluerRemise } from "../remise.mjs";
import { lirePrestashop, lireYvesRocher, lireShopifyJs, ficheProduitPrestashop } from "../_lib/lecteursProduit.mjs";
import { REGLES, verifierDeal } from "../_lib/verifierDisparus.mjs";
import { classifierCause } from "../_lib/pipelineRuns.mjs";
import { serieActuelle } from "../_lib/seriesSources.mjs";
import { ecrireArchiveEtTrace, lireTrace } from "../_lib/traceScraper.mjs";
import { SOURCES_CRON } from "../_lib/publicationAuto.mjs";
import { ETAPES_SOURCES, HOTES_SOURCES } from "../_lib/messageFinRun.mjs";
import { IDENTIFIANTS_PAR_SOURCE } from "../_lib/produits.mjs";
import { estEpuise } from "../_lib/disponibilite.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const ICI = dirname(fileURLToPath(import.meta.url));
const F = join(ICI, "fixtures", "src5");
const lire = (f) => readFileSync(join(F, f), "utf8");
const json = (f) => JSON.parse(lire(f));
const seuil = (d) => evaluerRemise(d.prix_promo, d.prix_normal, d.categorie).retenu;

console.log("SRC-5 — prix en texte");
check("« 1 880,00 MAD » (espace insécable)", parsePrix("1 880,00 MAD") === 1880);
check("« 1 499,00 Dh »", parsePrix("1 499,00 Dh") === 1499);
check("« 89.00 Dh »", parsePrix("89.00 Dh") === 89);
check("« 1.499,00 »", parsePrix("1.499,00") === 1499);
check("texte sans nombre : null", parsePrix("Prix sur demande") === null && parsePrix("") === null);

console.log("SRC-5 — Shopify (Güzelhome, Monjouet.ma, Vinci cosmétique, Mobilia Home) : 3 produits réels chacun");
for (const k of ["guzelhome", "monjouet", "vincicosmetique", "mobilia"]) {
  const payload = json(`${k}-products.json`);
  const cfg = SOURCES_SRC5[k];
  const { deals, rejets, releves } = parseShopify(payload, k, cfg);
  const disponibles = deals.filter((d) => d.disponible === true);
  check(`${k} : ${payload.products.length} produits lus, ${deals.length} deals, aucun rejet silencieux (${rejets.length})`, deals.length === payload.products.length && rejets.length === 0);
  check(`${k} : lien https://${cfg.domaine}/products/<handle>`, deals.every((d) => d.lien.startsWith(`https://${cfg.domaine}/products/`)));
  const retenus = disponibles.filter(seuil);
  check(`${k} : au moins un deal retenu par SEUIL-1, remise ≤ 80 %`, retenus.length >= 1 && retenus.every((d) => 1 - d.prix_promo / d.prix_normal <= 0.8));
  check(`${k} : un produit sous le SEUIL-1 est présent et rejeté par la règle de remise`, deals.some((d) => d.disponible && !seuil(d)));
  check(`${k} : catégorie jamais « Autre »`, deals.every((d) => d.categorie !== "Autre"));
  check(`${k} : relevés porteurs de la disponibilité`, releves.length > 0 && releves.every((r) => typeof r.disponible === "boolean"));
  const epuises = payload.products.filter((p) => !p.variants.some((v) => v.available));
  if (epuises.length) {
    const d = deals.find((x) => x.lien.endsWith(`/${epuises[0].handle}`));
    check(`${k} : produit épuisé réel (available=false partout) : deal disponible=false → motif « epuise » à l'insertion`, d?.disponible === false && estEpuise(d));
  } else {
    // Aucun produit épuisé dans les 250 premiers produits de ce site (Vinci : 0 sur 34) : cas dérivé d'un produit réel.
    const derive = structuredClone(payload);
    derive.products[0].variants = derive.products[0].variants.map((v) => ({ ...v, available: false }));
    const x = parseShopify(derive, k, cfg).deals[0];
    check(`${k} : épuisé (cas dérivé d'un produit réel, aucun épuisé chez la source) : disponible=false`, x.disponible === false && estEpuise(x));
  }
}
{
  // Plusieurs variantes : la variante disponible ET remisée la moins chère porte l'offre.
  const p = { products: [{ title: "Produit test", handle: "test", product_type: "", vendor: "V", images: [], variants: [
    { price: "100.00", compare_at_price: "200.00", available: false, sku: "A" },
    { price: "150.00", compare_at_price: "200.00", available: true, sku: "B" },
    { price: "120.00", compare_at_price: "240.00", available: true, sku: "C" },
    { price: "90.00", compare_at_price: null, available: true, sku: "D" },
  ] }] };
  const { deals } = parseShopify(p, "mobilia", SOURCES_SRC5.mobilia);
  check("variante : la moins chère des variantes disponibles et remisées (120 → 240)", deals.length === 1 && deals[0].prix_promo === 120 && deals[0].prix_normal === 240);
  const sans = parseShopify({ products: [{ title: "Sans remise", handle: "s", variants: [{ price: "10", compare_at_price: "10", available: true }] }] }, "mobilia", SOURCES_SRC5.mobilia);
  check("compare_at_price = price : pas une promotion, rejeté", sans.deals.length === 0 && sans.rejets.length === 1);
}

console.log("SRC-5 — WooCommerce (Ambiance Design, Lematelas.com) : produits réels");
for (const k of ["ambiance-design", "lematelas"]) {
  const produits = json(`${k}-products.json`);
  const cfg = SOURCES_SRC5[k];
  const { deals, rejets } = parseWoo(produits, k, cfg);
  check(`${k} : ${produits.length} produits, ${deals.length} deal(s), ${rejets.length} rejet(s) motivé(s) (produit variable dont le prix barré égale le prix : pas une promotion)`, deals.length + rejets.length === produits.length && deals.length >= 1 && rejets.every((r) => r.raison.startsWith("prix incohérent")));
  check(`${k} : prix selon currency_minor_unit (0 : dirhams entiers)`, deals.every((d) => { const p = produits.find((x) => x.permalink === d.lien); return p.prices.currency_minor_unit === 0 && d.prix_promo === Number(p.prices.sale_price) && d.prix_normal === Number(p.prices.regular_price); }));
  check(`${k} : au moins un deal retenu par SEUIL-1`, deals.some((d) => d.disponible && seuil(d)));
  const sous = deals.some((d) => !seuil(d));
  const faible = structuredClone(produits);
  faible[0].prices.regular_price = String(Math.round(Number(faible[0].prices.sale_price) * 1.05));
  check(`${k} : un produit sous le SEUIL-1 est rejeté par la règle de remise${sous ? "" : " (cas dérivé : aucun produit réel sous le seuil dans l'échantillon)"}`, sous || !seuil(parseWoo(faible, k, cfg).deals[0]));
  const derive = structuredClone(produits);
  derive[0].is_in_stock = false;
  const x = parseWoo(derive, k, cfg).deals[0];
  check(`${k} : is_in_stock=false (cas dérivé : aucun épuisé dans l'échantillon réel) → disponible=false, motif « epuise »`, x.disponible === false && estEpuise(x));
  check(`${k} : catégorie jamais « Autre »`, deals.every((d) => d.categorie !== "Autre"));
}
{
  // currency_minor_unit = 2 : centimes.
  const p = [{ name: "Produit centimes", permalink: "https://x.ma/p/", is_in_stock: true, prices: { sale_price: "54900", regular_price: "89900", currency_minor_unit: 2 }, categories: [] }];
  const { deals } = parseWoo(p, "lematelas", SOURCES_SRC5.lematelas);
  check("currency_minor_unit 2 : 54900 → 549,00", deals[0].prix_promo === 549 && deals[0].prix_normal === 899);
}

console.log("SRC-5 — PrestaShop (Diamantine Maroc, Excellence, Electrobousfiha) : cartes réelles, sélecteurs figés");
for (const k of ["diamantine", "excellence", "electrobousfiha"]) {
  const cfg = SOURCES_SRC5[k];
  const { deals, rejets, lus, suivante } = parsePrestashop(lire(`${k}-liste.html`), k, cfg, cfg.entrees[0]);
  check(`${k} : ${lus} carte(s) lue(s), ${deals.length} deal(s), ${rejets.length} rejet(s)`, lus >= 1 && deals.length >= 1);
  check(`${k} : prix barré (.regular-price) > prix, liens absolus sans ancre`, deals.every((d) => d.prix_normal > d.prix_promo && d.lien.startsWith(`https://${cfg.domaine}/`) && !d.lien.includes("#")));
  check(`${k} : titres propres`, deals.every((d) => d.titre === d.titre.trim() && !/\s{2,}/.test(d.titre) && d.titre.length >= 3));
  check(`${k} : au moins un deal retenu par SEUIL-1`, deals.some((d) => d.disponible !== false && seuil(d)));
  check(`${k} : catégorie jamais « Autre »`, deals.every((d) => d.categorie !== "Autre"));
  if (k !== "diamantine") check(`${k} : page suivante (rel=next) lue`, suivante === `https://${cfg.domaine}/promotions?page=2`);
}
{
  const cfg = SOURCES_SRC5.diamantine;
  const { deals } = parsePrestashop(lire("diamantine-liste.html"), "diamantine", cfg, cfg.entrees[0]);
  check("diamantine : produit en rupture (classe out-of-stock sur la carte réelle) : disponible=false → motif « epuise »", deals.some((d) => d.disponible === false && estEpuise(d)));
  check("diamantine : prix de la carte réelle 269,00 → 80,70 MAD (−70 %)", deals.some((d) => d.prix_normal === 269 && d.prix_promo === 80.7));
}
{
  const cfg = SOURCES_SRC5.excellence;
  const { deals } = parsePrestashop(lire("excellence-liste.html"), "excellence", cfg, cfg.entrees[0]);
  check("excellence : carte réelle 1 880,00 → 1 316,00 MAD (−30 %)", deals.some((d) => d.prix_normal === 1880 && d.prix_promo === 1316));
}
{
  const cfg = SOURCES_SRC5.electrobousfiha;
  const { deals } = parsePrestashop(lire("electrobousfiha-liste.html"), "electrobousfiha", cfg, cfg.entrees[0]);
  check("electrobousfiha : carte réelle 1 899,00 → 1 199,00 Dh", deals.some((d) => d.prix_normal === 1899 && d.prix_promo === 1199));
  check("electrobousfiha : une remise sous le SEUIL-1 mais économie ≥ 50 DH est retenue (2 199 → 1 899)", deals.some((d) => d.prix_normal === 2199 && seuil(d)));
}
{
  // JSON-LD d'abord : le prix et la disponibilité des données structurées priment sur les sélecteurs.
  const html = `<html><head><script type="application/ld+json">{"@type":"Product","name":"X","url":"https://excellence.ma/a/1-2-x.html","offers":{"@type":"Offer","price":"1000","availability":"https://schema.org/OutOfStock"}}</script></head><body>
  <article class="js-product-miniature"><a class="thumbnail product-thumbnail" href="https://excellence.ma/a/1-2-x.html#/c"></a><h3 class="product-title"><a href="https://excellence.ma/a/1-2-x.html">Produit X</a></h3>
  <div class="product-price-and-shipping"><span class="regular-price">2 000,00 MAD</span><span class="price">1 500,00 MAD</span></div></article></body></html>`;
  check("JSON-LD Product lu (prix, disponibilité)", produitsJsonLd(html).get("excellence.ma/a/1-2-x.html")?.prix === 1000);
  const { deals } = parsePrestashop(html, "excellence", SOURCES_SRC5.excellence, "https://excellence.ma/promotions");
  check("JSON-LD d'abord : prix 1000 (et non 1500 du sélecteur), épuisé d'après le JSON-LD, prix barré du sélecteur", deals.length === 1 && deals[0].prix_promo === 1000 && deals[0].prix_normal === 2000 && deals[0].disponible === false);
}

console.log("SRC-5 — Yves Rocher : microdonnées des cartes réelles");
{
  const cfg = SOURCES_SRC5["yves-rocher"];
  const { deals, lus, rejets } = parseYvesRocher(lire("yves-rocher-liste.html"), "yves-rocher", cfg, cfg.entrees[0]);
  check(`yves-rocher : ${lus} carte(s) réelle(s), ${deals.length} deal(s), prix 89 / barré 99 (microdonnées price / oldPrice)`, deals.length >= 1 && deals.some((d) => d.prix_promo === 89 && d.prix_normal === 99));
  check("yves-rocher : liens absolus https://www.yves-rocher.ma/…, catégorie jamais « Autre »", deals.every((d) => d.lien.startsWith("https://www.yves-rocher.ma/") && d.categorie !== "Autre"));
  check("yves-rocher : −10 DH / −11 % : sous le SEUIL-1 (rejeté par la règle de remise, non par le collecteur)", deals.every((d) => !seuil(d)) && rejets.length === 0);
  check("yves-rocher : produit indisponible (classe « unavailable » de la carte réelle) : disponible=false", deals.some((d) => d.disponible === false));
}

console.log("SRC-5 — fiches : lecteurs (SEO-2f) et fiche inexistante");
{
  const l = (f) => lirePrestashop(lire(f));
  check("Diamantine fiche réelle : 80,70 / barré 269", JSON.stringify(l("diamantine-fiche-869.html")) === JSON.stringify({ disponible: true, prix: 80.7, barre: 269 }));
  check("Diamantine fiche réelle 2 : 349,50 / barré 699", l("diamantine-fiche-1090.html")?.prix === 349.5 && l("diamantine-fiche-1090.html")?.barre === 699);
  check("Excellence fiches réelles : 1 316 / 1 880 et 1 575 / 2 250", l("excellence-fiche-4346.html")?.prix === 1316 && l("excellence-fiche-4346.html")?.barre === 1880 && l("excellence-fiche-4372.html")?.barre === 2250);
  check("Electrobousfiha fiches réelles : 1 119 / 1 499 et 1 199 / 1 899", l("electrobousfiha-fiche-9250.html")?.barre === 1499 && l("electrobousfiha-fiche-7958.html")?.barre === 1899);
  check("fiche inexistante servie en 200 par Diamantine : aucune offre, ce n'est pas une fiche produit", l("diamantine-inexistante-x.html") === null && !ficheProduitPrestashop(lire("diamantine-inexistante-x.html")) && ficheProduitPrestashop(lire("diamantine-fiche-869.html")));
  const yr = lireYvesRocher(lire("yves-rocher-fiche-x.html"));
  check("Yves Rocher fiche réelle : 89 / barré 99, disponible", yr?.prix === 89 && yr?.barre === 99 && yr?.disponible === true);
  check("Yves Rocher fiche inexistante (404) : aucune offre", lireYvesRocher(lire("yves-rocher-inexistante-404.html")) === null);
  const js = JSON.stringify({ variants: [{ price: 29900, compare_at_price: 35900, available: true }, { price: 25000, compare_at_price: 30000, available: false }] });
  const o = lireShopifyJs(js, 299);
  check("Shopify .js : variante disponible au prix de la fiche, barré en centimes → dirhams", o.disponible && o.prix === 299 && o.barre === 359);
  check("Shopify .js : aucune variante disponible → rupture", lireShopifyJs(JSON.stringify({ price: 100, variants: [{ price: 100, available: false }] }), 1).disponible === false);
}

console.log("SRC-5 — expiration (SEO-2f) : fiche inexistante en 404 ou en 200");
{
  const reponse404 = async () => ({ code: 404, urlFinale: "https://x" });
  const deal = (source, lien, prix = 100) => ({ source, lien, prix, categorie: "Maison", age: 1 });
  for (const [source, lien] of [
    ["mobilia", "https://mobilia.ma/products/zz-fidwastafid-inexistant-404"],
    ["guzelhome", "https://guzelhome.ma/products/zz-fidwastafid-inexistant-404"],
    ["lematelas", "https://lematelas.com/produit/zz-fidwastafid-inexistant-404/"],
    ["ambiance-design", "https://ambiance-design.ma/zz-fidwastafid-inexistant-404/"],
    ["excellence", "https://excellence.ma/zz-fidwastafid-inexistant-404.html"],
    ["electrobousfiha", "https://electrobousfiha.com/zz-fidwastafid-inexistant-404.html"],
  ]) {
    const r = await verifierDeal(deal(source, lien), reponse404);
    check(`${source} : fiche inexistante en 404 → disparue de chez l'enseigne`, r.decision === "disparu_enseigne");
  }
  // Diamantine : 200 sans fiche produit → disparu d'après le CONTENU. Une fiche réelle en 200 est conservée.
  const ouvrir200 = (f) => async () => ({ code: 200, urlFinale: "https://diamantine.com/fr/gandoura/99999-1-produit-disparu.html", texte: lire(f) });
  const fantome = await verifierDeal(deal("diamantine", "https://diamantine.com/fr/gandoura/99999-1-produit-disparu.html"), ouvrir200("diamantine-inexistante-x.html"));
  check("diamantine : fiche inexistante en 200 sans bloc prix → disparue (contenu, pas statut HTTP)", fantome.decision === "disparu_enseigne");
  const reelle = await verifierDeal(deal("diamantine", "https://diamantine.com/fr/gandoura/869-12349-x.html", 80.7), async () => ({ code: 200, urlFinale: "https://diamantine.com/fr/gandoura/869-12349-x.html", texte: lire("diamantine-fiche-869.html") }));
  check("diamantine : fiche réelle en 200 : offre lue, prix inchangé → conservée", reelle.decision === "conserve");
  const rupture = await verifierDeal(deal("excellence", "https://excellence.ma/maroquinerie/4346-6082-x.html", 1316), async () => ({ code: 200, urlFinale: "https://excellence.ma/maroquinerie/4346-6082-x.html", texte: lire("excellence-fiche-4346.html").replace("En stock", "Rupture de stock") }));
  check("excellence : « Rupture de stock » sur la fiche → rupture", rupture.decision === "rupture");
  check("identifiants d'URL des dix sources", REGLES.mobilia.identifiant("https://mobilia.ma/products/x") === "x" && REGLES.lematelas.identifiant("https://lematelas.com/produit/matelas/y/") === "y" && REGLES["ambiance-design"].identifiant("https://ambiance-design.ma/z/") === "z" && REGLES["ambiance-design"].identifiant("https://ambiance-design.ma/") === null && REGLES.excellence.identifiant("https://excellence.ma/c/12-6-a.html") === "12" && REGLES["yves-rocher"].identifiant("https://www.yves-rocher.ma/c/corps") === null && REGLES["yves-rocher"].identifiant("https://www.yves-rocher.ma/eco") === "eco");
}

console.log("SRC-5 — collecte (faux réseau, horloge simulée)");
{
  /** Réseau simulé : `corps(url)` rend le texte ; l'horloge avance de l'intervalle de l'hôte à chaque envoi. */
  function monde({ robots = "User-agent: *\nAllow: /", corps, delaiMinMs }) {
    let t = 0;
    const urls = [];
    const client = creerClient({
      essaiSansSignature: true,
      ...(delaiMinMs === undefined ? {} : { delaiMinMs }),
      horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
      envoyer: async (url) => {
        if (url.endsWith("/robots.txt")) return new Response(robots, { status: 200 });
        urls.push(url);
        const r = corps(url);
        return new Response(r.corps, { status: r.statut ?? 200, headers: r.entetes ?? {} });
      },
    });
    const budget = creerBudgetTemps({ maintenant: () => t });
    const lireReseau = (cfg) => async (url, accept) => {
      const res = await client.requeter(url, { headers: { Accept: accept } });
      if (!res.ok) throw new Error(`HTTP ${res.status} sur ${url}`);
      const texte = await res.text();
      return cfg.methode === "woo" ? { corps: texte, totalPages: res.headers.get("x-wp-totalpages") } : texte;
    };
    return { client, budget, urls, lireReseau, temps: () => t };
  }
  const un = json("mobilia-products.json");
  const sans = () => {};

  {
    // Shopify : deux pages pleines, puis une page vide : arrêt à la première page vide.
    const m = monde({ corps: (u) => ({ corps: JSON.stringify(new URL(u).searchParams.get("page") <= 2 ? un : { products: [] }) }) });
    const e = await collecter("mobilia", SOURCES_SRC5.mobilia, { lire: m.lireReseau(SOURCES_SRC5.mobilia), budget: m.budget, journaliser: sans });
    check(`Shopify : lecture jusqu'à la première page vide (${m.urls.length} requêtes de collecte)`, m.urls.length === 3 && e.finCatalogue && !e.partiel && e.lus === un.products.length * 2);
    check("Shopify : pages demandées /products.json?limit=250&page=N, 1 s entre deux requêtes", m.urls[0] === "https://mobilia.ma/products.json?limit=250&page=1" && m.temps() === 3000);
  }
  {
    // 20 pages au plus.
    const m = monde({ corps: () => ({ corps: JSON.stringify(un) }) });
    const e = await collecter("mobilia", SOURCES_SRC5.mobilia, { lire: m.lireReseau(SOURCES_SRC5.mobilia), budget: m.budget, journaliser: sans });
    check("Shopify : 20 pages au plus, plafond signalé", MAX_PAGES.shopify === 20 && m.urls.length === 20 && e.plafond && !e.finCatalogue && !e.partiel);
  }
  {
    // Crawl-delay 60 s : le budget de 15 minutes permet 15 requêtes (la première à t = 60 s après robots.txt).
    const m = monde({ robots: "User-agent: *\nCrawl-delay: 60", corps: () => ({ corps: JSON.stringify(un) }) });
    const e = await collecter("mobilia", SOURCES_SRC5.mobilia, { lire: m.lireReseau(SOURCES_SRC5.mobilia), budget: m.budget, journaliser: sans });
    check(`Crawl-delay 60 s : arrêt à 15 minutes avec ce qui est lu (${m.urls.length} pages), « partiel »`, e.partiel && m.urls.length >= 14 && m.urls.length <= 16 && e.deals.length > 0 && m.client.delais()["mobilia.ma"].intervalleMs === 60_000);
    check("Crawl-delay : le délai n'est jamais réduit (tous les écarts ≥ 60 s)", m.temps() >= (m.urls.length - 1) * 60_000);
  }
  {
    // OFFRES-1 : « CONSOLE » et « COSMO-TV » chez un marchand de meubles.
    const c = (source, titre) => categoriser(source, SOURCES_SRC5[source], titre, []);
    check("magasin de meubles : console et meuble TV en « Maison »", ["CONSOLE", "COSMO-TV", "Console Cortado - Noyer", "Commode"].every((t) => c("mobilia", t) === "Maison" && c("guzelhome", t) === "Maison"));
    check("autres sources : une console reste en « High-Tech »", c("electrobousfiha", "CONSOLE") === "High-Tech");
  }
  {
    // Crawl-delay 2 s : tout est lu dans le budget, non partiel.
    const m = monde({ robots: "User-agent: *\nCrawl-delay: 2", corps: (u) => ({ corps: JSON.stringify(new URL(u).searchParams.get("page") <= 3 ? un : { products: [] }) }) });
    const e = await collecter("mobilia", SOURCES_SRC5.mobilia, { lire: m.lireReseau(SOURCES_SRC5.mobilia), budget: m.budget, journaliser: sans });
    check("Crawl-delay 2 s : catalogue complet dans le budget, non partiel", !e.partiel && e.finCatalogue && m.urls.length === 4);
  }
  {
    // WooCommerce : pagination par x-wp-totalpages.
    const cfg = SOURCES_SRC5.lematelas;
    const produits = json("lematelas-products.json");
    const m = monde({ corps: () => ({ corps: JSON.stringify(produits), entetes: { "x-wp-totalpages": "2" } }) });
    const e = await collecter("lematelas", cfg, { lire: m.lireReseau(cfg), budget: m.budget, journaliser: sans });
    check("WooCommerce : 2 pages (x-wp-totalpages), URL on_sale=true&per_page=100&page=N", m.urls.length === 2 && m.urls[0].endsWith("/wp-json/wc/store/v1/products?on_sale=true&per_page=100&page=1") && e.finCatalogue);
  }
  {
    // Yves Rocher (OFFRES-1) : plusieurs pages, offres en double, page disparue, plan du site le lundi.
    const cfg = SOURCES_SRC5["yves-rocher"];
    const page = lire("yves-rocher-liste.html");
    const base = "https://www.yves-rocher.ma/";
    const lireYr = (corps) => {
      const urls = [];
      return { urls, lire: async (u) => {
        urls.push(u);
        const r = corps(u);
        if (typeof r === "number") throw Object.assign(new Error(`HTTP ${r} sur ${u}`), { statut: r });
        return r;
      } };
    };
    const budget = { epuise: () => false };
    const MARDI = 5, LUNDI = 4;
    const seule = parseYvesRocher(page, "yves-rocher", cfg, base);
    const a = lireYr(() => page);
    const ea = await collecter("yves-rocher", cfg, { lire: a.lire, budget, jour: MARDI, journaliser: sans });
    check(`Yves Rocher : ${a.urls.length} pages lues, une offre vue partout ne compte qu'une fois (relevés compris)`, a.urls.length === 16 && ea.deals.length === seule.deals.length && ea.releves.length === seule.releves.length && !ea.interrompu && ea.plafond === false);
    check("Yves Rocher : les trois pages demandées sont lues, /c/soldes-beaute jamais", ["soldes_50", "promotion-only-web", "promotion_cosmetique"].every((p) => a.urls.includes(base + p)) && !a.urls.some((u) => u.includes("/c/")));
    const b = lireYr((u) => (u.endsWith("/soldes_50") || u.endsWith("/promotion_gd") ? 404 : page));
    const eb = await collecter("yves-rocher", cfg, { lire: b.lire, budget, jour: MARDI, journaliser: sans });
    check("Yves Rocher : deux pages disparues (dont la première) : les 14 autres sont lues, source ni arrêtée ni interrompue", b.urls.length === 16 && !eb.interrompu && eb.disparues.length === 2 && eb.deals.length === seule.deals.length);
    check("Yves Rocher : page disparue : aucune expiration par absence", eb.plafond === true);
    const c = lireYr((u) => (u.endsWith("/soldes_50") ? 403 : page));
    const ec = await collecter("yves-rocher", cfg, { lire: c.lire, budget, jour: MARDI, journaliser: sans });
    check("Yves Rocher : refus (403) en cours de route : lecture arrêtée aussitôt, marquée interrompue", c.urls.length === 3 && ec.interrompu);
    let toutes = null;
    await collecter("yves-rocher", cfg, { lire: lireYr(() => 404).lire, budget, jour: MARDI, journaliser: sans }).catch((e) => (toutes = e.message));
    check("Yves Rocher : toutes les pages disparues : échec signalé, jamais une collecte vide", /aucune page lisible/.test(toutes ?? ""));
    const plan = ["promotion_gd", "offre-cosmetique-privee-01-2027", "promotion_saint_valentin", "coffret_nouveau_parfum", "c/soldes-beaute", "c/soldes-beaute?f=1", "soldes_50?p=2"].map((p) => `<url><loc>${base}${p}</loc></url>`).join("");
    const d = lireYr((u) => (u.endsWith("sitemap.xml") ? `<urlset>${plan}</urlset>` : page));
    const ed = await collecter("yves-rocher", cfg, { lire: d.lire, budget, jour: LUNDI, journaliser: sans });
    check("Yves Rocher, lundi : plan du site relu, seules les deux nouvelles pages de promotions sont ajoutées, après les autres", d.urls.length === 19 && d.urls[16].endsWith("sitemap.xml") && ed.nouvelles.join() === [`${base}offre-cosmetique-privee-01-2027`, `${base}promotion_saint_valentin`].join());
    check("Yves Rocher : un crayon de maquillage est en « Beauté »", (() => {
      const p = parseYvesRocher(page.replaceAll("Eco-Recharge Bain Douche Noix de Coco", "Crayon Sourcils 02. Cendré Crayon 1G"), "yves-rocher", cfg, base);
      return p.releves.some((r) => r.titre.startsWith("Crayon Sourcils") && r.categorie === "Beauté");
    })());
    check("Yves Rocher : « ?s= » retiré du lien, dans les offres et les relevés", (() => {
      const p = parseYvesRocher(page.replaceAll('noix_de_coco"', 'noix_de_coco?s=26792#avis"'), "yves-rocher", cfg, base);
      return p.releves.length === seule.releves.length && [...p.releves, ...p.deals].every((r) => !/[?#]/.test(r.lien));
    })());

    // Pages suivantes (« /liste/page/2/cid/0/sort/8 »), pagination telle qu'elle est écrite sur le site.
    const pagination = (liste, n, derniere) => page.replace("</body>", `<nav class="result-list-products-pagination"><ul class="pagination">${[1, 2, 3, derniere].filter((i) => i <= derniere).map((i) => `<li><a href="/${liste}/page/${i}/cid/0/sort/8">${i}</a></li>`).join("")}${n < derniere ? `<li class="next"><a href="/${liste}/page/${n + 1}/cid/0/sort/8">»</a></li>` : ""}</ul></nav></body>`);
    const suites = parseYvesRocher(pagination("soldes_50", 1, 10), "yves-rocher", cfg, `${base}soldes_50`).suites;
    check("Yves Rocher : 9 pages suivantes déduites de « dernière page 10 », adresse exacte", suites.length === 9 && suites[0] === `${base}soldes_50/page/2/cid/0/sort/8` && suites[8] === `${base}soldes_50/page/10/cid/0/sort/8`, suites);
    check("Yves Rocher : aucune suite sans pagination, depuis une page 2, ou vers une autre liste", seule.suites.length === 0 && parseYvesRocher(pagination("soldes_50", 2, 10), "yves-rocher", cfg, suites[0]).suites.length === 0 && parseYvesRocher(pagination("autre", 1, 10), "yves-rocher", cfg, `${base}soldes_50`).suites.length === 0);
    check("Yves Rocher : un numéro de page aberrant est borné", parseYvesRocher(pagination("soldes_50", 1, 99_999), "yves-rocher", cfg, `${base}soldes_50`).suites.length === 99);
    const neuve = page.replaceAll("eco_recharge_bain_douche_noix_de_coco", "offre_de_la_page_suivante");
    const site = (longueurs, refus = {}) => lireYr((u) => {
      if (refus[u]) return refus[u];
      const [, liste, n] = /^\/([^/]*)(?:\/page\/(\d+))?/.exec(new URL(u).pathname);
      return n ? neuve : longueurs[liste] ? pagination(liste, 1, longueurs[liste]) : page;
    });
    const lus = (m) => m.urls.filter((u) => u.includes("/page/"));
    const passage = (m, jour, b = budget) => collecter("yves-rocher", cfg, { lire: m.lire, budget: b, jour, journaliser: sans });
    {
      const m = site({ soldes_50: 10, promotion_parfum: 3 });
      const e = await passage(m, MARDI);
      check("Yves Rocher : 11 suites, moins que la limite : toutes lues le jour même, offres ajoutées, expiration par absence permise", lus(m).length === 11 && e.deals.some((d) => d.lien.endsWith("offre_de_la_page_suivante")) && e.deals.length === new Set(e.deals.map((d) => d.lien)).size && e.plafond === false);
    }
    {
      const longues = { promotion_cosmetique: 25, soldes_50: 10, promotion_maquillage: 9, promotion_parfum: 3, coffrets_beaute: 3, collection_fin_dannee_2026: 3, promotion_idee_cadeau: 4, promotion_soins_visage: 4, promotion_soin_visage: 4, promotion_solaire: 2 };
      const [m1, m2] = [site(longues), site(longues)];
      const e1 = await passage(m1, MARDI), e2 = await passage(m2, MARDI + 1);
      check("Yves Rocher : 57 suites : 30 au plus par jour, toutes lues en deux jours, aucune deux fois", lus(m1).length <= 30 && lus(m2).length <= 30 && lus(m1).length + lus(m2).length === 57 && new Set([...lus(m1), ...lus(m2)]).size === 57);
      check("Yves Rocher : tant que tout n'est pas lu, aucune expiration par absence", e1.plafond === true && e2.plafond === true);
    }
    {
      const m = site({ soldes_50: 10 }, { [suites[2]]: 403 });
      const e = await passage(m, MARDI);
      check("Yves Rocher : refus (403) sur une suite : lecture arrêtée aussitôt, ce qui est lu est gardé", lus(m).length === 3 && e.interrompu && e.plafond && e.deals.length > seule.deals.length);
      const m2 = site({ soldes_50: 10 }, { [suites[2]]: 404 });
      const e2 = await passage(m2, MARDI);
      check("Yves Rocher : suite disparue (404) : sautée, les autres sont lues, aucune expiration par absence", lus(m2).length === 9 && !e2.interrompu && e2.plafond === true && e2.disparues.length === 1);
      let n = 0;
      const m3 = site({ soldes_50: 10 });
      const e3 = await passage(m3, MARDI, { epuise: () => ++n > 18 });
      check("Yves Rocher : temps épuisé pendant les suites : arrêt propre, partiel, aucune expiration par absence", e3.partiel && e3.plafond && lus(m3).length < 9);
    }
  }
  {
    // PrestaShop : suite par rel=next, arrêt sans suivante ; Crawl-delay 90 s : partiel dès que le budget est épuisé.
    const cfg = SOURCES_SRC5.excellence;
    const page = (n) => lire("excellence-liste.html").replace(/<link rel="next"[^>]*>/, n < 41 ? `<link rel="next" href="https://excellence.ma/promotions?page=${n + 1}">` : "");
    const m = monde({ corps: (u) => ({ corps: page(Number(new URL(u).searchParams.get("page") ?? 1)) }) });
    const e = await collecter("excellence", cfg, { lire: m.lireReseau(cfg), budget: m.budget, journaliser: sans });
    check(`PrestaShop : pages suivies par rel=next jusqu'à 40 (${m.urls.length}), plafond signalé`, m.urls.length === 40 && e.plafond && !e.partiel);
    const m2 = monde({ robots: "User-agent: *\nCrawl-delay: 90", corps: (u) => ({ corps: page(Number(new URL(u).searchParams.get("page") ?? 1)) }) });
    const e2 = await collecter("excellence", cfg, { lire: m2.lireReseau(cfg), budget: m2.budget, journaliser: sans });
    check(`PrestaShop sous Crawl-delay 90 s : ${m2.urls.length} pages en 15 minutes, partiel`, e2.partiel && m2.urls.length >= 9 && m2.urls.length <= 11);
  }
  {
    // Page 1 en échec : source inexploitable (l'erreur remonte, le collecteur sort en erreur) ; page 2 en échec : « interrompu », ce qui est lu est gardé.
    const m = monde({ corps: () => ({ corps: "Forbidden", statut: 403 }) });
    let leve = null;
    try {
      await collecter("mobilia", SOURCES_SRC5.mobilia, { lire: m.lireReseau(SOURCES_SRC5.mobilia), budget: m.budget, journaliser: sans });
    } catch (err) {
      leve = err;
    }
    check("403 sur la page 1 : la source échoue (suspendue pour le run), aucun contournement", leve?.message.includes("HTTP 403") && m.urls.length === 1);
    const m2 = monde({ corps: (u) => (new URL(u).searchParams.get("page") === "1" ? { corps: JSON.stringify(un) } : { corps: "x", statut: 500 }) });
    const e2 = await collecter("mobilia", SOURCES_SRC5.mobilia, { lire: m2.lireReseau(SOURCES_SRC5.mobilia), budget: m2.budget, journaliser: sans });
    check("échec en page 2 : parcours interrompu, la page 1 est gardée", e2.interrompu && e2.deals.length === un.products.length);
  }
}

console.log("SRC-5 — cause « partiel_crawl_delay », trace et séries");
{
  check("classifierCause : partiel avec deals retenus", classifierCause({ retenus: 5, inseres: 5, partielCrawlDelay: true }) === "partiel_crawl_delay");
  check("classifierCause : partiel déjà en base", classifierCause({ retenus: 5, inseres: 0, partielCrawlDelay: true }) === "partiel_crawl_delay");
  check("classifierCause : rien retenu reste « rien_retenu » même partiel", classifierCause({ retenus: 0, inseres: 0, partielCrawlDelay: true }) === "rien_retenu");
  check("classifierCause : sans partiel, inchangé", classifierCause({ retenus: 5, inseres: 5 }) === "ok" && classifierCause({ retenus: 5, inseres: 0 }) === "deja_en_base");
  check("série d'échecs : un run partiel n'est pas un échec (remet la série à zéro)", serieActuelle(["partiel_crawl_delay", "injoignable", "injoignable"]) === null);
  const dossier = mkdtempSync(join(tmpdir(), "src5-"));
  const fichier = join(dossier, "2026-12-14_05-30_mobilia.json");
  const log = console.log;
  console.log = () => {};
  ecrireArchiveEtTrace(fichier, [], { lus: 10, plafondAtteint: true, interrompu: false, enseigne: "mobilia", releves: [], partielCrawlDelay: true, crawlDelayS: 12.5 });
  ecrireArchiveEtTrace(join(dossier, "2026-12-14_05-31_guzelhome.json"), [], { lus: 1, plafondAtteint: false, interrompu: false, enseigne: "guzelhome", releves: [] });
  console.log = log;
  const t = lireTrace(fichier);
  check("trace : partielCrawlDelay et crawlDelayS relus", t.partielCrawlDelay === true && t.crawlDelayS === 12.5);
  const t2 = lireTrace(join(dossier, "2026-12-14_05-31_guzelhome.json"));
  check("trace sans partiel (autres scrapers) : faux et null", t2.partielCrawlDelay === false && t2.crawlDelayS === null);
  rmSync(dossier, { recursive: true, force: true });
}

console.log("SRC-5 — cohérence du registre avec le pipeline");
{
  const RACINE = join(ICI, "..", "..", "..");
  const yml = readFileSync(join(RACINE, ".github", "workflows", "pipeline-quotidien.yml"), "utf8");
  const pkg = JSON.parse(readFileSync(join(ICI, "..", "package.json"), "utf8"));
  const u = (s) => s.replace(/-/g, "_");
  check("dix sources", SLUGS_SRC5.length === 10);
  check("SOURCES_CRON, étapes, hôtes et scripts npm déclarés pour chacune", SLUGS_SRC5.every((s) => SOURCES_CRON.includes(s) && ETAPES_SOURCES[s]?.[0] === `scraping_${u(s)}` && HOTES_SOURCES[s] && pkg.scripts[`scraper-${s}`] === `tsx scraper-src5.mjs ${s}`));
  check("workflow : une étape de scraping et une d'insertion par source, isolées (continue-on-error)", SLUGS_SRC5.every((s) => yml.includes(`id: scraping_${u(s)}\n        continue-on-error: true`) && yml.includes(`id: insertion_${u(s)}\n        if: steps.scraping_${u(s)}.outcome == 'success'\n        continue-on-error: true`)));
  check("la migration 0052 déclare les dix sources", (() => {
    const sql = readFileSync(join(RACINE, "packages", "db", "migrations", "0052_src5_sources_crawl_delay.sql"), "utf8");
    return SLUGS_SRC5.every((s) => sql.includes(`'${s}'`)) && sql.includes("'partiel_crawl_delay'");
  })());
  check("identifiants lus (EAN, SKU, marque) déclarés pour les sources qui les portent", IDENTIFIANTS_PAR_SOURCE.mobilia.includes("ean") && IDENTIFIANTS_PAR_SOURCE.lematelas.includes("sku"));
  check("Electro Bousfiha : apex uniquement (www. sert un certificat non concordant)", SOURCES_SRC5.electrobousfiha.domaine === "electrobousfiha.com" && SOURCES_SRC5.electrobousfiha.entrees.every((e) => new URL(e).hostname === "electrobousfiha.com"));
  check("aucune description d'enseigne dans le registre", SLUGS_SRC5.every((s) => Object.keys(SOURCES_SRC5[s]).every((k) => k !== "description")));
  check("fixtures présentes", readdirSync(F).length >= 20);
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
