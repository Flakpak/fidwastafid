// Inventaire des rayons Bringo (lot SRC-2). Aucun réseau.
import { readFileSync } from "node:fs";
import { choisirRayons, choisirRoulement, differences, formaterListe, inventorier, liensRayons } from "../inventaire-bringo.mjs";
import { creerClient, RefusRobots } from "../robots.mjs";
import { ageInventaire, lireListe, lireRoulement, MAGASIN, MAX_PAGES, NAVIGATION } from "../scraper-bringo.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (err) {
    return err;
  }
};
const produit = (id, prix, avant) =>
  `<div class="box-product" data-cnstrc-item-name="Produit ${id}"><a href="/fr_MA/s/products/p/${id}" onclick='f({"price":${prix},"initial_price":${avant},"discount":0})'></a></div>`;
const lien = (slug) => `<a href="/fr_MA/store/carrefour-hypermarket-carrefour-sidi-maarouf/${slug}">x</a>`;
const pause = async () => {};

console.log("Bringo — liste de rayons");
const texte = readFileSync(new URL("../bringo-categories.txt", import.meta.url), "utf8");
const liste = lireListe(texte);
check("bringo-categories.txt : rayons du magasin, sans paramètre", liste.length > 0 && liste.every((u) => !/[?#]/.test(u)));
check("bringo-categories.txt : plafond respecté, sans doublon", liste.length <= MAX_PAGES && new Set(liste).size === liste.length);
check("bringo-categories.txt : inventaire daté", ageInventaire(texte) !== null);
const tournants = lireRoulement(texte);
check("bringo-categories.txt : roulement sans doublon, distinct des rayons quotidiens", tournants.length > 0 && new Set([...liste, ...tournants]).size === liste.length + tournants.length);
for (const u of [`${MAGASIN}a?page=2`, `${MAGASIN}a?limit=100`, `${MAGASIN}a#b`, `${MAGASIN}a/b`, "https://autre.ma/a", MAGASIN]) {
  check(`liste refusée : ${u}`, (await leve(() => lireListe(u))) !== null);
}
check("âge de l'inventaire", ageInventaire("# Inventaire : 2026-12-01\n", Date.parse("2026-12-09T09:00:00Z")) === 8 && ageInventaire("# rien") === null);

console.log("Bringo — navigation");
const liens = liensRayons(
  `${lien("a")}${lien("a")}${lien("b?page=2")}${lien("c?sorting=x")}${lien("d#e")}${lien("f/g")}<a href="https://autre.ma/z">z</a><a href="javascript:x">j</a>`,
  MAGASIN
);
check("seuls les chemins sans paramètre du magasin sont suivis", liens.join() === "a");

console.log("Bringo — chemin interdit");
const envoyees = [];
const client = creerClient({
  essaiSansSignature: true,
  delaiMinMs: 0, // délai par hôte éprouvé à part (web-bot-auth.test.mjs)
  envoyer: async (url) => {
    envoyees.push(url);
    if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nDisallow: *?page=\nDisallow: */interdit");
    if (url === NAVIGATION) return new Response('<a href="/fr_MA/stores/carrefour-hypermarket/interdit">x</a>');
    return new Response("");
  },
});
const viaClient = async (url) => {
  const r = await client.requeter(url);
  return { status: r.status, html: await r.text() };
};
const refus = await leve(() => inventorier({ lirePage: viaClient, pause }));
check("rayon interdit par robots.txt → erreur, inventaire arrêté", refus instanceof RefusRobots);
check("la requête interdite n'est pas envoyée", !envoyees.some((u) => u.endsWith("/interdit") && u !== NAVIGATION));
check("le refus est signalé", client.incidents.some((i) => i.type === "refus"));
check("paramètre interdit → refusé", !(await client.autorise(`${MAGASIN}a?page=2`)));

console.log("Bringo — inventaire");
const pages = {
  [NAVIGATION]: '<a href="/fr_MA/stores/carrefour-hypermarket/a">a</a><a href="/fr_MA/stores/carrefour-hypermarket/b">b</a>',
  [`${MAGASIN}a`]: produit(1, 80, 100) + produit(2, 80, 100) + produit(3, 50, 50) + lien("c") + lien("a"),
  [`${MAGASIN}b`]: produit(4, 50, 50),
  [`${MAGASIN}c`]: produit(2, 80, 100),
};
const lues = [];
const simule = async (url) => {
  lues.push(url);
  return pages[url] ? { status: 200, html: pages[url] } : { status: 404, html: "" };
};
const inv = await inventorier({ lirePage: simule, pause });
check("parcours en largeur, chaque rayon lu une fois", lues.join() === [NAVIGATION, `${MAGASIN}a`, `${MAGASIN}b`, `${MAGASIN}c`].join());
check("produits et promotions comptés", inv.rayons[0].produits === 3 && inv.rayons[0].promos.length === 2 && inv.nonLus === 0);
check("seuls les rayons en promotion sont retenus", choisirRayons(inv, []).choisis.join() === "a,c");
check("au plafond, la meilleure couverture l'emporte", choisirRayons(inv, [], 1).choisis.join() === "a" && choisirRayons(inv, [], 1).ecartes === 1);
check("plafond de lecture respecté", (await inventorier({ lirePage: simule, pause, max: 1 })).nonLus === 2);
for (const code of [401, 403, 429]) {
  const err = await leve(() => inventorier({ lirePage: async (u) => (u === NAVIGATION ? simule(u) : { status: code, html: "" }), pause }));
  check(`HTTP ${code} → inventaire arrêté`, err?.message.includes(`HTTP ${code}`));
}
check("navigation vide → erreur", (await leve(() => inventorier({ lirePage: async () => ({ status: 200, html: "" }), pause }))) !== null);
const enPanne = async (u) => (u === NAVIGATION ? simule(u) : { status: 500, html: "" });
check("trop de pages illisibles → inventaire rejeté", (await leve(() => inventorier({ lirePage: enPanne, pause })))?.message.includes("rejeté"));

console.log("Bringo — réexamen hebdomadaire");
const { choisis } = choisirRayons(inv, ["b", "c", "disparu"]);
const diff = differences(["b", "c", "disparu"], choisis);
check("rayons ajoutés et retirés", diff.ajoutes.join() === "a" && diff.retires.join() === "b,disparu");
check("un rayon illisible n'est pas retiré", choisirRayons({ rayons: [{ slug: "b", promos: [], illisible: true }], nonLus: 0 }, ["b"]).choisis.join() === "b");
check("un rayon non lu n'est pas retiré", choisirRayons({ rayons: [], nonLus: 3 }, ["b"]).choisis.join() === "b");
check("liste relisible et datée", lireListe(formaterListe(choisis, "2026-12-01")).join() === `${MAGASIN}a,${MAGASIN}c` && ageInventaire(formaterListe([], "2026-12-01")) !== null);
check("roulement : les autres rayons en promotion", choisirRoulement(inv, ["a"]).join() === "c" && choisirRoulement(inv, ["a", "c"]).length === 0);
check("roulement : un rayon illisible ou non lu n'est pas retiré, un rayon sans promotion l'est",
  choisirRoulement({ rayons: [{ slug: "b", promos: [], illisible: true }], nonLus: 0 }, [], ["b", "z"]).join() === "b" &&
    choisirRoulement({ rayons: [], nonLus: 1 }, [], ["z"]).join() === "z" && choisirRoulement(inv, ["a", "c"], ["b"]).length === 0);
const deux = formaterListe(["a"], "2026-12-20", ["c"]);
check("liste à deux parties relisible", lireListe(deux).join() === `${MAGASIN}a` && lireRoulement(deux).join() === `${MAGASIN}c` && lireRoulement(formaterListe(["a"], "2026-12-20")).length === 0);
const wf = readFileSync(new URL("../../../.github/workflows/bringo-inventaire.yml", import.meta.url), "utf8");
check("workflow hebdomadaire", /cron: "\d+ \d+ \* \* \d"/.test(wf) && wf.includes("signaler-robots"));
const quotidien = readFileSync(new URL("../../../.github/workflows/pipeline-quotidien.yml", import.meta.url), "utf8");
const script = readFileSync(new URL("../../../.github/scripts/liste-bringo.sh", import.meta.url), "utf8");
check("la liste ne dépend plus du cache GitHub", ![wf, quotidien].some((t) => /actions\/cache/.test(t)) && [wf, quotidien].every((t) => t.includes("bash .github/scripts/liste-bringo.sh")));
check("même nom d'artefact à l'écriture et à la lecture", /upload-artifact@\S+(?: # v\S+)?\s+with:\s+name: bringo-rayons\s/.test(wf) && script.includes("--name bringo-rayons ") && script.includes("--branch main --status success"));
check("la lecture n'exige que le jeton du run", [wf, quotidien].every((t) => /permissions:\s+actions: read\s+contents: read/.test(t)) && !/secrets\./.test(script));

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
