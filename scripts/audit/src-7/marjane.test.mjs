// Essais sans réseau de marjane.mjs : `tsx scripts/audit/src-7/marjane.test.mjs`.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { essai, ORIGINE, PAGE } from "./marjane.mjs";

const cle = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
const jouer = async (rep) => {
  const vus = [];
  const b = await essai({ dossier: mkdtempSync(join(tmpdir(), "marjane-")), cle, delaiMinMs: 0, options: { arret: () => null }, envoi: async (url, o) => {
    assert.ok(o.headers.get("signature"), "envoi signé");
    vus.push(url);
    return rep(url);
  } });
  return { b, vus };
};
const html = (t, s = 200, h = {}) => new Response(t, { status: s, headers: { "content-type": "text/html", ...h } });
const robots = (t) => new Response(t, { headers: { "content-type": "text/plain" } });
const carte = (i) => `<article class="product"><a href="/p/${i}-four">Four posable ${i} litres</a><span class="price">1 299,00 DH</span><del>1 499,00 DH</del></article>`;

let r = await jouer((u) => (u === PAGE ? html(`<title>Fours</title><body>${carte(1)}${carte(2)}<script>"<del>9 DH</del>"</script></body>`) : robots("User-agent: *\nAllow: /")));
assert.deepEqual(r.vus, [`${ORIGINE}/robots.txt`, PAGE]);
assert.equal(r.b.fin, null);
assert.equal(r.b.page.prixBarres, 2);
assert.equal(r.b.page.prix, 4);
console.log("page lue :", JSON.stringify(r.b.page));

r = await jouer(() => robots("User-agent: *\nDisallow: /courses-en-ligne"));
assert.equal(r.vus.length, 1);
assert.match(r.b.fin, /interdit par robots/);

r = await jouer(() => html("<title>Attention Required! | Cloudflare</title><body>Sorry, you have been blocked</body>", 403, { server: "cloudflare", "cf-ray": "x" }));
assert.equal(r.vus.length, 1);
assert.equal(r.b.reponses[0].nature.famille, "cloudflare-regle");
assert.match(r.b.reponses[0].texte, /you have been blocked/);

for (const [s, h] of [[302, { location: "https://www.marjane.ma/autre" }], [429, {}], [503, {}], [500, {}], [401, {}], [404, {}], [200, { "cf-mitigated": "challenge" }]]) {
  r = await jouer(() => html("x", s, h));
  assert.equal(r.vus.length, 1, `robots.txt en ${s} : un seul envoi`);
  r = await jouer((u) => (u === PAGE ? html("x", s, h) : robots("")));
  assert.equal(r.vus.length, 2, `page en ${s} : aucun réessai, aucune suite`);
  assert.equal(r.b.reponses.at(-1).statut, s);
  if (h.location) assert.equal(r.b.reponses.at(-1).entetes.location, h.location);
}
console.log("ok");
