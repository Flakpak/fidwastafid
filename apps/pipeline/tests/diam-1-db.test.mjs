// DIAM-1 (81ᵉ amendement), sur une base de TEST migrée : du dépôt qui bloque les expirations à la vérification du même jour.
// Vraies requêtes de sélection et d'écriture, fiches Diamantine réelles, chaque essai dans une transaction annulée.
import { readFileSync } from "node:fs";
import pg from "pg";
import { creerBudget } from "@fidwastafid/ingestion/lib/plafondInsertion.mjs";
import { creerEffetsApi, generatePublicId, traiterDepot } from "@fidwastafid/ingestion/lib/traiterDepot.mjs";
import { appliquer, chargerCandidats, evaluer } from "../_lib/verifierDisparus.mjs";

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
const lire = (f) => readFileSync(new URL(`./fixtures/diam-1/${f}`, import.meta.url), "utf8");
const PLEINE = lire("diamantine-fiche-georgina-23.html");
const PROMO = lire("diamantine-fiche-rita-26.html");
const client = new pg.Client({ connectionString: url });
await client.connect();
const tous = async (q, p = []) => (await client.query(q, p)).rows;

async function essai(nom, suite) {
  console.log(`\n${nom}`);
  await client.query("begin");
  try {
    await client.query("insert into enseignes (slug, nom) values ('diamantine', 'Diamantine Maroc') on conflict do nothing");
    await client.query("update deals set supprime_le = now() where enseigne_id = (select id from enseignes where slug = 'diamantine') and supprime_le is null");
    await suite();
  } finally {
    await client.query("rollback");
  }
}
const lien = (n) => `https://diamantine.com/fr/djellaba/${90000 + n}-1-essai-diam.html`;
const titre = (n) => `Djellaba essai diam ${n}`;
async function poser(n, { prix = 399, barre = 799, jours = 1 } = {}) {
  const publicId = generatePublicId();
  await client.query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score, vu_le)
     values ($1, $2, (select id from enseignes where slug = 'diamantine'), 'Mode', 'en_ligne', $3, $4, $5, 'publie', 0, now() - make_interval(secs => $6::float8 * 86400) + interval '123 microseconds')`,
    [publicId, titre(n), prix, barre, lien(n), jours]
  );
  return publicId;
}
/** Dépôt de la collecte (mode API), puis sa ligne dans ingestion_depots, comme depots.ts. */
async function deposer(releves, run = 930_000_101) {
  const lignes = {};
  const r = await traiterDepot(client, {
    source: "diamantine", runId: run, archive: [],
    trace: { lus: releves.length, plafondAtteint: false, interrompu: false, enseigne: "diamantine", releves },
    budget: ({ actifs, enseigne }) => creerBudget({ enseigne, actifs, compteurs: null }), effets: creerEffetsApi({ imagesActives: false }),
    purgerEcartes: false, uneSeuleLigneParRunEtSource: true, erreursBloquantes: true, journal: () => {}, noter: (l) => Object.assign(lignes, l),
  });
  await client.query(
    `insert into ingestion_depots (public_id, run, source, empreinte_corps, etat, bilan, fin) values ($1, $2, 'diamantine', repeat('a', 64), 'termine', $3, clock_timestamp())`,
    [`essaidiam${run}`, run, JSON.stringify({ resume: r.bilan, offres_bloquees: r.offresBloquees })]
  );
  return { ...r, lignes };
}
const plein = (n) => ({ titre: titre(n), prix: 799, prixNormal: null, lien: lien(n), dateFin: null, categorie: "Mode", disponible: true });
const etats = async (ids) => (await tous("select statut, count(*)::int as n from deals where public_id = any($1) group by 1 order by 1", [ids])).map((r) => `${r.statut} ${r.n}`).join();
/** Aller-retour JSON, comme par l'API : les dates y perdent leurs microsecondes. */
const parJson = (s) => ({ ...s, candidats: JSON.parse(JSON.stringify(s.candidats)).filter((d) => d.source === "diamantine") });
const vingtQuatre = Array.from({ length: 24 }, (_, i) => i);

for (const [nom, ouvrirUrl, attendu] of [
  ["24 expirations sur 24 offres, fiches au prix plein : toutes expirent le jour même", async (u) => ({ code: 200, urlFinale: u, texte: PLEINE }), "expire 24"],
  ["24 expirations sur 24 offres, panne de lecture : aucune n'expire", async () => ({ erreur: "délai dépassé", laisse: true }), "publie 24"],
]) {
  await essai(nom, async () => {
    const ids = [];
    for (const n of vingtQuatre) ids.push(await poser(n));
    const depot = await deposer(vingtQuatre.map(plein));
    check("collecte : rien n'expire encore, les 24 offres sont transmises à la vérification, c'est dit", (await etats(ids)) === "publie 24" && depot.offresBloquees.length === 24 && depot.bilan.expirationsBloquees === 24 && Object.values(depot.lignes).some((l) => l?.includes("24 expiration(s) prévue(s)")), depot.lignes);
    const s = parJson(await chargerCandidats(client));
    check("vérification : 24 candidates d'un jour", s.candidats.length === 24 && s.candidats.every((d) => d.motif_jour === "expiration_bloquee"));
    const { verifications } = await evaluer(s, { ouvrirUrl });
    const bilan = await appliquer(client, verifications);
    check(`après la vérification : ${attendu}`, (await etats(ids)) === attendu, [await etats(ids), bilan]);
  });
}

await essai("Offre revue entre la sélection et l'écriture, et offre faussement déclarée bloquée", async () => {
  const ids = [];
  for (const n of vingtQuatre) ids.push(await poser(n));
  await deposer(vingtQuatre.slice(0, 23).map(plein));
  const s = parJson(await chargerCandidats(client));
  const { verifications } = await evaluer(s, { ouvrirUrl: async (u) => ({ code: 200, urlFinale: u, texte: PLEINE }) });
  await client.query("update deals set vu_le = now() where public_id = $1", [ids[0]]);
  const [autre] = await tous("select * from deals where public_id = $1", [ids[23]]);
  verifications.push({ ...verifications[0], deal: { ...verifications[0].deal, ...autre, id: String(autre.id), source: "diamantine", motif_jour: "expiration_bloquee" } });
  await appliquer(client, verifications);
  check("l'offre revue reste, l'offre non bloquée en base reste, les 22 autres expirent", (await etats([ids[0]])) === "publie 1" && (await etats([ids[23]])) === "publie 1" && (await etats(ids)) === "expire 22,publie 2", await etats(ids));
});

await essai("Dépôt suivant sans blocage, dépôt de la veille", async () => {
  for (const n of vingtQuatre) await poser(n);
  await deposer(vingtQuatre.map(plein));
  await deposer([], 930_000_102);
  check("le dernier dépôt de la source fait foi : plus aucune candidate", parJson(await chargerCandidats(client)).candidats.length === 0);
  await client.query("delete from ingestion_depots where public_id = 'essaidiam930000102'").catch(() => {});
  await client.query("update ingestion_depots set fin = now() - interval '24 hours' where public_id = 'essaidiam930000101'");
  check("blocage de la veille : ignoré", parJson(await chargerCandidats(client)).candidats.length === 0);
});

await essai("Offres d'un jour déjà en ligne hors taxe", async () => {
  const pleine = await poser(1, { prix: 199.75, barre: 665.83 });
  const promo = await poser(2, { prix: 2916.08, barre: 4165.83 });
  const juste = await poser(3, { prix: 3499.3, barre: 4999 });
  const s = parJson(await chargerCandidats(client));
  check("les deux offres hors taxe sont candidates, sans dépôt ni attente", s.candidats.map((d) => d.public_id).sort().join() === [pleine, promo].sort().join(), s.candidats);
  const { verifications } = await evaluer(s, { ouvrirUrl: async (u) => ({ code: 200, urlFinale: u, texte: u.includes("/90001-") ? PLEINE : PROMO }) });
  await appliquer(client, verifications);
  const [p] = await tous("select statut, prix_promo::float8 as prix, prix_normal::float8 as barre from deals where public_id = $1", [promo]);
  check("prix plein chez l'enseigne : expirée ; vraie promotion : 3 499,30 au lieu de 4 999", (await etats([pleine])) === "expire 1" && p.statut === "publie" && p.prix === 3499.3 && p.barre === 4999 && (await etats([juste])) === "publie 1", p);
  check("ensuite : plus aucune candidate, la règle s'éteint d'elle-même", parJson(await chargerCandidats(client)).candidats.length === 0);
});

await client.end();
if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nDIAM-1 (base) : tout est vert");
