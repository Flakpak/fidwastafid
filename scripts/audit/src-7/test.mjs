// SRC-7 — essais sans réseau : tsx scripts/audit/src-7/test.mjs
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleSite } from "../src-ht-2/commun.mjs";
import { auditer, trier, completer } from "./audit.mjs";
import { ouvrirSite } from "./commun.mjs";
import * as S from "./lecture.mjs";

const cle = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
const dossier = mkdtempSync(join(tmpdir(), "src7-"));
const rep = (corps, statut = 200, entetes = {}) => new Response(corps, { status: statut, headers: { "content-type": "text/html", ...entetes } });
const base = { dossier, cle, delaiMs: 0 };
let n = 0;
const essai = async (nom, f) => (await f(), n++, console.log(`ok ${nom}`));

await essai("société : ICE et RC, écritures courantes", () => {
  const s = S.societe("<p>Exploité par X SARL, RC Casablanca n° 108287, I.C.E : 001 725 280 000 041</p>");
  assert.equal(s.ice, "001725280000041");
  assert.equal(s.rc, "108287");
  assert.equal(S.societe("<p>Officiel au Maroc</p>").ice, null);
});
await essai("fiche : variante WooCommerce lue, épuisée, ou non publiée", () => {
  const f = (vars, extra = "") => ({ statut: 200, corps: `<meta property="og:image" content="https://x.ma/i.jpg"><h1>Basket</h1><del>1 000 DH</del><ins>600 DH</ins><form class="variations_form" data-product_variations='${vars}'></form>${extra}` });
  const v = (stock) => JSON.stringify([{ variation_id: 1, display_price: 600, display_regular_price: 1000, is_in_stock: stock, attributes: { t: "42" } }]);
  const d = { lien: "https://x.ma/p", titre: "Basket", prix: 600, barre: 1000 };
  const bonne = S.controlerFiche(f(v(true)), d);
  assert.ok(bonne.juste, bonne.raison);
  assert.equal(bonne.variante.attributs, "42");
  assert.equal(S.controlerFiche(f(v(false)), d).raison, "épuisé");
  assert.equal(S.controlerFiche(f("false", '<button class="single_add_to_cart_button">Ajouter</button>'), d).raison, "variante non lue");
  assert.equal(S.controlerFiche(f(v(true), "<p>Prix avec le code PROMO10</p>"), d).raison, "prix sous condition à relire");
  assert.equal(S.controlerFiche({ statut: 200, corps: `${f(v(true)).corps}<p>Produit reconditionné</p>` }, d).juste, false);
});
await essai("fiche : prix structuré différent refusé, PrestaShop et Shopify lus", () => {
  const p = (o) => `<meta property="og:image" content="/i.jpg"><h1>TV</h1><s>1 000 DH</s> 800 DH<div data-product='${JSON.stringify(o)}'></div>`;
  const d = { lien: "https://x.ma/p", titre: "TV", prix: 800, barre: 1000 };
  assert.ok(S.controlerFiche({ statut: 200, corps: p({ price_amount: 800, price_without_reduction: 1000, quantity: 3 }) }, d).juste);
  assert.match(S.controlerFiche({ statut: 200, corps: p({ price_amount: 850, quantity: 3 }) }, d).raison, /prix absent/);
  const shop = S.varianteShopify('{"id":42,"title":"38","available":true,"price":80000,"compare_at_price":100000},{"id":43,"available":false,"price":1}', 42);
  assert.deepEqual(shop, { prix: 800, barre: 1000, stock: true });
});
await essai("partie 2 : prix « À l'origine », prix barré sans devise, produit simple, stock de la variante", () => {
  const [c] = S.cartesOrigine('<article class="product-miniature"><div class="product-description"><h2 class="product-title"><a href="/a-1.html#/t">Basket</a></h2>530,00 MAD À l\'origine : 1 060,00 MAD</div></article>', "https://x.ma/");
  assert.deepEqual([c.prix, c.barre, c.lien], [530, 1060, "https://x.ma/a-1.html"]);
  const og = '<meta property="og:image" content="/i.jpg">';
  const offre = (id, etat) => `"url":"/products/a?variant=${id}","availability":"http://schema.org/${etat}"${" ".repeat(300)}`;
  const corps = `${og}<script>${offre(1, "OutOfStock")}${offre(2, "InStock")}</script><meta property="product:price:amount" content="1649"><span class="price--compare">Prix normal1,799.00 TTC</span><p>Épuisé</p>`;
  const d = { lien: "https://x.ma/p", titre: "Carte", prix: 1649, barre: 1799, varianteId: 2, nbVariantes: 1 };
  assert.equal(S.controlerFiche({ statut: 200, corps }, d).raison, null);
  assert.equal(S.controlerFiche({ statut: 200, corps }, { ...d, varianteId: 1 }).raison, "épuisé");
  const woo = `${og}<div class="rey-swatches product instock product-type-simple"><del>1 000 DH</del><ins>600 DH</ins><button class="single_add_to_cart_button">Ajouter</button></div>`;
  assert.ok(S.controlerFiche({ statut: 200, corps: woo }, { ...d, prix: 600, barre: 1000 }).juste);
});
await essai("mention de copie : « Type-C » n'en est pas une", () => {
  assert.ok(S.MENTION_COPIE.test("Parfum inspiré de X") && !S.MENTION_COPIE.test("Câble USB Type-C") && !S.MENTION_COPIE.test("Chargeur type C"));
});
for (const [statut, entetes] of [[403, {}], [401, {}], [429, { "retry-after": "0" }], [200, { "cf-mitigated": "challenge" }]]) {
  await essai(`arrêt au premier ${statut}${entetes["cf-mitigated"] ? " avec défi" : ""}, aucune autre requête`, async () => {
    const vus = [];
    const s = ouvrirSite({ nom: `arret-${statut}`, ...base, envoyer: async (u) => (vus.push(u), u.endsWith("robots.txt") ? rep("") : rep("non", statut, entetes)) });
    assert.equal((await s.lire("https://arret.ma/a")).type, "arret");
    assert.equal((await s.lire("https://arret.ma/b")).type, "arret");
    assert.equal(vus.length, 2);
  });
}
await essai("robots.txt respecté, budget jamais dépassé", async () => {
  const vus = [];
  const s = ouvrirSite({ nom: "robots", budget: 3, ...base, envoyer: async (u) => (vus.push(u), rep(u.endsWith("robots.txt") ? "User-agent: *\nDisallow: /non" : "ok")) });
  assert.equal((await s.lire("https://r.ma/non")).type, "robots");
  for (const x of ["a", "b", "c", "d"]) await s.lire(`https://r.ma/${x}`);
  assert.equal(vus.length, 3);
});
await essai("contrôle de la clé non réussi : rien n'est envoyé", async () => {
  process.env.CONTROLE_CLE_EXIGE = "oui";
  const vus = [];
  const s = ouvrirSite({ nom: "cle", ...base, envoyer: async (u) => (vus.push(u), rep("")) });
  await assert.rejects(s.lire("https://c.ma/"));
  assert.equal(vus.length, 0);
  delete process.env.CONTROLE_CLE_EXIGE;
});
const wooProduits = Array.from({ length: 12 }, (_, i) => ({ name: `Robot ${i}`, slug: `p${i}`, permalink: `https://w.ma/produit/p${i}/`, sku: `R${i}`, is_in_stock: true, categories: [{ name: "Robots" }], images: [{ src: "https://w.ma/i.jpg" }], prices: { currency_code: "MAD", currency_minor_unit: 2, sale_price: "60000", regular_price: "100000" } }));
const wooServeur = (vus) => async (u) => {
  vus.push(u);
  const { pathname: p, search } = new URL(u);
  if (p === "/robots.txt") return rep("User-agent: *\nDisallow: /cart");
  if (p.startsWith("/wp-json")) return /on_sale/.test(search) ? rep(JSON.stringify(wooProduits), 200, { "x-wp-total": "12", "x-wp-totalpages": "1" }) : rep("[]", 200, { "x-wp-total": "100" });
  if (p === "/i.jpg") return rep("x", 200, { "content-type": "image/webp" });
  if (p === "/mentions-legales") return rep("<p>X SARL, ICE 001725280000041</p>");
  if (p.startsWith("/produit/p") && !/inexistant/.test(p)) return rep('<meta property="og:image" content="https://w.ma/i.jpg"><h1>Robot</h1><del>1 000 DH</del> 600 DH<button class="single_add_to_cart_button">Ajouter</button>');
  return p === "/" ? rep('<html class="woocommerce"><a href="/mentions-legales">Mentions légales</a>') : rep("", 404);
};
await essai("audit complet WooCommerce : 40 requêtes au plus, 10 fiches, société, photo", async () => {
  const vus = [];
  const r = await auditer({ nom: "Woo", accueil: "https://w.ma/", categorieDefaut: "Électroménager" }, { ...base, envoyer: wooServeur(vus) });
  assert.equal(r.justes, 10, JSON.stringify(r.fiches[0]));
  assert.equal(r.gardees, 12);
  assert.equal(r.ice, "001725280000041");
  assert.equal(r.ficheInexistante.statut, 404);
  assert.equal(r.photo.format, "image/webp");
  assert.equal(r.faussePromo.alertePart, false);
  assert.ok(r.dureeCollecteS > 0 && vus.length === r.requetes && vus.length <= 40);
});
await essai("tri : 8 requêtes au plus", async () => {
  const vus = [];
  const r = await trier({ nom: "WooTri", accueil: "https://w.ma/", categorieDefaut: "Mode" }, { ...base, envoyer: wooServeur(vus) });
  assert.equal(r.promotionsAnnoncees, 12);
  assert.ok(vus.length <= 8 && r.ice);
});
await essai("second passage : seulement les adresses listées", async () => {
  const vus = [];
  const r = await completer({ nom: "WooBis", budget: 5, fiches: [{ lien: "https://w.ma/produit/p1/", titre: "Robot", prix: 600, barre: 1000 }], legales: ["https://w.ma/mentions-legales"] }, { ...base, envoyer: wooServeur(vus) });
  assert.equal(r.justes, 1);
  assert.equal(vus.length, 3);
});
await essai("site sans prix : passes 1, 3 et 4, puis pages HTML", async () => {
  const r = await auditer({ nom: "Vide", accueil: "https://v.ma/ma/", prefixe: "/ma/", passes: true, categorieDefaut: "High-Tech", api: ["https://v.ma/api/x"] }, { ...base, envoyer: async (u) => {
    const p = new URL(u).pathname;
    if (p === "/robots.txt") return rep("Sitemap: https://v.ma/s.xml");
    if (p === "/s.xml") return rep("<urlset><url><loc>https://v.ma/ma/produit/a</loc></url></urlset>");
    if (p === "/main.js") return rep('charger("/api/products?x=1")');
    if (p === "/ma/produit/a") return rep('<script type="application/ld+json">{"@type":"Product","name":"A","offers":{"price":100}}</script>');
    return p === "/ma/" ? rep('<script src="/main.js"></script>') : rep("", 404);
  } });
  assert.ok(r.passes.prixLus && r.passes.passe1.points.includes("/api/products?x=1") && r.passes.passe1.appels.length === 1);
});
await essai("SRC-8 : pages seulement, jamais /graphql, prix par sélecteurs", async () => {
  const vus = [];
  const carte = { el: ".product-item", titre: ".product-item-name", lien: "a.product-item-link", prix: "[data-price-type=finalPrice]", barre: "[data-price-type=oldPrice]" };
  const page = '<script>Magento_Theme</script><li class="product-item"><strong class="product-item-name"><a class="product-item-link" href="/f">Machine Pixie</a></strong><span data-price-type="finalPrice" data-price-amount="1299"></span><span data-price-type="oldPrice" data-price-amount="1699"></span></li>';
  const r = await auditer({ nom: "Mag", accueil: "https://m.ma/", categorieDefaut: "Électroménager", htmlSeul: true, listesSeules: true, carte, listes: ["https://m.ma/machines"] }, { ...base, envoyer: async (u) => { vus.push(u); return new URL(u).pathname === "/robots.txt" ? rep("User-agent: *") : rep(page); } });
  assert.equal(r.gardees, 1);
  assert.ok(!vus.some((u) => /graphql/.test(u)));
});
await essai("listes : aucun doublon, plafonds", () => {
  for (const f of ["partie-1.json", "tri-revendeurs.json", "partie-2.json", "complement-src-8.json"]) {
    const { sites } = JSON.parse(readFileSync(new URL(`./${f}`, import.meta.url), "utf8"));
    assert.equal(new Set(sites.map((s) => s.nom)).size, sites.length);
    assert.equal(new Set(sites.map((s) => cleSite(s.accueil))).size, sites.length);
  }
});
console.log(`\n${n} essais réussis`);
