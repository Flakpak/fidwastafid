// SRC-9 — essais sans réseau : tsx scripts/audit/src-9/test.mjs
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chiffrerDossier, pagesPreuves, recueillir, suivante } from "./recueil.mjs";
import { dechiffrer } from "./chiffre.mjs";
import * as R from "./regles.mjs";

const cle = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
const rep = (corps, statut = 200, entetes = {}) => new Response(corps, { status: statut, headers: { "content-type": "text/html", ...entetes } });
let n = 0;
const essai = async (nom, f) => (await f(), n++, console.log(`ok ${nom}`));
const lancer = async (cfg, repondre) => {
  const dossier = mkdtempSync(join(tmpdir(), "src9-"));
  const vus = [];
  const envoyer = async (url) => (vus.push(String(url)), /robots\.txt$/.test(url) ? (repondre(url, vus) ?? rep("User-agent: *\nDisallow: /prive/")) : repondre(url, vus));
  const r = await recueillir({ nom: "x", accueil: "https://x.ma/", ...cfg }, { dossier, cle, delaiMs: 0, envoyer, arret: () => null });
  return { r, vus, dossier };
};
const depasse = () => {
  throw Object.assign(new Error("t"), { name: "TimeoutError" });
};

await essai("premier 403 : plus aucune requête", async () => {
  const { r, vus } = await lancer({ pages: ["https://x.ma/a", "https://x.ma/b"] }, (u) => (/robots/.test(u) ? null : rep("non", 403)));
  assert.equal(vus.length, 2);
  assert.match(r.arret, /403/);
});
await essai("robots.txt refusé : rien d'autre n'est demandé", async () => {
  const { vus } = await lancer({}, () => rep("", 403));
  assert.equal(vus.length, 1);
});
await essai("délai dépassé : un seul nouvel essai, page comme robots.txt", async () => {
  const a = await lancer({ pages: ["https://x.ma/a", "https://x.ma/b"] }, (u) => (/robots/.test(u) ? null : depasse()));
  assert.equal(a.vus.length, 3);
  assert.match(a.r.arret, /délai dépassé deux fois/);
  const b = await lancer({}, () => depasse());
  assert.equal(b.vus.length, 2);
});
await essai("budget, robots.txt et adresses interdites respectés", async () => {
  const a = await lancer({ plafond: 5, dejaFaites: 1, reserve: 1, pages: ["https://x.ma/1", "https://x.ma/2", "https://x.ma/3", "https://x.ma/4"] }, (u) => (/robots/.test(u) ? null : rep("ok")));
  assert.equal(a.vus.length, 3);
  const b = await lancer({ interdit: "[?&]view=|/api/", pages: ["https://x.ma/l?view=2", "https://x.ma/api/p", "https://x.ma/prive/p", "https://y.ma/p", "https://x.ma/ok"] }, (u) => (/robots/.test(u) ? null : rep("ok")));
  assert.deepEqual(b.vus.slice(1), ["https://x.ma/ok"]);
});
await essai("redirection vers un autre domaine : jamais suivie", async () => {
  const { vus } = await lancer({ pages: ["https://x.ma/a"] }, (u) => (/robots/.test(u) ? null : rep("", 302, { location: "https://jumia.ma/" })));
  assert.ok(vus.every((u) => u.startsWith("https://x.ma/")));
});
await essai("comparateur sans panier : arrêt après l'accueil", async () => {
  const { r, vus } = await lancer({ doitVendre: true, listes: ["https://x.ma/pc/"] }, (u) => (/robots/.test(u) ? null : rep("<a href='/pc/'>PC</a> Voir l'offre")));
  assert.equal(vus.length, 2);
  assert.match(r.arret, /comparateur/);
});
await essai("WooCommerce : simples puis variantes, pages suivies", async () => {
  const { r, vus } = await lancer({}, (u) => {
    if (/robots/.test(u)) return null;
    if (!/wp-json/.test(u)) return rep("<body class='woocommerce'><a href='/retours/'>Retours</a>");
    return rep(JSON.stringify([{ id: 1 }]), 200, { "x-wp-total": "150", "x-wp-totalpages": /simple/.test(u) ? "2" : "1" });
  });
  assert.equal(r.complet, true);
  assert.equal(r.lus, 3);
  assert.ok(vus.includes("https://x.ma/retours/"));
});
await essai("Shopify : arrêt à la page incomplète", async () => {
  const { r } = await lancer({ sansAccueil: true, plateforme: "shopify" }, (u) => (/robots/.test(u) ? null : rep(JSON.stringify({ products: Array(/page=1$/.test(u) ? 250 : 3).fill({}) }))));
  assert.deepEqual([r.lus, r.complet, r.requetes], [253, true, 3]);
});
await essai("listes : suivantes et rayons de l'accueil", async () => {
  const { r, vus } = await lancer({ listes: ["https://x.ma/promo"], rayons: "poussette" }, (u) => (/robots/.test(u) ? null : rep(/page=2/.test(u) ? "fin" : "<a href='/poussettes'>P</a><a href='/promo?page=2'>2</a>")));
  assert.deepEqual(vus.slice(2), ["https://x.ma/promo", "https://x.ma/promo?page=2", "https://x.ma/poussettes"]);
  assert.equal(r.complet, true);
});
await essai("page suivante : autre chemin et adresse interdite écartés", () => {
  assert.equal(suivante("<a href='/b?page=2'>", "https://x.ma/a"), null);
  assert.equal(suivante("<a href='/a/?density=3&page=3'><a href='/a/?page=3'>", "https://x.ma/a/?page=2", "density="), "https://x.ma/a/?page=3");
  assert.equal(suivante("<a class='next' href='/a/page/2/'>", "https://x.ma/a/"), "https://x.ma/a/page/2/");
});
await essai("pages de preuve : une par genre", () => {
  assert.deepEqual(pagesPreuves("<a href='/c'>Contact</a><a href='/r'>Politique de retour</a><a href='/p/retour'>x</a>", "https://x.ma/", 7), ["https://x.ma/r", "https://x.ma/c"]);
});
await essai("chiffrement : rien de lisible, tout relu avec la clé privée", () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const e = mkdtempSync(join(tmpdir(), "src9e-"));
  const s = mkdtempSync(join(tmpdir(), "src9s-"));
  mkdirSync(join(e, "x"));
  writeFileSync(join(e, "x", "p.json"), "<html>secret</html>");
  chiffrerDossier(e, s, publicKey.export({ type: "spki", format: "pem" }));
  assert.ok(readdirSync(s).every((f) => !readFileSync(join(s, f), "latin1").includes("secret")));
  assert.deepEqual(JSON.parse(dechiffrer(privateKey, readFileSync(join(s, "cle-du-run.txt"), "utf8"), readFileSync(join(s, "0000.enc")))), { nom: "x/p.json", texte: "<html>secret</html>" });
});
await essai("motifs dans l'ordre du pipeline", () => {
  const p = (x) => R.motif({ titre: "PC portable HP", rayon: "", categorie: "High-Tech", prix: 5000, barre: 5500, disponible: true, ...x });
  assert.equal(p({}), null);
  assert.equal(p({ prix: 0 }), "prix_nul");
  assert.equal(p({ barre: 5050 }), "remise_insuffisante");
  assert.equal(p({ disponible: false }), "epuise");
  assert.equal(p({ titre: "PC portable HP reconditionné" }), "non_neuf");
  assert.equal(p({ prix: 1000, barre: 9000 }), "remise_excessive");
});
await essai("familles manquantes, accessoires écartés", () => {
  const f = (t) => R.familleManquante(t);
  assert.equal(f("Poussette Trio Chicco"), "poussette");
  assert.equal(f("Organisateur pour poussette"), null);
  assert.equal(f("Siège auto i-Size 360"), "siège auto");
  assert.equal(f("Oraimo Watch 5 Lite"), "montre");
  assert.equal(f("Bracelet pour Apple Watch"), null);
  assert.equal(f("Ecouteurs sans fil FreePods 4"), "écouteurs");
  assert.equal(f("Coque AirPods Pro"), null);
  assert.equal(f("Xiaomi Redmi Note 14 8Go 256Go"), "téléphone Xiaomi");
  assert.equal(f("Ordinateur portable HP ProBook"), "PC portable");
});
await essai("rapports : 1,15 partout alerte, valeurs variées non", () => {
  const x = Array.from({ length: 20 }, (_, i) => ({ prix: 100 + i * 100, barre: (100 + i * 100) * 1.15 }));
  assert.ok(R.rapports(x).alerte);
  assert.equal(R.rapports(x).valeur, 1.15);
  assert.equal(R.rapports(x.map((p, i) => ({ prix: 100, barre: 110 + i * 7 }))).alerte, false);
});
await essai("tirage reproductible, indépendant de l'ordre", () => {
  const l = Array.from({ length: 50 }, (_, i) => ({ lien: `l${i}` }));
  assert.deepEqual(R.tirer(l, 10, "SRC-9:x"), R.tirer([...l].reverse(), 10, "SRC-9:x"));
  assert.notDeepEqual(R.tirer(l, 10, "SRC-9:x"), R.tirer(l, 10, "SRC-9:y"));
});
await essai("prix gonflé : référence commune, règle du pipeline", () => {
  const g = R.gonfles([{ titre: "HP LaserJet", sku: "9YF82A", prix: 1800, barre: 11709 }, { titre: "HP (4RY26AB)", prix: 100, barre: 150 }], [{ enseigne: "y", titre: "HP LaserJet M211d", sku: "9yf82a", prix: 1700 }]);
  assert.equal(g.length, 1);
  assert.equal(g[0].ailleurs.enseigne, "y");
});
console.log(`${n} essais réussis`);
