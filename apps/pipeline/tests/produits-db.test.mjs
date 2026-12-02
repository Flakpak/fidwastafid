// Produits et relevés de prix (lot SEO-5a) : écritures, rétention et droits, sur
// une base de TEST migrée (CI : job integration ; local : docker). Refuse toute
// base distante. Tout se passe dans une transaction annulée à la fin.
import pg from "pg";
import { ecrireQualite, enregistrerReleves, lierDeals } from "../_lib/produits.mjs";

const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) {
  console.error("Base de test locale exigée (DATABASE_URL sur localhost).");
  process.exit(1);
}

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}

const client = new pg.Client({ connectionString: url });
await client.connect();
const un = async (sql, params = []) => (await client.query(sql, params)).rows[0];
try {
  await client.query("begin");
  const { id: enseigneId } = await un(`insert into enseignes (slug, nom) values ('test-seo5a', 'Test SEO-5a') returning id`);
  const lien = "https://kiabi.ma/products/robe-test";
  const deal = await un(
    `insert into deals (public_id, titre, categorie, type, prix_promo, prix_normal, statut, enseigne_id, lien)
     values ('t5a2b3c4d5', 'Robe test', 'Mode', 'en_ligne', 90, 150, 'publie', $1, $2) returning id`,
    [enseigneId, lien + "?variant=9"]
  );

  console.log("Produit et relevé");
  const j1 = "2026-12-03";
  const r1 = await enregistrerReleves(client, {
    source: "kiabi",
    enseigneId,
    jour: j1,
    releves: [
      { titre: "Robe test", prix: 100, prixNormal: 150, lien, ean: "3600523951369", marque: "KIABI", categorie: "Mode" },
      { titre: "Robe test", prix: 0, lien: "https://kiabi.ma/products/autre", categorie: "Mode" },
    ],
  });
  // Deux relevés du même produit le même jour : une ligne, le dernier prix.
  await enregistrerReleves(client, { source: "kiabi", enseigneId, jour: j1, releves: [{ titre: "Robe test", prix: 95, prixNormal: 150, lien: lien + "/" }] });
  const p = await un(`select * from produits where enseigne_id = $1 and lien_canonique = $2`, [enseigneId, lien]);
  const releves = (await client.query(`select prix::float8, source_releve from releves_prix where produit_id = $1`, [p.id])).rows;
  check("produit créé avec EAN, marque et catégorie", p.ean === "3600523951369" && p.marque === "Kiabi" && p.categorie === "Mode");
  check("deux relevés le même jour → une ligne, dernier prix", releves.length === 1 && releves[0].prix === 95);
  check("produit au prix rejeté créé quand même, sans relevé",
    Number((await un(`select count(*) n from produits p left join releves_prix r on r.produit_id = p.id where p.enseigne_id = $1 and r.produit_id is null`, [enseigneId])).n) === 1);
  check("bilan : 2 lus, 1 écrit, 1 rejeté", r1.bilan.lus === 2 && r1.bilan.ecrits === 1 && r1.bilan.rejetes === 1);

  console.log("Prix barré incohérent, sans identité");
  const r3 = await enregistrerReleves(client, {
    source: "kiabi",
    enseigneId,
    jour: j1,
    releves: [
      { titre: "Ballerines", prix: 190, prixNormal: 160, lien: "https://kiabi.ma/products/ballerines", categorie: "Mode" },
      { titre: "Chargeur inwi", prix: 99, lien: null, categorie: "High-Tech" },
    ],
  });
  const b = await un(
    `select r.prix::float8 prix, r.prix_barre, r.suspect from releves_prix r join produits p on p.id = r.produit_id
      where p.enseigne_id = $1 and p.lien_canonique = 'https://kiabi.ma/products/ballerines'`,
    [enseigneId]
  );
  check("190 barré à 160 → relevé 190, prix barré vide, non suspect", b?.prix === 190 && b.prix_barre === null && b.suspect === false);
  check("bilan : 1 incohérent, 1 sans identité, 0 rejeté",
    r3.bilan.prixBarreIncoherent === 1 && r3.bilan.sansIdentite === 1 && r3.bilan.rejetes === 0 && r3.bilan.ecrits === 1);
  check("produit sans lien ni SKU : aucun produit créé", Number((await un(`select count(*) n from produits where enseigne_id = $1 and titre = 'Chargeur inwi'`, [enseigneId])).n) === 0);
  await ecrireQualite(client, { runId: 3, source: "test-seo5a-b", bilan: r3.bilan });
  const q3 = await un(`select prix_barre_incoherent, sans_identite, rejetes from runs_qualite where source = 'test-seo5a-b'`);
  check("runs_qualite : colonnes prix_barre_incoherent et sans_identite", q3.prix_barre_incoherent === 1 && q3.sans_identite === 1 && q3.rejetes === 0);

  console.log("Suspect, qualité du run, médiane");
  const r2 = await enregistrerReleves(client, { source: "kiabi", enseigneId, jour: "2026-12-04", releves: [{ titre: "Robe test", prix: 600, lien }] });
  const s = await un(`select suspect from releves_prix where produit_id = $1 and jour = '2026-12-04'`, [p.id]);
  check("prix × 6 par rapport à la veille → écrit, suspect", s.suspect === true && r2.bilan.suspects === 1);
  const a1 = await ecrireQualite(client, { runId: 1, source: "test-seo5a", bilan: { lus: 10, ecrits: 9, rejetes: 1, suspects: 0, mediane: 100 } });
  const a2 = await ecrireQualite(client, { runId: 2, source: "test-seo5a", bilan: { lus: 10, ecrits: 10, rejetes: 0, suspects: 0, mediane: 170 } });
  const q = await un(`select count(*) n, max(produits_lus) lus from runs_qualite where source = 'test-seo5a'`);
  check("une ligne runs_qualite par run et source", Number(q.n) === 2 && q.lus === 10);
  check("médiane +70 % → alerte, premier run sans alerte", a1 === null && a2?.includes("170") === true);

  console.log("Rattachement et exclusion");
  const { lies } = await lierDeals(client, enseigneId, [[lien + "?variant=9", Number(p.id)]]);
  check("deal rattaché à son produit", lies === 1 && Number((await un(`select produit_id from deals where id = $1`, [deal.id])).produit_id) === Number(p.id));
  await client.query(`update produits set categorie = 'exclu' where id = $1`, [p.id]);
  const { delies } = await lierDeals(client, enseigneId, [[lien + "?variant=9", Number(p.id)]]);
  check("produit exclu : jamais lié, liens retirés", delies === 1 && (await un(`select produit_id from deals where id = $1`, [deal.id])).produit_id === null);
  const ex = await enregistrerReleves(client, { source: "kiabi", enseigneId, jour: j1, releves: [{ titre: "Vin rouge", prix: 50, lien: "https://kiabi.ma/products/vin", categorie: "Alimentaire" }] });
  check("produit exclu enregistré « exclu »", (await un(`select categorie from produits where enseigne_id = $1 and lien_canonique like '%/vin'`, [enseigneId])).categorie === "exclu" && ex.bilan.ecrits === 1);

  console.log("Rétention");
  await client.query(`update produits set categorie = 'Mode' where id = $1`, [p.id]);
  await client.query(
    `insert into releves_prix (produit_id, jour, prix, source_releve, suspect) values
       ($1, (date_trunc('month', public.jour_maroc()) - interval '15 months')::date, 100, 'reprise', false),
       ($1, (date_trunc('month', public.jour_maroc()) - interval '15 months' + interval '9 days')::date, 120, 'reprise', false),
       ($1, (date_trunc('month', public.jour_maroc()) - interval '15 months' + interval '10 days')::date, 900, 'reprise', true),
       ($1, (date_trunc('month', public.jour_maroc()) - interval '12 months')::date, 80, 'reprise', false)`,
    [p.id]
  );
  const vieux = await un(
    `insert into produits (enseigne_id, lien_canonique, titre, dernier_vu) values ($1, 'https://kiabi.ma/products/ancien', 'Ancien', now() - interval '19 months') returning id`,
    [enseigneId]
  );
  await client.query(`insert into releves_prix (produit_id, jour, prix, source_releve) values ($1, '2025-01-10', 10, 'reprise')`, [vieux.id]);
  const ret = await un(`select * from public.retention_releves()`);
  const m = await un(`select * from releves_prix_mensuels where produit_id = $1`, [p.id]);
  check("relevés de plus de 13 mois résumés (suspect exclu du calcul)",
    m && Number(m.prix_min) === 100 && Number(m.prix_max) === 120 && Number(m.prix_moyen) === 110 && m.nb_releves === 2);
  check("relevés résumés supprimés, relevé de 12 mois gardé",
    Number((await un(`select count(*) n from releves_prix where produit_id = $1 and jour < (date_trunc('month', public.jour_maroc()) - interval '13 months')`, [p.id])).n) === 0 &&
      Number((await un(`select count(*) n from releves_prix where produit_id = $1 and jour = (date_trunc('month', public.jour_maroc()) - interval '12 months')::date`, [p.id])).n) === 1);
  check("produit non revu depuis 18 mois supprimé avec ses relevés",
    Number(ret.produits_supprimes) >= 1 && (await un(`select count(*) n from produits where id = $1`, [vieux.id])).n === "0" &&
      (await un(`select count(*) n from releves_prix where produit_id = $1`, [vieux.id])).n === "0");

  console.log("Droits");
  for (const role of ["anon", "authenticated", "service_role"]) {
    for (const table of ["produits", "releves_prix", "releves_prix_mensuels", "runs_qualite", "fraicheur_releves"]) {
      await client.query("savepoint droits");
      let refuse = false;
      try {
        await client.query(`set local role ${role}`);
        await client.query(`select * from public.${table} limit 1`);
      } catch (err) {
        refuse = /permission denied/.test(err.message);
      }
      await client.query("rollback to savepoint droits");
      check(`${role} ne lit pas ${table}`, refuse);
    }
    await client.query("savepoint droits");
    let refuse = false;
    try {
      await client.query(`set local role ${role}`);
      await client.query(`select public.retention_releves()`);
    } catch (err) {
      refuse = /permission denied/.test(err.message);
    }
    await client.query("rollback to savepoint droits");
    check(`${role} n'exécute pas retention_releves()`, refuse);
  }
  const rls = await un(
    `select bool_and(relrowsecurity) ok from pg_class where oid in ('public.produits'::regclass, 'public.releves_prix'::regclass, 'public.releves_prix_mensuels'::regclass, 'public.runs_qualite'::regclass)`
  );
  check("RLS activée sur les quatre tables", rls.ok === true);
  const cron = await un(`select schedule, command from cron.job where jobname = 'fws-retention-releves'`);
  check("job pg_cron le 1er du mois à 02:17 UTC", cron?.schedule === "17 2 1 * *" && cron.command.includes("retention_releves"));
  const fr = await un(`select * from public.fraicheur_releves where source = 'kiabi.ma'`);
  check("vue de fraîcheur : dernier relevé et produits vus", fr && fr.dernier_releve !== null && Number(fr.produits_vus_7j) >= 1);
} finally {
  await client.query("rollback");
  await client.end();
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
