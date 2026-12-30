// RAPPORTS-1 (amendement 80) : rapports sur les prix, sur une base de TEST migrée et des données FABRIQUÉES. Les vrais fichiers de
// migration et de retour sont joués ; tout se passe dans une transaction annulée. Définitions : docs/DONNEES.md §10.
import { readFileSync } from "node:fs";
import pg from "pg";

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
const lire = (f) => readFileSync(new URL(`../../../${f}`, import.meta.url), "utf8");
const MIGRATION = lire("packages/db/migrations-serveur/0007_rapports_prix.sql");
const RETOUR = lire("scripts/audit/rapports-1/retour.sql");

const client = new pg.Client({ connectionString: url });
await client.connect();
const tous = async (q, p = []) => (await client.query(q, p)).rows;
const un = async (q, p = []) => (await tous(q, p))[0];
/** Exécute sans garder l'effet ; rend le code d'erreur ou null. */
async function tenter(q, p = [], role = null) {
  await client.query("savepoint tenter");
  try {
    if (role) await client.query(`set local role ${role}`);
    await client.query(q, p);
    return null;
  } catch (err) {
    return err.code;
  } finally {
    await client.query("rollback to savepoint tenter");
  }
}
const calculer = async (jour, tout = false) => (await un("select analytique.calculer_rapports($1::date, $2) as r", [jour, tout])).r;
const pression = (semaine, enseigne, rayon = "toutes") => un("select *, part_promo::float8, remise_mediane::float8, duree_mediane::float8 from analytique.pression_promo where semaine = $1 and enseigne = $2 and rayon = $3", [semaine, enseigne, rayon]);
const controle = (mois, enseigne) => un("select *, part_verifiable::float8 from analytique.controle_prix_barres where mois = $1 and enseigne = $2", [mois, enseigne]);
const mesure = (mois, m) => un("select *, valeur_enseignes::float8 as ve, valeur_produits::float8 as vp from analytique.barometre_mensuel where mois = $1 and mesure = $2", [mois, m]);
const periode = (type, debut) => un("select *, debut::text, calcule_jusquau::text from analytique.rapports_periodes where type = $1 and debut = $2", [type, debut]);

/** n produits d'une enseigne, puis leurs relevés : [du, au, prix, prix barré, disponible (vrai par défaut)]. */
async function fabriquer(enseigne, n, series, { categorie = "Maison", suspect = false } = {}) {
  await client.query("insert into enseignes (slug, nom) values ($1, $1) on conflict (slug) do nothing", [enseigne]);
  const ids = (await tous(
    `insert into produits (enseigne_id, lien_canonique, titre, categorie)
     select e.id, 'https://essai.invalid/' || $1 || '/' || $3 || '/' || gen_random_uuid(), 'Essai', $3 from enseignes e, generate_series(1, $2) where e.slug = $1 returning id`,
    [enseigne, n, categorie]
  )).map((r) => r.id);
  await relever(ids, series, suspect);
  return ids;
}
async function relever(ids, series, suspect = false) {
  for (const [du, au, prix, barre, disponible = true] of series) {
    await client.query(
      `insert into releves_prix (produit_id, jour, prix, prix_barre, source_releve, suspect, disponible)
       select p, d::date, $4, $5, 'scraping', $6, $7 from unnest($1::bigint[]) p, generate_series($2::timestamp, $3::timestamp, '1 day') d`,
      [ids, du, au, prix, barre ?? null, suspect, disponible]
    );
  }
}

await client.query("begin");
try {
  console.log("migration : pose, seconde pose, retour, nouvelle pose");
  const objets = async () => (await un(
    `select (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'analytique') as relations,
            (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'analytique') as fonctions,
            (select md5(pg_get_viewdef('analytique.v_fausses_promos'::regclass))) as vue`));
  if ((await un("select to_regclass('analytique.couvertures') as t")).t) await client.query(RETOUR);
  const avant = await objets();
  await client.query(MIGRATION);
  const posee = await objets();
  check("tables et fonctions créées", posee.relations > avant.relations && posee.fonctions === avant.fonctions + 6, { avant, posee });
  check("seconde pose directe refusée en bloc (42P07)", (await tenter(MIGRATION)) === "42P07");
  check("rien n'a changé après ce refus", JSON.stringify(await objets()) === JSON.stringify(posee));
  await client.query(RETOUR);
  check("retour arrière : schéma identique à celui d'avant", JSON.stringify(await objets()) === JSON.stringify(avant), await objets());
  await client.query(MIGRATION);
  check("nouvelle pose après le retour, v_fausses_promos inchangée", JSON.stringify(await objets()) === JSON.stringify(posee) && posee.vue === avant.vue);

  // Données fabriquées : suivi commencé le vendredi 01/01/2027, promo du 10 au 19/02 pour la plupart des enseignes.
  await client.query("delete from releves_prix");
  await client.query("insert into analytique.reperes (cle, valeur) values ('premier_jour_fiable', '2027-01-01') on conflict (cle) do update set valeur = excluded.valeur");
  const J = "2027-01-01";
  const FIN = "2027-03-10";
  // juste : prix barré = plus bas prix ; trou de lecture de 3 jours (13, 14 et 15) dans la promo
  const kiabi = await fabriquer("kiabi", 30, [[J, "2027-02-09", 100], ["2027-02-10", "2027-02-12", 80, 100], ["2027-02-16", "2027-02-19", 80, 100], ["2027-02-20", FIN, 100]]);
  await fabriquer("kiabi", 40, [["2027-02-01", "2027-02-28", 10, 100]], { categorie: "exclu" });
  // au-dessus du plus bas : plus bas 100, plus haut 120, prix barré 110
  const guzel = await fabriquer("guzelhome", 30, [[J, "2027-01-20", 100], ["2027-01-21", "2027-02-09", 120], ["2027-02-10", "2027-02-19", 80, 110], ["2027-02-20", FIN, 120]]);
  // jamais vu : prix barré 150, jamais relevé
  const monjouet = await fabriquer("monjouet", 30, [[J, "2027-02-09", 100], ["2027-02-10", "2027-02-19", 75, 150], ["2027-02-20", FIN, 100]]);
  // promo permanente : jamais relevé sans promo
  await fabriquer("mobilia", 30, [[J, FIN, 90, 100]]);
  // début connu, 16 relevés seulement avant la promo
  await fabriquer("istyle", 30, [["2027-01-25", "2027-02-09", 100], ["2027-02-10", "2027-02-19", 80, 100], ["2027-02-20", FIN, 100]]);
  // limites : 20 relevés tout juste, prix barré égal au plus haut ; un relevé suspect plus haut ne compte pas
  const mojaa = await fabriquer("mojaa", 30, [["2027-01-21", "2027-01-30", 100], ["2027-01-31", "2027-02-09", 130], ["2027-02-10", "2027-02-19", 78, 130], ["2027-02-20", FIN, 130]]);
  await relever(mojaa, [["2027-01-19", "2027-01-20", 1]], true);
  // trou de 4 jours (13 au 16) : épisode coupé, le second a un début inconnu
  await fabriquer("delonghi", 30, [[J, "2027-02-09", 100], ["2027-02-10", "2027-02-12", 80, 100], ["2027-02-17", "2027-02-19", 80, 100], ["2027-02-20", FIN, 100]]);
  // sous le seuil : 29 produits
  await fabriquer("vincicosmetique", 29, [[J, FIN, 100]]);
  // lue seulement en promo ; lue en partie
  await fabriquer("ab-maroc", 30, [["2027-01-05", FIN, 50, 100]]);
  // passage de mois : promo du 30/01 au 03/02
  await fabriquer("puma", 30, [[J, "2027-01-29", 100], ["2027-01-30", "2027-02-03", 80, 100], ["2027-02-04", FIN, 100]]);
  // enseigne lue sans couverture déclarée
  await fabriquer("essai-inconnue", 30, [["2027-02-01", "2027-02-07", 100]]);
  await client.query("update produits set ean = '3614220000016' where id = any($1)", [[kiabi[0], guzel[0]]]);
  await client.query("update produits set ean = '3614220000023' where id = any($1)", [[monjouet[0], monjouet[1]]]);

  console.log("calcul au fil des jours, passage de mois");
  await calculer("2027-01-31");
  const janvier = await periode("mois", "2027-01-01");
  check("janvier calculé jusqu'au 31, complet", janvier.calcule_jusquau === "2027-01-31" && !janvier.incomplet && janvier.jours_avec_releves === 31, janvier);
  check("semaine du 28/12 : incomplète, suivi commencé en cours de semaine", (await periode("semaine", "2026-12-28")).raison_incomplet === "suivi commencé le 01/01/2027", await periode("semaine", "2026-12-28"));
  check("puma en janvier : promo commencée, durée pas encore donnée", (await mesure("2027-01-01", "duree_mediane")).nb_produits === 0);
  const r10 = await calculer("2027-02-10");
  const fev10 = await periode("mois", "2027-02-01");
  check("10 février : mois en cours signalé incomplet, 10 jours relevés", fev10.incomplet && fev10.raison_incomplet === "période en cours" && fev10.jours_avec_releves === 10, fev10);
  check("enseigne lue sans couverture : signalée par le calcul", r10.sans_couverture.join() === "essai-inconnue", r10);
  await calculer("2027-02-28");
  const fevrier = await periode("mois", "2027-02-01");
  check("28 février : mois complet", !fevrier.incomplet && fevrier.raison_incomplet === null && fevrier.jours_avec_releves === 28, fevrier);
  check("janvier, définitif, n'a pas été recalculé", (await periode("mois", "2027-01-01")).calcule_le.getTime() === janvier.calcule_le.getTime());
  const F = "2027-02-01";

  console.log("contrôle des prix barrés (point 3)");
  const cas = async (nom, enseigne, attendu) => {
    const c = await controle(F, enseigne);
    const vu = c && { juste: c.juste, dessus: c.au_dessus_du_plus_bas, jamais: c.jamais_vu, debut: c.non_verifiable_debut_inconnu, releves: c.non_verifiable_releves_insuffisants };
    const voulu = { juste: 0, dessus: 0, jamais: 0, debut: 0, releves: 0, ...attendu };
    check(nom, JSON.stringify(vu) === JSON.stringify(voulu), c);
    return c;
  };
  await cas("juste : prix barré égal au plus bas prix, malgré un trou de 3 jours", "kiabi", { juste: 30 });
  await cas("au-dessus du plus bas", "guzelhome", { dessus: 30 });
  await cas("jamais vu", "monjouet", { jamais: 30 });
  await cas("promo permanente : non vérifiable, début inconnu", "mobilia", { debut: 30 });
  await cas("16 relevés avant la promo : non vérifiable, relevés insuffisants", "istyle", { releves: 30 });
  await cas("20 relevés, prix barré égal au plus haut, relevé suspect ignoré : au-dessus du plus bas", "mojaa", { dessus: 30 });
  await cas("trou de 4 jours : second épisode, début inconnu", "delonghi", { debut: 30 });
  await cas("promo à cheval sur deux mois : comptée en février", "puma", { juste: 30 });
  check("et en janvier", (await controle("2027-01-01", "puma")).juste === 30);
  const vinci = await controle(F, "vincicosmetique");
  check("29 produits : aucun chiffre, raison donnée", vinci.produits_suivis === 29 && vinci.produits_en_promo === null && vinci.juste === null && vinci.part_verifiable === null && vinci.raison === "moins de 30 produits en promo", vinci);
  const marche = await controle(F, "toutes");
  // 9 enseignes en promo × 30 ; vérifiables : kiabi, puma, guzelhome, mojaa, monjouet
  check("tout le marché : 270 en promo, 150 vérifiables (55,6 %)", marche.produits_en_promo === 270 && marche.part_verifiable === 55.6 && marche.juste === 60 && marche.au_dessus_du_plus_bas === 60 && marche.jamais_vu === 30, marche);

  console.log("pression promo par semaine");
  const S = "2027-02-08"; // du lundi 8 au dimanche 14
  const k = await pression(S, "kiabi");
  check("part en promo d'un catalogue : 3 relevés sur 5 (trou les 13 et 14)", k.lecture === "catalogue" && k.part_promo === 60 && k.produits_suivis === 30, k);
  check("remise médiane 20 %, rangée dans la tranche de 20 à 30", k.remise_mediane === 20 && k.tranches.join() === "0,0,30,0,0,0,0,0,0,0", k);
  check("rayon et total de l'enseigne ; produits exclus absents", (await pression(S, "kiabi", "Maison")).produits_suivis === 30 && !(await pression(S, "kiabi", "exclu")));
  const ab = await pression(S, "ab-maroc");
  check("lue seulement en promo : part vide avec sa raison, remise donnée", ab.part_promo === null && ab.raison_part_promo === "lecture des promotions seulement" && ab.remise_mediane === 50, ab);
  const pu = await pression("2027-02-01", "puma");
  check("lue en partie : part vide avec sa raison", pu.part_promo === null && pu.raison_part_promo === "lecture d'une partie du catalogue", pu);
  check("promo du 30/01 au 03/02 : 5 jours, comptée la semaine où elle finit", pu.duree_mediane === 5 && pu.produits_episode_termine === 30 && (await pression("2027-01-25", "puma")).duree_mediane === null, pu);
  const k2 = await pression("2027-02-15", "kiabi");
  check("trou de 3 jours : un seul épisode de 10 jours", k2.duree_mediane === 10, k2);
  const d2 = await pression("2027-02-15", "delonghi");
  check("épisode au début inconnu : aucune durée", d2.duree_mediane === null && d2.raison_duree === "moins de 30 produits à promo terminée", d2);
  const v = await pression(S, "vincicosmetique");
  check("29 produits : part, remise et durée vides, trois raisons", v.produits_suivis === 29 && v.part_promo === null && v.remise_mediane === null && v.duree_mediane === null && v.raison_part_promo === "moins de 30 produits suivis" && !!v.raison_remise && !!v.raison_duree, v);
  check("enseigne non déclarée : part vide", (await pression("2027-02-01", "essai-inconnue")).raison_part_promo === "lecture non déclarée");
  check("la base refuse une part en promo pour une lecture partielle (23514)", (await tenter("update analytique.pression_promo set part_promo = 100, raison_part_promo = null where enseigne = 'ab-maroc'")) === "23514");

  console.log("baromètre de février");
  const part = await mesure(F, "part_promo");
  // parts : kiabi 7/25, delonghi 6/24, mobilia 28/28, guzelhome, monjouet, istyle et mojaa 10/28 ; total 2 430 / 6 482, 29 produits compris
  check("part en promo : médiane des 7 catalogues 35,7 %, total 37,5 %", part.ve === 35.7 && part.nb_enseignes === 7 && part.vp === 37.5 && part.nb_produits === 239, part);
  const rem = await mesure(F, "remise_mediane");
  // remises : 10, 20 (kiabi, istyle, delonghi, puma), 27,3, 40, 50, 50 → médiane 20 ; mêmes effectifs, donc même total
  check("remise médiane : 20 % des deux façons, 9 enseignes, 270 produits", rem.ve === 20 && rem.vp === 20 && rem.nb_enseignes === 9 && rem.nb_produits === 270, rem);
  const tr = [];
  for (const m of ["tranche_10_20", "tranche_20_30", "tranche_40_50", "tranche_50_60"]) tr.push(await mesure(F, m));
  check("répartition du total : 11,1, 55,6, 11,1 et 22,2 %", tr.map((x) => x.vp).join() === "11.1,55.6,11.1,22.2", tr.map((x) => x.vp));
  const ver = await mesure(F, "part_verifiable");
  check("part vérifiable donnée : médiane 100 %, total 55,6 %", ver.ve === 100 && ver.vp === 55.6, ver);
  const jv = await mesure(F, "part_jamais_vu");
  check("jamais vus : 20 % des vérifiables, 5 enseignes, 150 produits", jv.vp === 20 && jv.nb_enseignes === 5 && jv.nb_produits === 150, jv);
  const duree = await mesure(F, "duree_mediane");
  // terminés et connus : kiabi, guzelhome, monjouet, istyle et mojaa 10 jours, puma 5
  check("durée médiane : 10 jours, 6 enseignes", duree.ve === 10 && duree.vp === 10 && duree.nb_enseignes === 6, duree);
  const ean = await mesure(F, "produits_ean_deux_enseignes");
  check("EAN chez deux enseignes : 2 produits ; deux fois chez la même enseigne : non compté", ean.vp === 2, ean);
  const jan = await mesure("2027-01-01", "duree_mediane");
  check("moins de 5 enseignes : vide, avec la raison", jan.ve === null && jan.vp === null && jan.raison_produits === "moins de 5 enseignes" && jan.raison_enseignes === "moins de 5 enseignes à 30 produits", jan);
  check("19 mesures par mois, toujours toutes présentes", (await un("select count(*)::int as n from analytique.barometre_mensuel where mois = '2027-01-01'")).n === 19);

  console.log("reprise, jour manquant, idempotence");
  const empreinte = async () => (await un(`select md5((select string_agg(t::text, '|' order by t::text) from analytique.pression_promo t) || (select string_agg(t::text, '|' order by t::text) from analytique.controle_prix_barres t) || (select string_agg(t::text, '|' order by t::text) from analytique.barometre_mensuel t)) as m`)).m;
  const e1 = await empreinte();
  await calculer("2027-02-28", true);
  check("tout recalculé en une fois : mêmes chiffres qu'au fil des jours", (await empreinte()) === e1);
  const rien = await calculer("2027-02-28");
  check("second passage : rien à refaire", rien.periodes === 0, rien);
  await client.query("savepoint manque");
  await client.query("delete from releves_prix where jour = '2027-02-05'");
  await calculer("2027-03-10", true);
  const manque = await periode("mois", F);
  check("un jour sans relevé : mois signalé incomplet", manque.incomplet && manque.raison_incomplet === "1 jour(s) sans relevé" && manque.jours_avec_releves === 27, manque);
  await client.query("rollback to savepoint manque");
  await calculer("2027-03-10");
  check("nuits manquées du 1er au 9 mars : rattrapées, mars en cours", (await periode("semaine", "2027-03-01")).calcule_jusquau === "2027-03-07" && (await periode("mois", "2027-03-01")).incomplet);

  console.log("produits épuisés : un relevé non disponible est un jour sans lecture");
  await client.query("savepoint epuises");
  await client.query("delete from releves_prix");
  const EPUISE = false;
  // cas exact de la relecture : 100 produits en stock sans promo, 50 épuisés remisés (seuls épuisés que la collecte Shopify écrit)
  const enStock = await fabriquer("kiabi", 100, [[J, "2027-02-28", 100]]);
  const epuises = await fabriquer("kiabi", 50, [[J, "2027-02-28", 60, 100, EPUISE]]);
  // épuisé 2 jours (15 et 16) pendant une promo, sans prix barré ces jours-là
  await fabriquer("guzelhome", 30, [[J, "2027-02-09", 100], ["2027-02-10", "2027-02-14", 80, 100], ["2027-02-15", "2027-02-16", 100, null, EPUISE], ["2027-02-17", "2027-02-19", 80, 100], ["2027-02-20", "2027-02-28", 100]]);
  // épuisé 10 jours (13 au 22) pendant une promo, puis de retour en promo
  await fabriquer("monjouet", 30, [[J, "2027-02-09", 100], ["2027-02-10", "2027-02-12", 80, 100], ["2027-02-13", "2027-02-22", 80, 100, EPUISE], ["2027-02-23", "2027-02-28", 80, 100]]);
  // sans promo, épuisé 10 jours (10 au 19), puis de retour en promo
  await fabriquer("mobilia", 30, [[J, "2027-02-09", 100], ["2027-02-10", "2027-02-19", 100, null, EPUISE], ["2027-02-20", "2027-02-28", 80, 100]]);
  // 30 jours d'avant : 10 relevés d'épuisé et 16 disponibles
  await fabriquer("istyle", 30, [["2027-01-15", "2027-01-24", 50, null, EPUISE], ["2027-01-25", "2027-02-09", 100], ["2027-02-10", "2027-02-28", 80, 100]]);
  const autre = await fabriquer("mojaa", 30, [[J, "2027-02-28", 100]]);
  await client.query("update produits set ean = '3614220000030' where id = any($1)", [[epuises[0], autre[0]]]);
  await client.query("update produits set ean = '3614220000047' where id = any($1)", [[enStock[0], autre[1]]]);
  // 4 février : aucun produit disponible nulle part
  await client.query("update releves_prix set disponible = false where jour = '2027-02-04'");
  await calculer("2027-02-28", true);
  const kE = await pression(S, "kiabi");
  check("100 en stock sans promo et 50 épuisés remisés : part en promo 0 %, 100 produits suivis", kE.part_promo === 0 && kE.produits_suivis === 100 && kE.produits_en_promo === 0, { part: kE.part_promo, suivis: kE.produits_suivis, en_promo: kE.produits_en_promo });
  check("les épuisés n'ont ni remise ni contrôle", kE.remise_mediane === null && (await controle(F, "kiabi")).produits_en_promo === 0, await controle(F, "kiabi"));
  const gE = await pression("2027-02-15", "guzelhome");
  check("épuisé 2 jours : un seul épisode, de 10 jours", gE.duree_mediane === 10 && gE.produits_episode_termine === 30, { duree: gE.duree_mediane });
  await cas("épuisé 10 jours pendant la promo : début inconnu au retour", "monjouet", { debut: 30 });
  await cas("sans promo, épuisé 10 jours, de retour en promo : début inconnu", "mobilia", { debut: 30 });
  await cas("30 jours d'avant : les relevés d'épuisé ne comptent pas", "istyle", { releves: 30 });
  const eE = await mesure(F, "produits_ean_deux_enseignes");
  check("EAN : un produit épuisé ne compte pas", eE.vp === 2, { compteur: eE.vp });
  check("jour où tout est épuisé : jour sans relevé", (await periode("mois", F)).raison_incomplet === "1 jour(s) sans relevé", await periode("mois", F));
  check("les relevés d'épuisé restent en base", (await un("select count(*)::int as n from releves_prix where not disponible and produit_id = any($1)", [epuises])).n === 50 * 59);
  await client.query("rollback to savepoint epuises");

  console.log("vocabulaire et droits");
  const textes = (await un("select string_agg(t, ' ') as t from (select row_to_json(x)::text as t from analytique.couvertures x union all select row_to_json(x)::text from analytique.pression_promo x union all select row_to_json(x)::text from analytique.controle_prix_barres x union all select row_to_json(x)::text from analytique.barometre_mensuel x union all select row_to_json(x)::text from analytique.rapports_mesures() x) y")).t;
  // « false » (booléen de JSON) n'est pas un mot de la donnée
  check("aucun mot « illégal », « faux » ni « fausse » dans les données", !/ill[ée]gal|\bfau(x|sses?)\b/i.test(textes));
  const TABLES = ["couvertures", "rapports_periodes", "pression_promo", "controle_prix_barres", "barometre_mensuel"];
  check("RLS activée, sans policy, sur les 5 tables", (await un("select count(*)::int as n from pg_class c where c.relnamespace = 'analytique'::regnamespace and c.relname = any($1) and c.relrowsecurity and not exists (select 1 from pg_policy p where p.polrelid = c.oid)", [TABLES])).n === 5);
  const ADMIN = "00000000-0000-4000-8000-0000000000a1";
  const MEMBRE = "00000000-0000-4000-8000-0000000000b1";
  await client.query("insert into users (id, public_id, pseudo) values ($1, 'essaidrtac', 'essai-admin'), ($2, 'essaidrtad', 'essai-membre')", [ADMIN, MEMBRE]);
  await client.query("insert into admins (id) values ($1)", [ADMIN]);
  const LECTURES = ["rapport_barometre", "rapport_pression_promo", "rapport_prix_barres"];
  for (const role of ["anon", "authenticated", "service_role", "lecture_analytique"]) {
    const codes = [];
    for (const t of TABLES) codes.push(await tenter(`select * from analytique.${t}`, [], role));
    for (const f of LECTURES) codes.push(await tenter(`select * from analytique.${f}($1)`, [ADMIN], role));
    codes.push(await tenter("select analytique.calculer_rapports()", [], role));
    check(`${role} : 5 tables, 3 lectures et le calcul refusés`, codes.every((c) => c === "42501"), codes);
  }
  for (const f of LECTURES) {
    check(`${f} : visiteur et membre refusés, administrateur admis`, (await tenter(`select * from analytique.${f}(null)`)) === "42501" && (await tenter(`select * from analytique.${f}($1)`, [MEMBRE])) === "42501" && (await tous(`select * from analytique.${f}($1)`, [ADMIN])).length > 0);
    const l = await un(`select * from analytique.${f}($1) limit 1`, [ADMIN]);
    check(`${f} : période et méthode sur chaque ligne`, !!l.debut && !!l.fin && !!l.calcule_jusquau && !!l.methode);
  }
} finally {
  await client.query("rollback");
  await client.end();
}
if (echecs > 0) {
  console.error(`\n${echecs} échec(s).`);
  process.exit(1);
}
console.log("\nRapports sur les prix : tout est vert.");
