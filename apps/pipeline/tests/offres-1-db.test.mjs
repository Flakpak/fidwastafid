// Corrections uniques d'OFFRES-1 (titres Mobilia, rayons), sur une base de TEST migrée : garde-fous, trace, collecte suivante,
// retour en arrière. Les vrais fichiers de packages/db/migrations-serveur sont joués, chaque essai dans une transaction annulée.
import { readFileSync } from "node:fs";
import pg from "pg";
import { creerBudget } from "@fidwastafid/ingestion/lib/plafondInsertion.mjs";
import { creerEffetsApi, generatePublicId, traiterDepot } from "@fidwastafid/ingestion/lib/traiterDepot.mjs";
import { SOURCES_SRC5 } from "@fidwastafid/ingestion/lib/sourcesSrc5.mjs";
import { parseYvesRocher } from "../_lib/collecteSrc5.mjs";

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

// Yves Rocher : la même fiche est servie avec « ?s=26792 », « ?s=1 » ou sans paramètre selon la page. Lecture réelle (page
// enregistrée, liens réécrits), puis dépôt : une seule fiche à vie, quel que soit le lien annoncé par la page.
{
  const YR = "https://www.yves-rocher.ma/";
  const FICHE = "eco_recharge_bain_douche_noix_de_coco";
  const carte = readFileSync(new URL("fixtures/src5/yves-rocher-liste.html", import.meta.url), "utf8");
  const deposer = (parametre, prix, { page = "soldes_50", jour } = {}) => {
    const html = carte
      .replaceAll(`${YR}${FICHE}"`, `${YR}${FICHE}${parametre}"`)
      .replace(/(itemprop="price"[^>]*content=")[^"]*/, `$1${prix}`)
      .replace(/(itemprop="oldPrice"[^>]*content=")[^"]*/, "$1200");
    const lu = parseYvesRocher(html, "yves-rocher", SOURCES_SRC5["yves-rocher"], YR + page);
    const garder = (l) => l.filter((d) => d.lien.startsWith(YR + FICHE)).map((d) => ({ ...d, disponible: true }));
    const releves = garder(lu.releves).map((r) => (jour ? { ...r, jour, releveLe: `${jour}T06:00:00Z` } : r));
    return traiterDepot(client, {
      source: "yves-rocher", runId: 930_000_003, archive: garder(lu.deals).map((d) => ({ ...d, enseigne: "yves-rocher", photo_url: null })),
      trace: { lus: lu.lus, plafondAtteint: true, interrompu: false, enseigne: "yves-rocher", releves },
      budget: ({ actifs, enseigne }) => creerBudget({ enseigne, actifs, compteurs: null }), effets: creerEffetsApi({ imagesActives: false }),
      purgerEcartes: false, uneSeuleLigneParRunEtSource: true, erreursBloquantes: true, journal: () => {},
    });
  };
  const fiches = () => tous("select public_id, titre, lien, statut, prix_promo::float8 as prix, produit_id, vu_le from deals where enseigne_id = (select id from enseignes where slug = 'yves-rocher') and lien like $1", [`${YR}${FICHE}%`]);
  const historique = () => tous("select r.produit_id, r.jour::text as jour, r.prix::float8 as prix from releves_prix r join produits p on p.id = r.produit_id where p.lien_canonique like $1 order by r.jour", [`%/${FICHE}%`]);
  const hier = (await tous("select (public.jour_maroc() - 1)::text as j"))[0].j;

  await essai("Yves Rocher : lien avec paramètres, collecte suivante à prix égal puis à prix changé", async () => {
    await client.query("insert into enseignes (slug, nom) values ('yves-rocher', 'Yves Rocher') on conflict do nothing");
    const premier = await deposer("?s=26792", 100, { jour: hier });
    const [avant, ...trop] = await fiches();
    check("première collecte : une fiche, enregistrée sans paramètre", premier.bilan.inseres === 1 && trop.length === 0 && avant.lien === YR + FICHE, avant);
    await client.query("update deals set statut = 'publie', vu_le = now() - interval '2 days' where public_id = $1", [avant.public_id]);

    const egal = await deposer("?s=1", 100, { page: "promotion_gd" });
    const [memes, ...autres] = await fiches();
    check("prix égal, autre paramètre : même fiche, encore en ligne et revue, aucun doublon", egal.bilan.inseres === 0 && autres.length === 0 && memes.public_id === avant.public_id && memes.statut === "publie" && Date.now() - memes.vu_le.getTime() < 3_600_000, memes);

    const change = await deposer("", 80);
    const [apres, ...encore] = await fiches();
    check("prix changé, sans paramètre : même fiche, prix mis à jour, ni doublon ni expiration", change.bilan.inseres === 0 && change.bilan.misAJour === 1 && change.bilan.expiresPrix === 0 && encore.length === 0 && apres.public_id === avant.public_id && apres.statut === "publie" && apres.prix === 80, { bilan: change.bilan, apres });
    check("adresse de la fiche gardée (identifiant, titre, lien)", apres.titre === avant.titre && apres.lien === avant.lien);
    const h = await historique();
    check("historique des prix gardé, un seul produit", h.length === 2 && new Set(h.map((r) => r.produit_id)).size === 1 && h[0].jour === hier && h[0].prix === 100 && h[1].prix === 80 && apres.produit_id === avant.produit_id, h);
  });
}

await client.end();
if (echecs > 0) {
  console.error(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log("\nCorrections uniques d'OFFRES-1 : tout est vert.");
