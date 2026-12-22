// Essais du module d'accès au stockage des images (DATA-4b) : les MÊMES cas sur les deux moteurs.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir, symlink, writeFile, mkdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { creerStockage, lireMoteur, cleValide, estWebp, empreinte } from "../lib/stockageImages.mjs";

const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([4, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(24, 7)]);
const WEBP2 = Buffer.concat([Buffer.from("RIFF"), Buffer.from([4, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(40, 9)]);
const CLE = "deals/abc23defgh.webp";

// Supabase simulé en mémoire (même comportement observé que apps/web/tests/stockageSimule.ts)
function supabaseSimule() {
  const objets = new Map();
  const appels = [];
  const f = async (url, init = {}) => {
    const m = /\/storage\/v1\/object\/(?:public\/)?deals-images\/(.+)$/.exec(String(url));
    const methode = (init.method ?? "GET").toUpperCase();
    appels.push(`${methode} ${m?.[1]}`);
    if (!m) throw new Error("appel non servi");
    const cle = m[1];
    if (methode === "POST") { objets.set(cle, Buffer.from(init.body)); return new Response("{}", { status: 200 }); }
    if (methode === "GET" || methode === "HEAD") {
      const o = objets.get(cle);
      if (!o) return new Response("{}", { status: 404 });
      return new Response(methode === "HEAD" ? null : o, { status: 200, headers: { "content-length": String(o.length) } });
    }
    if (methode === "DELETE") {
      if (!objets.delete(cle)) return new Response(JSON.stringify({ code: "NoSuchKey" }), { status: 400 });
      return new Response("{}", { status: 200 });
    }
    throw new Error("méthode non servie");
  };
  return { f, objets, appels };
}

async function moteurs(t) {
  const dossier = await mkdtemp(join(tmpdir(), "stockage-"));
  t.after(() => rm(dossier, { recursive: true, force: true }));
  const sim = supabaseSimule();
  return [
    ["supabase", creerStockage({ SUPABASE_URL: "https://x.supabase.test", SUPABASE_SECRET_KEY: "k" }, { fetch: sim.f })],
    ["disque", creerStockage({ STOCKAGE_IMAGES: "disque", STOCKAGE_IMAGES_DOSSIER: dossier })],
  ].map(([n, m]) => [n, m, dossier]);
}

test("choix du moteur : défaut supabase, valeur inconnue = erreur", () => {
  assert.equal(lireMoteur({}), "supabase");
  assert.equal(lireMoteur({ STOCKAGE_IMAGES: "" }), "supabase");
  assert.equal(lireMoteur({ STOCKAGE_IMAGES: "disque" }), "disque");
  assert.throws(() => lireMoteur({ STOCKAGE_IMAGES: "s3" }), /inconnu/);
  assert.throws(() => creerStockage({ STOCKAGE_IMAGES: "Disque" }), /inconnu/);
});

test("mêmes cas sur les deux moteurs : écrire, lire, taille, remplacer, supprimer, absent", async (t) => {
  for (const [nom, s] of await moteurs(t)) {
    assert.equal(await s.lire(CLE), null, `${nom} : lecture d'une clé absente`);
    assert.equal(await s.taille(CLE), null, `${nom} : taille d'une clé absente`);
    await s.ecrire(CLE, WEBP);
    assert.ok((await s.lire(CLE)).equals(WEBP), `${nom} : relecture identique`);
    assert.equal(await s.taille(CLE), WEBP.length, `${nom} : taille`);
    await s.ecrire(CLE, WEBP2);
    assert.ok((await s.lire(CLE)).equals(WEBP2), `${nom} : remplacement`);
    assert.equal(await s.supprimer(CLE), "supprime", `${nom} : suppression`);
    assert.equal(await s.supprimer(CLE), "absent", `${nom} : déjà absent, pas un échec`);
    assert.equal(await s.lire(CLE), null, `${nom} : lecture après suppression`);
  }
});

test("disque : sous-dossier par deux premiers caractères, aucun fichier temporaire, droits", async (t) => {
  const [, s, dossier] = (await moteurs(t))[1];
  await s.ecrire(CLE, WEBP);
  assert.deepEqual(await readdir(join(dossier, "ab")), ["abc23defgh.webp"]);
  assert.deepEqual(await s.lister(), [CLE]);
  if (process.platform !== "win32") assert.equal((await stat(join(dossier, "ab", "abc23defgh.webp"))).mode & 0o777, 0o640);
});

test("disque : type contrôlé par les premiers octets", async (t) => {
  const [, s, dossier] = (await moteurs(t))[1];
  await assert.rejects(s.ecrire(CLE, Buffer.from("MZ exécutable renommé .webp")), /WebP/);
  await assert.rejects(s.ecrire(CLE, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), /WebP/);
  assert.equal(estWebp(WEBP), true);
  assert.deepEqual(await readdir(dossier), [], "rien n'a été écrit");
});

test("chemins qui sortent du dossier refusés (les deux moteurs refusent aussi à la lecture du disque)", async (t) => {
  const [, s, dossier] = (await moteurs(t))[1];
  for (const mauvaise of ["../x.webp", "deals/../../etc/passwd", "deals/a.webp", "deals/ab/cd.webp", "/etc/passwd", "deals/abc.png", "deals/..%2f..%2fx.webp", "deals/a\0bc.webp", "", null, undefined]) {
    assert.equal(cleValide(mauvaise), false, `clé invalide : ${String(mauvaise)}`);
    await assert.rejects(s.ecrire(mauvaise, WEBP), /refusée/);
    await assert.rejects(s.lire(mauvaise), /refusée/);
    await assert.rejects(s.supprimer(mauvaise), /refusée/);
  }
  assert.deepEqual(await readdir(dossier), []);
});

test("disque : un sous-dossier qui est un lien symbolique vers l'extérieur est refusé", { skip: process.platform === "win32" }, async (t) => {
  const [, s, dossier] = (await moteurs(t))[1];
  const dehors = await mkdtemp(join(tmpdir(), "dehors-"));
  t.after(() => rm(dehors, { recursive: true, force: true }));
  await symlink(dehors, join(dossier, "ab"));
  await assert.rejects(s.ecrire(CLE, WEBP), /hors de la racine/);
  assert.deepEqual(await readdir(dehors), []);
});

test("supabase : toute réponse inattendue à la suppression est une erreur ; disponible() suit la configuration", async () => {
  const f = async () => new Response(JSON.stringify({ code: "Autre" }), { status: 500 });
  const s = creerStockage({ SUPABASE_URL: "https://x", SUPABASE_SECRET_KEY: "k" }, { fetch: f });
  await assert.rejects(s.supprimer(CLE), /suppression storage 500/);
  await assert.rejects(s.ecrire(CLE, WEBP), /HTTP 500/);
  assert.equal(creerStockage({ SUPABASE_URL: "https://x" }).disponible(), false);
  assert.equal(creerStockage({ SUPABASE_URL: "https://x", SUPABASE_SECRET_KEY: "k" }).disponible(), true);
  await assert.rejects(creerStockage({ SUPABASE_URL: "https://x" }).lire(CLE), /SUPABASE_SECRET_KEY manquant/);
  assert.equal(await creerStockage({ SUPABASE_URL: "https://x", APP_ENV: "recette" }, { fetch: async () => new Response("", { status: 400 }) }).lire(CLE), null);
});

test("empreinte SHA-256", () => {
  assert.equal(empreinte(Buffer.from("a")), "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb");
});

test("disque : deux écritures simultanées de la même clé laissent un fichier complet", async (t) => {
  const [, s] = (await moteurs(t))[1];
  await Promise.all([s.ecrire(CLE, WEBP), s.ecrire(CLE, WEBP2), s.ecrire(CLE, WEBP)]);
  const lu = await s.lire(CLE);
  assert.ok(lu.equals(WEBP) || lu.equals(WEBP2));
  assert.deepEqual(await s.lister(), [CLE]);
});
