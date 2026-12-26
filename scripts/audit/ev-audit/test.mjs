// Essai sans réseau : règles de détection et parcours complet sur un faux site.
// Usage : node scripts/audit/ev-audit/test.mjs

import assert from "node:assert/strict";
import { auditer, dansDomaine } from "./audit.mjs";
import { classer, evenementsDe, natureAdresse } from "./regles.mjs";
import { SOURCES } from "./sources.mjs";

assert.deepEqual(evenementsDe("Soldes d'été", "x"), ["soldes"]);
assert.deepEqual(evenementsDe("/collections/black-friday", "x"), ["black-friday"]);
assert.deepEqual(evenementsDe("Spécial Aïd Al-Adha", "x"), ["aid"]);
assert.deepEqual(evenementsDe("عروض رمضان", "x"), ["ramadan"]);
assert.deepEqual(evenementsDe("الدخول المدرسي", "x"), ["rentree"]);
assert.deepEqual(evenementsDe("aide à la pâtisserie, First Aid Beauty, سعيد", "x"), []);
assert.deepEqual(evenementsDe("Consulter mon solde", "inwi"), []);
assert.deepEqual(evenementsDe("Soldes inwi", "inwi"), ["soldes"]);
assert.equal(natureAdresse("https://a.ma/collections/soldes"), "page");
assert.equal(natureAdresse("https://a.ma/products/x", "https://a.ma/sitemap_products_1.xml"), "produit");
assert.equal(natureAdresse("https://a.ma/visage/123-x-black-friday.html"), "produit");
assert.equal(natureAdresse("https://a.ma/blogs/news/ramadan"), "article");
assert.equal(classer([{ type: "page_sitemap" }], null), "A");
assert.equal(classer([{ type: "badge_html" }], null), "B");
assert.equal(classer([{ type: "adresse_produit" }, { type: "texte_accueil" }], null), "C");
assert.equal(classer([{ type: "page_menu" }], "HTTP 403"), "inaccessible");
assert.equal(dansDomaine("https://backend.carrefour.ma/x", "carrefour.ma"), true);
assert.equal(dansDomaine("https://fauxcarrefour.ma/x", "carrefour.ma"), false);
assert.equal(Object.keys(SOURCES).length, 18);
assert.equal(SOURCES.carrefour.accueil, "https://carrefour.ma/");
assert.ok(SOURCES["bringo-casablanca"].pagesHtml.length > 15 && SOURCES["bringo-casablanca"].pagesHtml.every((u) => !u.includes("?")));

const reponse = (corps, status = 200, headers = {}) => new Response(corps, { status, headers });
const site = (pages) => async (url) => (url in pages ? pages[url]() : reponse("", 404));
const sansAttente = { maintenant: () => Date.now(), dormir: async () => {} };
const cfg = { methode: "essai", domaine: "essai.ma", accueil: "https://essai.ma/", categories: ["https://essai.ma/collections.json"], produits: ["https://essai.ma/products.json"] };

const r = await auditer("essai", cfg, {
  horloge: sansAttente,
  essaiSansSignature: true,
  envoyer: site({
    "https://essai.ma/robots.txt": () => reponse("User-agent: *\nDisallow: /prive\nSitemap: https://essai.ma/sitemap.xml\nSitemap: https://ailleurs.com/s.xml"),
    "https://essai.ma/": () => reponse('<a href="/collections/soldes">Soldes</a><a href="/prive">x</a><a href="https://ailleurs.com/ramadan">Ramadan</a>'),
    "https://essai.ma/collections.json": () => reponse(JSON.stringify({ collections: [{ title: "Black Friday", handle: "black-friday" }] })),
    "https://essai.ma/sitemap.xml": () => reponse("<urlset><url><loc>https://essai.ma/pages/ramadan</loc></url></urlset>"),
    "https://essai.ma/products.json": () => reponse(JSON.stringify({ products: [{ title: "Pull", tags: ["rentrée"], body_html: "Aïd" }] })),
  }),
});
assert.equal(r.classe, "A");
assert.ok(r.preuves.some((p) => p.type === "champ_produit_api" && p.champ === "products[].tags[]"));
assert.ok(r.preuves.some((p) => p.type === "description_ou_adresse_produit" && p.evenement === "aid"));
assert.ok(r.preuves.some((p) => p.type === "page_sitemap" && p.evenement === "ramadan"));
assert.deepEqual(r.hotes, ["essai.ma"]);
assert.equal(r.refus_client.length, 0);
assert.ok(r.requetes <= 40);

const acceptes = [];
await auditer("essai", { ...cfg, categories: [], produits: [] }, {
  horloge: sansAttente,
  essaiSansSignature: true,
  envoyer: async (url, options) => {
    if (url === "https://essai.ma/") acceptes.push(new Headers(options.headers).get("accept"));
    return reponse("");
  },
});
assert.deepEqual(acceptes, ["text/html,application/xhtml+xml"]);

const bloque = await auditer("essai", cfg, {
  horloge: sansAttente,
  essaiSansSignature: true,
  envoyer: site({ "https://essai.ma/robots.txt": () => reponse(""), "https://essai.ma/": () => reponse("", 403) }),
});
assert.equal(bloque.classe, "inaccessible");
assert.equal(bloque.requetes, 2);

const redirige = await auditer("essai", cfg, {
  horloge: sansAttente,
  essaiSansSignature: true,
  envoyer: site({ "https://essai.ma/robots.txt": () => reponse(""), "https://essai.ma/": () => reponse("", 301, { location: "https://ailleurs.com/" }) }),
});
assert.ok(redirige.hotes.every((h) => h === "essai.ma"));

console.log("✅ EV-AUDIT : règles et parcours conformes (aucun réseau)");
