/**
 * Export des rapports sur les prix (lot RAPPORTS-1, amendement 80), contre un Postgres jetable : trois vues, période, méthode et
 * nombre de produits sur chaque ligne, administrateur seulement. La migration du serveur 0007 est posée puis retirée par son
 * script de retour. Chiffres fabriqués. Usage : DATABASE_URL=… tsx tests/rapportsExport.ts   (migrations appliquées)
 */
import { readFileSync } from "node:fs";
import { closePool, query } from "@fidwastafid/db";
import { DEFINITIONS, exporterCsv, lireParametres } from "../src/app/api/v1/_lib/export.js";

if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) throw new Error("Base de test locale exigée (DATABASE_URL sur localhost).");
let ko = 0;
function check(libelle: string, condition: boolean, detail?: unknown) {
  if (!condition) ko++;
  console.log(`${condition ? "  ok  -" : "FAIL  -"} ${libelle}${condition || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
}
const lire = (f: string) => readFileSync(new URL(`../../../${f}`, import.meta.url), "utf8");
const RETOUR = lire("scripts/audit/rapports-1/retour.sql");
const ADMIN = "00000000-0000-4000-8000-0000000000a2";
const MEMBRE = "00000000-0000-4000-8000-0000000000b2";
const nettoyer = async () => {
  await query("delete from journal_audit where admin_id = any($1::uuid[])", [[ADMIN, MEMBRE]]);
  await query("delete from admins where id = $1", [ADMIN]);
  await query("delete from users where id = any($1::uuid[])", [[ADMIN, MEMBRE]]);
};

await query(RETOUR);
await nettoyer();
await query(lire("packages/db/migrations-serveur/0007_rapports_prix.sql"));
try {
  await query("insert into users (id, public_id, pseudo) values ($1, 'essaidrtae', 'essai-admin'), ($2, 'essaidrtaf', 'essai-membre')", [ADMIN, MEMBRE]);
  await query("insert into admins (id) values ($1)", [ADMIN]);
  await query(`
    insert into analytique.rapports_periodes (type, debut, fin, calcule_jusquau, jours_avec_releves, incomplet, raison_incomplet) values
      ('mois', '2027-02-01', '2027-02-28', '2027-02-10', 10, true, 'période en cours'), ('semaine', '2027-02-01', '2027-02-07', '2027-02-07', 7, false, null);
    insert into analytique.pression_promo values
      ('2027-02-01', 'kiabi', 'Mode', 'catalogue', 400, 45.5, null, 180, 30.0, '{0,10,60,80,30,0,0,0,0,0}', null, 12, null, 'moins de 30 produits à promo terminée'),
      ('2027-02-01', 'ab-maroc', 'toutes', 'promos', 90, null, 'lecture des promotions seulement', 90, 25.0, '{0,30,60,0,0,0,0,0,0,0}', null, 40, 6.5, null);
    insert into analytique.controle_prix_barres values ('2027-02-01', 'kiabi', 400, 180, 50, 20, 10, 60, 40, 44.4, null);
    insert into analytique.barometre_mensuel values ('2027-02-01', 'part_promo', 35.7, 7, null, null, 20, 'moins de 30 produits')`);

  const exporter = async (vue: string, adminId: string, parametres = "") => {
    const lu = lireParametres(new URL(`http://localhost/api/v1/admin/export?vue=${vue}${parametres}`));
    if ("erreur" in lu) throw new Error(`paramètres refusés : ${vue}`);
    const texte = await (await exporterCsv({ ...lu, adminId })).text();
    return texte.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean).map((l) => l.split(";"));
  };
  const VUES = ["barometre", "pression_promo", "prix_barres"] as const;
  for (const vue of VUES) {
    const [entetes, ...lignes] = await exporter(vue, ADMIN);
    const ligne = Object.fromEntries(entetes!.map((e, i) => [e, lignes[0]![i]]));
    check(`${vue} : autant de cellules que d'en-têtes`, lignes.every((l) => l.length === entetes!.length) && entetes!.length === DEFINITIONS[vue].colonnes.length, lignes[0]);
    check(`${vue} : période et méthode`, /^\d\d\/\d\d\/2027$/.test(ligne["Début de la période"] ?? "") && /^\d\d\/\d\d\/2027$/.test(ligne["Fin de la période"] ?? "") && !!ligne["Relevés jusqu'au"] && (ligne["Méthode"] ?? "").length > 20, ligne);
    check(`${vue} : nombre de produits`, /^\d+$/.test(ligne["Produits suivis"] ?? ligne["Nombre de produits"] ?? ""), ligne);
    for (const [qui, id] of [["membre", MEMBRE], ["compte inconnu", "00000000-0000-4000-8000-0000000000ff"]] as const) {
      const code = await exporter(vue, id).then(() => null, (err: { code?: string }) => err.code);
      check(`${vue} : ${qui} refusé par la base`, code === "42501", code);
    }
  }
  const [e, ...p] = await exporter("pression_promo", ADMIN);
  const col = (l: string[], nom: string) => l[e!.indexOf(nom)];
  const ab = p.find((l) => col(l, "Enseigne") === "ab-maroc")!;
  check("part vide avec sa raison, virgule décimale", col(ab, "Part en promo (%)") === "" && col(ab, "Raison (part vide)") === "lecture des promotions seulement" && col(ab, "Durée médiane (jours)") === "6,5", ab);
  check("répartition : dix colonnes, dans l'ordre", col(ab, "Remises de 10 à 20 % (produits)") === "30" && col(ab, "Remises de 20 à 30 % (produits)") === "60");
  const filtre = await exporter("pression_promo", ADMIN, "&enseigne=kiabi&categorie=Mode");
  check("filtres enseigne et catégorie", filtre.length === 2 && col(filtre[1]!, "Enseigne") === "kiabi", filtre);
  const [mb, ...mois] = await exporter("barometre", ADMIN);
  check("mois incomplet signalé", mois[0]![mb!.indexOf("Période incomplète")] === "oui" && mois[0]![mb!.indexOf("Raison (période)")] === "période en cours");
  const [trace] = await query<{ n: number }>("select count(*)::int as n from journal_audit where admin_id = $1 and action = 'exporter_donnees' and details->>'vue' = any($2)", [ADMIN, [...VUES]]);
  check("chaque export réussi est tracé, aucun refus ne l'est", trace!.n === 6, trace);
} finally {
  await nettoyer();
  await query(RETOUR);
  await closePool();
}
if (ko > 0) {
  console.error(`${ko} échec(s).`);
  process.exit(1);
}
console.log("Export des rapports sur les prix : tout est vert.");
