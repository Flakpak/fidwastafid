// Parcours Bringo sans paramètre (lot SRC-1). Aucun réseau.
import { readFileSync } from "node:fs";
import { aUneSuite, MAX_PAGES, parcourir, preparerParcours } from "../scraper-bringo.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const B = "https://www.bringo.ma/fr_MA/store/s/";
const produit = (id, prix, avant) =>
  `<div class="box-product" data-cnstrc-item-name="Produit ${id}"><a href="/fr_MA/s/products/p/${id}" onclick='f({"price":${prix},"initial_price":${avant},"discount":0})'></a></div>`;

console.log("Bringo — parcours");
const p = preparerParcours([`${B}a?limit=100`, `${B}a?page=2&limit=100`, `${B}a`, `${B}b?sorting=x#y`]);
check("paramètres retirés, doublons fusionnés", p.pages.join() === `${B}a,${B}b` && !p.tronque);
const trop = preparerParcours(Array.from({ length: MAX_PAGES + 1 }, (_, i) => B + i));
check("plafond conservé", trop.pages.length === MAX_PAGES && trop.tronque);
const lignes = readFileSync(new URL("../bringo-categories.txt", import.meta.url), "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
check("bringo-categories.txt : aucune URL à paramètre", lignes.length > 0 && lignes.every((l) => !new URL(l).search));

const lues = [];
const r = await parcourir([`${B}a?page=2`, `${B}b`, `${B}c`], {
  pause: async () => {},
  lirePage: async (url) => {
    lues.push(url);
    if (url.endsWith("/b")) throw new Error("HTTP 500");
    return produit(1, 8000, 10000) + (url.endsWith("/c") ? produit(2, 5000, 5000) : "");
  },
});
check("aucune requête avec paramètre", lues.length === 3 && lues.every((u) => !u.includes("?")));
check("une page en échec n'arrête pas les autres", r.interrompu && lues.at(-1) === `${B}c`);
check("anti-boucle : produit déjà vu compté une fois", r.tous.length === 2 && r.lus === 3);
check("prix et prix barré en dirhams", r.tous[0].prix_promo === 80 && r.tous[0].prix_normal === 100);
check("rayon sans suite → plafond non atteint", r.plafondAtteint === false);
check("rayon paginé → suite détectée", aUneSuite('<a href="/x?page=2">') && aUneSuite('<a href="/x?limit=20&amp;page=2">') && !aUneSuite('<a href="/x?limit=20">'));

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
