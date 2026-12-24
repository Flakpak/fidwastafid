// Lien produit carrefour.ma (correctif du 01/12/2026). Aucun réseau.
import { apiCarrefour, estAncienLien, lienCarrefour, slugCarrefour } from "../_lib/lienCarrefour.mjs";
import { creerClient, RefusRobots } from "../robots.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const B = "https://carrefour.ma/produit/?produit=";

check("slug simple", lienCarrefour("fer-a-repasser-lucky") === `${B}fer-a-repasser-lucky`);
check("accents", lienCarrefour("cafetière-été") === `${B}cafeti%C3%A8re-%C3%A9t%C3%A9`);
check("espaces", lienCarrefour("four 50 l") === `${B}four%2050%20l`);
check("caractères spéciaux", lienCarrefour('led-65"&x=1#a?b/c+d%') === `${B}led-65%22%26x%3D1%23a%3Fb%2Fc%2Bd%25`);
for (const s of ["simple", "cafetière-été", "four 50 l", 'led-65"&x=1#a?b/c+d%']) {
  check(`aller-retour : ${s}`, slugCarrefour(lienCarrefour(s)) === s);
}
check("ancien lien → slug", slugCarrefour("https://carrefour.ma/produits/four-lucky") === "four-lucky");
for (const l of ["https://carrefour.ma/", "https://carrefour.ma/produit/", "https://carrefour.ma/categories/x", "https://www.bringo.ma/produits/x", "pas une url", null]) {
  check(`pas une page produit : ${l}`, slugCarrefour(l) === null);
}
check("ancien format reconnu, nouveau non", estAncienLien("https://carrefour.ma/produits/x") && !estAncienLien(lienCarrefour("x")) && !estAncienLien("https://www.bringo.ma/produits/x") && !estAncienLien(null));
check("API du slug", apiCarrefour("four 50") === "https://backend.carrefour.ma/api/products/slug/four%2050");

const envoyees = [];
const client = creerClient({
  essaiSansSignature: true,
  delaiMinMs: 0, // délai par hôte éprouvé à part (web-bot-auth.test.mjs)
  envoyer: async (url) => {
    envoyees.push(url);
    return new Response(url.endsWith("/robots.txt") ? "User-agent: *\nDisallow: /produit/" : "");
  },
});
let refus = null;
await client.requeter(lienCarrefour("x")).catch((e) => (refus = e));
check("robots.txt interdit /produit/ → refusé, non envoyé", refus instanceof RefusRobots && !envoyees.includes(lienCarrefour("x")) && !(await client.autorise(lienCarrefour("x"))));

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
