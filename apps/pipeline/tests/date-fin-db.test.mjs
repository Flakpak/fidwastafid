// Le lendemain d'une promotion datée (1er janvier pour Le Mobilier), sur une base de TEST migrée : l'offre finie expire ;
// prolongée au même prix, elle reste en ligne ou revient sur la même fiche, avec la nouvelle date et sans doublon.
// Les vraies fonctions du run, dans leur ordre : vérification, expiration, lecture des offres en ligne, collecte, dépôt.
// La date de fin est hier ou aujourd'hui (jour marocain de la base) : c'est le même passage que du 31/12 au 01/01.
import { readFileSync } from "node:fs";
import pg from "pg";
import { creerBudget } from "@fidwastafid/ingestion/lib/plafondInsertion.mjs";
import { expirerPublies } from "@fidwastafid/ingestion/lib/expirerPublies.mjs";
import { creerEffetsApi, generatePublicId, traiterDepot } from "@fidwastafid/ingestion/lib/traiterDepot.mjs";
import { appliquer, chargerCandidats, chargerEnLigne } from "@fidwastafid/ingestion/lib/verificationsBase.mjs";
import { verifierDeal } from "../_lib/verifierDisparus.mjs";
import { lireStockSurFiche } from "../scraper-src5.mjs";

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

const FICHE = readFileSync(new URL("fixtures/src6/lemobilier-fiche-date.html", import.meta.url), "utf8").replace(/<div class="lmpf">[\s\S]*?<\/div><\/div>/, "");
const avecFin = (jour) => FICHE.replace("2026-12-31 23:59:59", `${jour} 23:59:59`);
const TITRE = "Table de chevet essai date de fin";
const LIEN = "https://lemobilier.ma/tables-de-chevet-lemobilierma/99995425-table-essai-date.html";

const client = new pg.Client({ connectionString: url });
await client.connect();
const un = async (sql, p = []) => (await client.query(sql, p)).rows[0];
const { hier, jour, demain, nouvelle, instant } = await un(
  "select (j - 1)::text as hier, j::text as jour, (j + 1)::text as demain, (j + 30)::text as nouvelle, now()::text as instant from (select public.jour_maroc() as j) t"
);
const fiches = async () => (await client.query("select public_id, statut, date_fin::text as date_fin, motif_expiration as motif from deals where lien = $1 order by id", [LIEN])).rows;

/** Un essai = une transaction annulée, avec une offre en ligne vue il y a `vuIlYA` jours. */
async function essai(nom, { fin, vuIlYA = 1 }, suite) {
  console.log(`\n${nom}`);
  await client.query("begin");
  try {
    await client.query("insert into enseignes (slug, nom) values ('lemobilier', 'Le Mobilier') on conflict do nothing");
    const publicId = generatePublicId();
    await client.query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score, vu_le, date_fin)
       values ($1, $2, (select id from enseignes where slug = 'lemobilier'), 'Maison', 'en_ligne', 1278, 1420, $3, 'publie', 0, now() - make_interval(hours => $4), $5)`,
      [publicId, TITRE, LIEN, Math.round(vuIlYA * 24), fin]
    );
    await suite(publicId);
  } finally {
    await client.query("rollback");
  }
}

/** Le début du run : expiration des dates passées, offres en ligne, collecte de la liste, dépôt. `html` : la fiche du jour. */
async function run(html) {
  const expirees = await expirerPublies(client, instant, jour);
  const enLigne = new Map(await chargerEnLigne(client, "lemobilier"));
  const releve = { titre: TITRE, prix: 1278, prixNormal: 1420, lien: LIEN, dateFin: null, categorie: "Maison", disponible: null };
  const etat = {
    deals: [{ titre: TITRE, prix_promo: 1278, prix_normal: 1420, categorie: "Maison", rayon: null, lien: LIEN, photo_url: null, date_fin: null, disponible: null, enseigne: "lemobilier" }],
    releves: [releve],
    requetes: 1,
  };
  let demandes = 0;
  await lireStockSurFiche("lemobilier", etat, { lire: async () => (demandes++, html), budget: { epuise: () => false }, enLigne, journaliser: () => {} });
  const journal = [];
  const { bilan } = await traiterDepot(client, {
    source: "lemobilier", runId: 930_000_001, archive: etat.deals,
    trace: { lus: 1, plafondAtteint: true, interrompu: false, enseigne: "lemobilier", releves: etat.releves },
    budget: ({ actifs, enseigne }) => creerBudget({ enseigne, actifs, compteurs: null }), effets: creerEffetsApi({ imagesActives: false }),
    purgerEcartes: false, uneSeuleLigneParRunEtSource: true, erreursBloquantes: true, journal: (l) => journal.push(l),
  });
  return { expirees, demandes, bilan, journal: journal.join("\n") };
}

await essai("Dernier jour", { fin: jour }, async () => {
  const r = await run(avecFin(jour));
  const [o] = await fiches();
  check("l'offre reste en ligne, aucune fiche ouverte", r.expirees.length === 0 && o.statut === "publie" && r.demandes === 0, { r, o });
});

await essai("Lendemain, promotion terminée", { fin: hier }, async (id) => {
  const r = await run(avecFin(hier));
  const f = await fiches();
  check("l'offre expire, motif date de fin dépassée", r.expirees.includes(id) && f[0].motif === "date_fin_depassee", f);
  check("la fiche porte encore l'ancienne date : écartée, jamais réactivée ni doublée", f.length === 1 && f[0].statut === "expire" && /date de fin passée : 1/.test(r.journal), { f, j: r.journal.slice(0, 200) });
});

await essai("Site injoignable depuis 30 jours, date de fin passée (REPRISE-1, 76ᵉ amendement)", { fin: hier, vuIlYA: 30 }, async (id) => {
  check("la date de fin s'applique : jamais vérifiée, retirée au début du run", !(await chargerCandidats(client)).candidats.some((d) => d.public_id === id) && (await expirerPublies(client, instant, jour)).includes(id) && (await fiches())[0].motif === "date_fin_depassee", await fiches());
});

await essai("Site injoignable depuis 30 jours, sans date de fin (REPRISE-1, 76ᵉ amendement)", { fin: null, vuIlYA: 30 }, async (id) => {
  const deal = (await chargerCandidats(client)).candidats.find((d) => d.public_id === id);
  await appliquer(client, [await verifierDeal(deal, async () => ({ erreur: "délai dépassé", laisse: true }))]);
  check("offre gardée en ligne, vérification tracée", (await fiches())[0].statut === "publie" && (await un("select decision from verifications_liens where url = $1 order by id desc limit 1", [LIEN]))?.decision === "inconclusif", await fiches());
});

await essai("Lendemain, prolongée au même prix, nouvelle date vue ce jour-là", { fin: hier }, async (id) => {
  const r = await run(avecFin(nouvelle));
  const f = await fiches();
  check("même fiche, même adresse, aucun doublon", f.length === 1 && f[0].public_id === id, f);
  check("elle revient dans le même run avec la nouvelle date, une fiche ouverte", f[0].statut === "auto_draft" && f[0].date_fin === nouvelle && f[0].motif === null && r.demandes === 1, { f, d: r.demandes });
});

await essai("Prolongée au même prix avant la fin, offre en ligne non relue par la collecte", { fin: jour, vuIlYA: 2.6 }, async (id) => {
  const avant = await run(avecFin(nouvelle));
  check("la collecte ne rouvre pas la fiche : l'ancienne date reste", avant.demandes === 0 && (await fiches())[0].date_fin === jour);
  const deal = (await chargerCandidats(client)).candidats.find((d) => d.public_id === id);
  let demandes = 0;
  const v = await verifierDeal(deal, async (u) => (demandes++, { code: 200, urlFinale: u, texte: avecFin(nouvelle) }));
  await appliquer(client, [v]);
  const trace = await un("select details from journal_audit where cible_id = $1 and details ->> 'operation' = 'maj_date_fin'", [id]);
  check("la vérification, qui ouvre déjà la fiche, enregistre la nouvelle date et la trace", demandes === 1 && (await fiches())[0].date_fin === nouvelle && trace?.details.champs.dateFin.apres === nouvelle, { f: await fiches(), trace });
  const expirees = await expirerPublies(client, instant, demain);
  const f = await fiches();
  check("le lendemain de l'ancienne date : toujours en ligne, sans doublon", !expirees.includes(id) && f.length === 1 && f[0].statut === "publie", f);
});

await essai("Fiche muette sur la date", { fin: nouvelle, vuIlYA: 2.6 }, async (id) => {
  const deal = (await chargerCandidats(client)).candidats.find((d) => d.public_id === id);
  await appliquer(client, [await verifierDeal(deal, async (u) => ({ code: 200, urlFinale: u, texte: FICHE.replace(/var product_specific_price[^\n]*/, "") }))]);
  check("la date connue n'est pas effacée", (await fiches())[0].date_fin === nouvelle);
});

await client.end();
if (echecs > 0) {
  console.error(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log("\nLendemain d'une promotion datée : tout est vert.");
