// SRC-HT-2 — essais sans réseau : tsx scripts/audit/src-ht-2/test.mjs
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleSite, natureBlocage, ouvrirSite } from "./commun.mjs";
import * as A from "./analyse.mjs";

process.env.AUDIT_ETAT = mkdtempSync(join(tmpdir(), "srcht2-"));
const { auditer, simuler, ficheInexistante, repartir, lireListe } = await import("./nouvelles.mjs");
const cle = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
let n = 0;
const essai = async (nom, f) => {
  await f();
  n++;
  console.log(`  ✓ ${nom}`);
};

await essai("montants", () => {
  for (const [t, v] of [["1 299,00", 1299], ["1,299.00", 1299], ["1.299", 1299], ["12 999", 12999], ["89.5", 89.5], ["249", 249]]) assert.equal(A.parseMontant(t), v, t);
  assert.deepEqual(A.montantsTexte("Prix 1 299,00 DH au lieu de 1 599 Dhs, MAD 99.00"), [1299, 1599, 99]);
});
await essai("domaine enregistré", () => {
  assert.equal(cleSite("https://www.boutika.co.ma/x"), "boutika.co.ma");
  assert.equal(cleSite("https://ma.mojaa.com/"), "mojaa.com");
});
await essai("nature des blocages", () => {
  assert.equal(natureBlocage(403, { server: "cloudflare", "cf-mitigated": "challenge" }).famille, "cloudflare-defi");
  assert.match(natureBlocage(403, { server: "cloudflare" }, "error code: 1010").detail, /1010/);
  assert.equal(natureBlocage(403, { server: "cloudflare" }, "Sorry, you have been blocked").famille, "cloudflare-regle");
  assert.equal(natureBlocage(403, { server: "AkamaiGHost" }).famille, "autre-pare-feu");
  assert.equal(natureBlocage(403, { server: "nginx" }).famille, "application");
  assert.equal(natureBlocage(200, { server: "cloudflare" }, "<script src='/cdn-cgi/challenge-platform/h/b'>").famille, "aucun");
});
await essai("familles", () => {
  const cas = {
    "Apple iPhone 16 128Go Noir": "iPhone", "Coque iPhone 16 silicone": null, "Verre trempé pour iPhone 15": null, "Samsung Galaxy A56 8Go 256Go": "Samsung", "Samsung Galaxy Watch 7": null,
    "Smart TV Samsung 55 pouces": null, "Xiaomi Redmi Note 14 8/256": "Xiaomi", "Redmi Buds 6": null, "Honor X9c 256 Go": "Honor", "Infinix Hot 50 128Go": "Infinix", "iPad Air 11 M3 128Go": "tablette",
    "PC Portable HP 15 i5": "PC portable", "Sac pour PC portable 15": null, "Console PlayStation 5 Slim": "console", "Manette PS5 DualSense": null, "Lattafa Asad Eau de Parfum 100ml": "parfum",
    "Gel douche parfum vanille": "soin", "CeraVe Crème hydratante 340g": "soin", "Baskets Adidas Samba": "baskets", "Djellaba homme mlifa": "caftan ou djellaba",
  };
  for (const [t, f] of Object.entries(cas)) assert.equal(A.famille(t), f, t);
  assert.ok(A.estOccasion("iPhone 13 reconditionné"));
  assert.ok(!A.estOccasion("iPhone 13 neuf"));
});
await essai("cartes et contrôle d'une fiche", () => {
  const html = `<body><ul><li class="p"><a href="/p/a.html"><h3>Produit Alpha</h3></a><span class="old-price">1 599,00 DH</span><span>1 299,00 DH</span></li><li class="p"><a href="/p/b.html"><h3>Produit Beta</h3></a><del>200 DH</del><ins>99 DH</ins></li></ul></body>`;
  const c = lireListe(html, "https://x.ma/promos", { accueil: "https://x.ma/", categorieDefaut: "Autre" }).produits;
  assert.deepEqual(c.map((p) => [p.titre, p.prix, p.barre, p.lien]), [["Produit Alpha", 1299, 1599, "https://x.ma/p/a.html"], ["Produit Beta", 99, 200, "https://x.ma/p/b.html"]]);
  const d = { prix_promo: 1299, prix_normal: 1599, lien: "https://x.ma/p/a.html" };
  const fiche = (corps, statut = 200) => A.verifierFiche({ statut, corps }, d);
  assert.equal(fiche("<h1>Alpha</h1><del>1 599,00 DH</del><b>1 299,00 DH</b>").juste, true);
  assert.equal(fiche("<h1>Alpha</h1><b>1 299,00 DH</b>").raison, "prix barré absent de la fiche");
  assert.equal(fiche("<h1>Alpha</h1><del>1 599 DH</del><b>1 399 DH</b>").raison, "prix actuel absent de la fiche");
  assert.equal(fiche("", 404).juste, false);
});
await essai("fiche inexistante et répartition", () => {
  assert.equal(ficheInexistante("https://x.ma/product/abc/"), "https://x.ma/product/produit-inexistant-essai/");
  assert.equal(ficheInexistante("https://x.ma/tv/12-abc.html"), "https://x.ma/tv/99999999-produit-inexistant-essai.html");
  assert.deepEqual(repartir([1, 2, 3], 10), [1, 2, 3]);
  assert.equal(repartir(Array.from({ length: 95 }, (_, i) => i), 10).at(-1), 94);
});

const reponse = (corps, statut = 200, h = {}) => new Response(corps, { status: statut, headers: h });
await essai("premier 403 : une seule requête, plus rien ensuite", async () => {
  const vus = [];
  const s = ouvrirSite({ nom: "bloque", budget: 3, dossier: process.env.AUDIT_ETAT, cle, delaiMs: 0, envoyer: async (u) => (vus.push(u), reponse("non", 403)) });
  await s.verifierSignature();
  assert.equal(vus.length, 0);
  assert.equal((await s.robots("https://bloque.ma/")).statut, 403);
  assert.ok((await s.lire("https://bloque.ma/")).erreur);
  assert.equal(vus.length, 1);
});
await essai("signature impossible : rien n'est envoyé", async () => {
  const vus = [];
  const s = ouvrirSite({ nom: "nonsigne", budget: 3, dossier: process.env.AUDIT_ETAT, cle: "", delaiMs: 0, envoyer: async (u) => (vus.push(u), reponse("")) });
  await assert.rejects(s.verifierSignature());
  await s.lire("https://nonsigne.ma/");
  assert.equal(vus.length, 0);
});
await essai("hôte interdit et plafond", async () => {
  const vus = [];
  const s = ouvrirSite({ nom: "plafond", budget: 3, dossier: process.env.AUDIT_ETAT, cle, delaiMs: 0, envoyer: async (u) => (vus.push(u), u.endsWith("/vers") ? reponse("", 302, { location: "https://www.jumia.ma/" }) : reponse("ok")) });
  await s.verifierSignature();
  await s.robots("https://plafond.ma/");
  assert.equal((await s.lire("https://plafond.ma/vers")).statut, undefined);
  await s.lire("https://plafond.ma/a");
  assert.equal((await s.lire("https://plafond.ma/b")).type, "budget");
  assert.ok(vus.length === 3 && vus.every((u) => !u.includes("jumia")));
});
await essai("rythme : intervalle respecté entre deux envois", async () => {
  const t = [];
  const s = ouvrirSite({ nom: "rythme", budget: 5, dossier: process.env.AUDIT_ETAT, cle, delaiMs: 300, envoyer: async () => (t.push(Date.now()), reponse("ok")) });
  await s.verifierSignature();
  await s.robots("https://rythme.ma/");
  await s.lire("https://rythme.ma/a");
  await s.lire("https://rythme.ma/b");
  assert.ok(t.length === 3 && t[1] - t[0] >= 280 && t[2] - t[1] >= 280, String(t));
});

const produitsWoo = Array.from({ length: 30 }, (_, i) => ({ name: i < 5 ? `Apple iPhone 1${i} 128Go` : `Coque modèle ${i}`, slug: `p${i}`, permalink: `https://boutique.ma/product/p${i}/`, sku: `SKU${i}A9`, is_in_stock: i !== 7, categories: [{ name: "Smartphones" }], images: [{ src: "https://boutique.ma/i.jpg" }], prices: { currency_code: "MAD", currency_minor_unit: 2, sale_price: "60000", regular_price: "100000" } }));
await essai("site WooCommerce complet : candidat A, 40 requêtes au plus, simulation", async () => {
  const vus = [];
  const envoyer = async (u) => {
    vus.push(u);
    const { pathname: p, search } = new URL(u);
    if (p === "/robots.txt") return reponse("User-agent: *\nDisallow: /cart");
    if (p.startsWith("/wp-json")) return /on_sale/.test(search) ? reponse(JSON.stringify(produitsWoo), 200, { "x-wp-total": "30", "x-wp-totalpages": "1" }) : reponse("[]", 200, { "x-wp-total": "200" });
    if (p.startsWith("/product/p")) return p.includes("inexistant") ? reponse("", 404) : reponse("<h1>x</h1><del>1 000,00 DH</del><ins>600,00 DH</ins>");
    if (p === "/cgv") return reponse("<p>Toute extraction automatisée est interdite.</p><p>Société X SARL, Casablanca, ICE 001234567890123</p>");
    return reponse('<html class="woocommerce"><title>Boutique</title><a href="/cgv">CGV</a><p>199 DH</p></html>');
  };
  const cfg = { nom: "Boutique", groupe: "telephones", accueil: "https://boutique.ma/", listes: [], categorieDefaut: "High-Tech" };
  const r = await auditer(cfg, { envoyer, cle, delaiMs: 0 });
  assert.equal(r.proposition, "candidat A", JSON.stringify(r.reserves));
  assert.equal(r.gardees, 29);
  assert.equal(r.justes, 10);
  assert.equal(r.familles.gardees.iPhone, 5);
  assert.equal(r.ficheInexistante.statut, 404);
  assert.equal(r.cgu.clauses[0].type, "collecte");
  assert.ok(vus.length <= 40 && vus.length === r.requetes);
  const [s] = simuler([r]);
  assert.equal(s.entrees, 29);
  assert.equal(s.rejets.epuise, 1);
});
await essai("site Shopify : catalogue entier en promotion mis de côté", async () => {
  const produits = Array.from({ length: 20 }, (_, i) => ({ title: `Parfum ${i}`, handle: `h${i}`, product_type: "Parfum", tags: [], images: [], variants: [{ available: true, price: "100.00", compare_at_price: "300.00", sku: "" }] }));
  const envoyer = async (u) => {
    const { pathname: p } = new URL(u);
    if (p === "/robots.txt") return reponse("");
    if (p === "/products.json") return reponse(JSON.stringify({ products: produits }));
    if (p === "/") return reponse('<script>Shopify.currency = {"active":"MAD"}; Shopify.theme</script><p>ICE 001234567890123</p>');
    return reponse("<h1>x</h1><s>300 DH</s><b>100 DH</b>");
  };
  const r = await auditer({ nom: "Shop", groupe: "beaute", accueil: "https://shop.ma/", listes: [], categorieDefaut: "Beauté" }, { envoyer, cle, delaiMs: 0 });
  assert.equal(r.partEnPromotion, 1);
  assert.equal(r.proposition, "à relire");
});
await essai("listes : aucun doublon, aucune enseigne interdite", () => {
  for (const f of ["bloques.json", "nouvelles.json"]) {
    const l = JSON.parse(readFileSync(new URL(`./${f}`, import.meta.url), "utf8"));
    assert.equal(new Set(l.map((c) => c.nom)).size, l.length);
    assert.equal(new Set(l.map((c) => cleSite(c.accueil))).size, l.length);
    assert.ok(l.every((c) => !/jumia|api\.marjanemall/.test(JSON.stringify(c))));
  }
});
console.log(`\n${n} essais réussis`);
