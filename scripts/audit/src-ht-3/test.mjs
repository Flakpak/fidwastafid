// SRC-HT-3 — essais sans réseau : tsx scripts/audit/src-ht-3/test.mjs
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as L from "./lecture.mjs";
import { executer } from "./complement.mjs";

const cle = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
const rep = (corps, status = 200, headers = {}) => new Response(corps, { status, headers });
let n = 0;
const essai = async (nom, f) => {
  await f();
  n++;
  console.log(`  ✓ ${nom}`);
};
const dossier = () => mkdtempSync(join(tmpdir(), "srcht3-"));

await essai("état du produit : texte affiché seulement", () => {
  const oui = ["État : occasion - comme Neuf", "PC portable d’occasion", "Reconditionné à neuf", "Grade A", "iPhone renewed"];
  const non = ["Ne manquez pas l’occasion de réserver", "idéal pour toutes les occasions", "à l'occasion des soldes", "produit neuf", "tissu upgrade ace"];
  for (const t of oui) assert.ok(L.mentionsEtat(`<body><main><p>${t}</p></main></body>`).length, t);
  for (const t of non) assert.equal(L.mentionsEtat(`<body><main><p>${t}</p></main></body>`).length, 0, t);
  assert.equal(L.mentionsEtat("<nav>PS5 d'occasion</nav><h1>PS5</h1><section class='related products'>PC reconditionné</section>").length, 0);
});
await essai("capacités", () => {
  for (const [t, v] of [["Color: black, Stockage: 12go-1024go", "12/1024 Go"], ["8/256", "8/256 Go"], ["128 Go", "128 Go"], ["1 To", "1 To"], ["Couleur: bleu", null], ["Redmi 15 24/7", null]]) assert.equal(L.capacite(t), v, t);
});
await essai("une offre par capacité, la moins chère en stock", () => {
  const v = [{ parent: 1, capacite: "a", prix: 5, disponible: false }, { parent: 1, capacite: "a", prix: 7, disponible: true }, { parent: 1, capacite: "b", prix: 9, disponible: true }];
  assert.deepEqual(L.parCapacite(v).map((x) => x.prix), [7, 9]);
});
await essai("Decathlon : prix sans centimes", () => {
  const h = '<span data-testid="pagination-info">1 of 54</span><article class="product-card"><h2>Vélo</h2><a href="https://www.decathlon.ma/p/1-2-velo.html"></a><span data-testid="current-price"><span class="u-sr-only">Current price 2 799&nbsp;MAD</span><span>2 799&nbsp;MAD</span></span><span data-testid="price-before-reduction"><span class="u-sr-only">Prix avant 4 499,00 MAD</span><span>4 499,00&nbsp;MAD</span></span></article>';
  const [c] = L.cartesDecathlon(h);
  assert.deepEqual([c.prix, c.barre, L.dernierePageDecathlon(h).derniere], [2799, 4499, 54]);
});
const variante = (id, attr, prix, stock = true) => ({ id, parent: 10, type: "variation", name: "Honor Magic V5", variation: attr, permalink: `https://smartgsm.ma/boutique/honor/magic-v5/?a=${id}`, is_in_stock: stock, prices: { currency_minor_unit: 0, price: String(prix), regular_price: "19900" } });
await essai("SmartGSM : variantes contrôlées, 28 requêtes au plus", async () => {
  const vars = [variante(11, "Stockage: 12go-256go", 11000), variante(12, "Stockage: 16go-512go", 12000), variante(13, "Stockage: 16go-1024go", 13000, false)];
  const vus = [];
  const envoyer = async (u) => {
    vus.push(u);
    if (u.endsWith("/robots.txt")) return rep("");
    if (/type=simple/.test(u)) return rep("[]");
    if (/type=variation/.test(u)) return rep(JSON.stringify(vars), 200, { "x-wp-total": "3" });
    if (/magic-v5/.test(u)) return rep(`<h1>Honor Magic V5</h1><form class="variations_form" data-product_variations='${JSON.stringify(vars.map((v) => ({ variation_id: v.id, display_price: Number(v.prices.price), display_regular_price: v.id === 12 ? 18000 : 19900, is_in_stock: v.is_in_stock })))}'></form>`);
    return rep("<p>Société X SARL, ICE 001234567890123</p>");
  };
  const r = await executer("SmartGSM", dossier(), false, { envoyer, cle, delaiMs: 0 });
  assert.equal(r.gardees.length, 2);
  assert.equal(r.gardees[0].titre, "Honor Magic V5 12/256 Go");
  assert.deepEqual(r.controles.map((c) => c.raison), [null, "prix barré différent sur la fiche"]);
  assert.ok(vus.length <= 28 && vus.length === r.requetes);
});
await essai("inwi : gardée si en stock et achat sans SIM", async () => {
  const carte = (i) => `<div class="c"><h3>Galaxy S2${i} 256 Go</h3><a href="/fr/f${i}">voir</a><del>12 990 DH</del><b>7 999 DH</b></div>`;
  const envoyer = async (u) => {
    if (u.endsWith("/robots.txt")) return rep("");
    const f = /\/f(\d)$/.exec(u)?.[1];
    if (f) return rep(`<h1>Galaxy S2${f} 256 Go</h1><p>7 999 DH</p><del>12 990 DH</del><p>${f === "1" ? "En rupture de stock" : ""}</p><p>${f === "2" ? "avec engagement" : "Smartphone seul"}</p>`);
    return rep(`<div>${[1, 2, 3].map(carte).join("")}</div>`);
  };
  const r = await executer("inwi", dossier(), false, { envoyer, cle, delaiMs: 0 });
  assert.equal(r.candidates, 3);
  assert.deepEqual(r.gardees.map((g) => g.lien), ["https://inwi.ma/fr/f3"]);
});
await essai("premier 403 : arrêt du site", async () => {
  for (const nom of ["Digitronics", "Teleboutique", "Decathlon", "Lattafa Maroc"]) {
    let k = 0;
    const r = await executer(nom, dossier(), false, { cle, delaiMs: 0, envoyer: async (u) => (k++, u.endsWith("/robots.txt") ? rep("") : rep("non", 403)) });
    assert.equal(k, 2, nom);
    assert.ok(r.arret, nom);
  }
});
await essai("audit complet, WooCommerce ou non : 40 requêtes au plus", async () => {
  const produits = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, parent: 0, name: `Infinix Hot ${i} 8/256`, permalink: `https://iboga.ma/produit/p${i}/`, is_in_stock: true, prices: { currency_minor_unit: 0, price: "1000", regular_price: "2000", sale_price: "1000" } }));
  for (const woo of [true, false]) {
    let k = 0;
    const fiche = '<h1>x</h1><del>2 000 DH</del><b>1 000 DH</b>';
    const envoyer = async (u) => {
      k++;
      if (u.endsWith("/robots.txt")) return rep("");
      if (/type=simple/.test(u)) return rep(JSON.stringify(produits), 200, { "x-wp-total": "60" });
      if (/wp-json/.test(u)) return rep("[]", 200, { "x-wp-total": "300" });
      if (/\/p\d+/.test(u)) return rep(fiche);
      if (/inexistant/.test(u)) return rep("", 404);
      return rep(`<html class="${woo ? "woocommerce" : ""}"><a href="/promotions">Promotions</a><a href="/cgv">CGV</a>${woo ? "" : produits.map((p) => `<div><h3>${p.name}</h3><a href="/produit${p.permalink.split("/produit")[1]}">v</a><del>2 000 DH</del><b>1 000 DH</b></div>`).join("")}</html>`);
    };
    const r = await executer("Iboga", dossier(), false, { envoyer, cle, delaiMs: 0 });
    assert.ok(k <= 40, `${k} requêtes`);
    assert.equal(r.controles.length, 10);
    assert.ok(r.controles.every((c) => c.juste && c.prix === 1000 && c.barre === 2000), JSON.stringify(r.controles[0]));
    assert.equal(r.requetes, k);
  }
});
console.log(`\n${n} essais réussis`);
