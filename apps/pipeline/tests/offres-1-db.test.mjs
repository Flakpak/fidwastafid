// Corrections uniques d'OFFRES-1 (titres Mobilia, rayons), sur une base de TEST migrée : garde-fous, trace, collecte suivante,
// retour en arrière. Les vrais fichiers de packages/db/migrations-serveur sont joués, chaque essai dans une transaction annulée.
import { readFileSync } from "node:fs";
import pg from "pg";
import { creerBudget } from "@fidwastafid/ingestion/lib/plafondInsertion.mjs";
import { creerEffetsApi, generatePublicId, traiterDepot } from "@fidwastafid/ingestion/lib/traiterDepot.mjs";

const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) {
  console.error("Base de test locale exigée (DATABASE_URL sur localhost).");
  process.exit(1);
}
let echecs = 0;
function check(nom, condition, detail) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!condition) echecs++;
}
const racine = new URL("../../../", import.meta.url);
const sql = (f) => readFileSync(new URL(f, racine), "utf8");
const TITRES = sql("packages/db/migrations-serveur/0003_titres_mobilia_offres_1.sql");
const RAYONS = sql("packages/db/migrations-serveur/0004_rayons_offres_1.sql");
const RETOUR = sql("scripts/audit/offres-1/retour.sql");
const LIEN = "https://mobilia.ma/products/";

const client = new pg.Client({ connectionString: url });
await client.connect();
const tous = async (q, p = []) => (await client.query(q, p)).rows;
const offre = async (id) => (await tous("select titre, categorie, statut, lien, produit_id, prix_promo::float8 as prix from deals where public_id = $1", [id]))[0];
const traces = async (id) => tous("select details from journal_audit where cible_id = $1 and details ->> 'lot' = 'OFFRES-1' order by id", [id]);

async function essai(nom, suite) {
  console.log(`\n${nom}`);
  await client.query("begin");
  try {
    await client.query("insert into enseignes (slug, nom) values ('mobilia', 'Mobilia Home') on conflict do nothing");
    await suite();
  } finally {
    await client.query("rollback");
  }
}

/** Offre et son produit, avec un relevé vieux de `age` jours. */
async function poser({ lien, titre, categorie = "Maison", prix, barre, statut = "auto_draft", stock = true, age = 0, prixReleve = prix }) {
  const publicId = generatePublicId();
  const [{ id }] = await tous(
    `insert into produits (enseigne_id, lien_canonique, titre, categorie) values ((select id from enseignes where slug = 'mobilia'), $1, $2, $3)
     on conflict (enseigne_id, lien_canonique) do update set titre = excluded.titre returning id`,
    [lien, titre, categorie]
  );
  await client.query("insert into releves_prix (produit_id, jour, prix, prix_barre, disponible, source_releve) values ($1, public.jour_maroc() - $2::int, $3, $4, $5, 'scraping')", [id, age, prixReleve, barre, stock]);
  await client.query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score, vu_le, produit_id)
     values ($1, $2, (select id from enseignes where slug = 'mobilia'), $3, 'en_ligne', $4, $5, $6, $7, 0, now(), $8)`,
    [publicId, titre, categorie, prix, barre, lien, statut, id]
  );
  return publicId;
}

async function collecte(d) {
  const deal = { titre: d.titre, prix_promo: d.prix, prix_normal: d.barre, categorie: d.categorie, rayon: null, lien: d.lien, photo_url: null, date_fin: null, disponible: true, enseigne: "mobilia" };
  return traiterDepot(client, {
    source: "mobilia", runId: 930_000_002, archive: [deal],
    trace: { lus: 1, plafondAtteint: true, interrompu: false, enseigne: "mobilia", releves: [{ titre: d.titre, prix: d.prix, prixNormal: d.barre, lien: d.lien, dateFin: null, categorie: d.categorie, disponible: true }] },
    budget: ({ actifs, enseigne }) => creerBudget({ enseigne, actifs, compteurs: null }), effets: creerEffetsApi({ imagesActives: false }),
    purgerEcartes: false, uneSeuleLigneParRunEtSource: true, erreursBloquantes: true, journal: () => {},
  });
}

const EKOL = { lien: `${LIEN}ekol`, titre: "Ekol", prix: 990, barre: 1390 };
const PACK = { lien: `${LIEN}pack-gold`, titre: "PACK GOLD", prix: 10990, barre: 14490 };

await essai("Titres : cas normal, collecte suivante, retour en arrière", async () => {
  const id = await poser(EKOL);
  const pack = await poser(PACK);
  await client.query(TITRES);
  const o = await offre(id);
  check("le brouillon prend le titre validé, rien d'autre ne bouge", o.titre === "Miroir EKOL" && o.categorie === "Maison" && o.statut === "auto_draft" && o.prix === 990 && o.lien === EKOL.lien, o);
  check("pack-gold : titre validé exact", (await offre(pack)).titre === "Pack GOLD : lit 160 x 200 cm + sommier + coffre + 2 tables de chevet + commode miroir");
  const t = await traces(id);
  check("trace : avant et après au journal", t.length === 1 && t[0].details.champs.titre.avant === "Ekol" && t[0].details.champs.titre.apres === "Miroir EKOL", t);
  await collecte({ ...EKOL, categorie: "Maison" });
  const fiches = await tous("select public_id, titre from deals where lien = $1", [EKOL.lien]);
  check("collecte suivante, ancien titre chez l'enseigne : ni retour en arrière, ni doublon", fiches.length === 1 && fiches[0].titre === "Miroir EKOL", fiches);
  await client.query(RETOUR);
  check("retour en arrière : l'ancien titre revient", (await offre(id)).titre === "Ekol" && (await offre(pack)).titre === "PACK GOLD");
});

for (const [nom, ecart] of [
  ["déjà en ligne", { statut: "publie" }],
  ["rejetée", { statut: "rejete" }],
  ["expirée", { statut: "expire" }],
  ["épuisée au dernier relevé", { stock: false }],
  ["à un autre prix", { prix: 890 }],
  ["à un autre prix barré", { barre: 1490 }],
  ["au même prix en base mais relevée à un autre prix", { prixReleve: 1090 }],
  ["non revue depuis cinq jours", { age: 5 }],
  ["à une autre adresse (ekol-2)", { lien: `${LIEN}ekol-2` }],
]) {
  await essai(`Titres : offre ${nom}`, async () => {
    const id = await poser({ ...EKOL, ...ecart });
    await client.query(TITRES);
    check("laissée telle quelle, sans trace", (await offre(id)).titre === "Ekol" && (await traces(id)).length === 0);
  });
}

await essai("Rayons : en ligne, brouillon, rejetée, rayon déjà changé", async () => {
  const lignes = [...RAYONS.matchAll(/^ {2}\('(https:\/\/mobilia\.ma\/[^']+)', '([^']+)', '([^']+)'\)/gm)].map(([, lien, avant, apres]) => ({ lien, avant, apres }));
  const [a, b, c, d] = lignes;
  const poserA = (l, extra) => poser({ lien: l.lien, titre: `Essai ${l.lien.split("/").pop()}`, prix: 1000, barre: 2000, categorie: l.avant, ...extra });
  const [ia, ib, ic, id] = [await poserA(a, { statut: "publie" }), await poserA(b, {}), await poserA(c, { statut: "rejete" }), await poserA(d, { categorie: "Sport" })];
  const avant = await offre(ia);
  await client.query(RAYONS);
  const apres = await offre(ia);
  check("en ligne : seul le rayon change (titre, lien, produit et relevés intacts, donc adresse et historique)", apres.categorie === a.apres && JSON.stringify({ ...apres, categorie: 0 }) === JSON.stringify({ ...avant, categorie: 0 }) && (await tous("select 1 from releves_prix where produit_id = $1", [avant.produit_id])).length === 1, { avant, apres });
  check("brouillon corrigé aussi", (await offre(ib)).categorie === b.apres);
  check("rejetée, ou rayon changé entre-temps : laissées", (await offre(ic)).categorie === c.avant && (await offre(id)).categorie === "Sport");
  check("trace : avant et après, une seule par offre", (await traces(ia)).length === 1 && (await traces(ia))[0].details.champs.categorie.avant === a.avant && (await traces(ic)).length === 0);
  await client.query(RETOUR);
  check("retour en arrière : l'ancien rayon revient", (await offre(ia)).categorie === a.avant && (await offre(ib)).categorie === b.avant);
});

await essai("Titre et rayon de la même offre (commode)", async () => {
  const id = await poser({ lien: `${LIEN}commode`, titre: "Commode", categorie: "Mode", prix: 1390, barre: 1990 });
  await client.query(TITRES);
  await client.query(RAYONS);
  const o = await offre(id);
  check("les deux corrections s'appliquent", o.titre === "Commode 3 tiroirs et 1 niche 85 x 40 cm" && o.categorie === "Maison", o);
  await client.query(RETOUR);
  const r = await offre(id);
  check("le retour rend les deux", r.titre === "Commode" && r.categorie === "Mode", r);
});

await essai("Base sans aucune de ces offres", async () => {
  await client.query(TITRES);
  await client.query(RAYONS);
  check("aucune erreur, aucune trace", (await tous("select 1 from journal_audit where details ->> 'lot' = 'OFFRES-1'")).length === 0);
});

await client.end();
if (echecs > 0) {
  console.error(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log("\nCorrections uniques d'OFFRES-1 : tout est vert.");
