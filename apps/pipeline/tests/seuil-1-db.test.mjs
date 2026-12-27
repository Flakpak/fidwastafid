// Journal des écartés et règle unique (lot SEUIL-1, quarante-quatrième amendement,
// migration 0048), sur une base de TEST migrée (CI : job integration ; local :
// docker, image de la CI). Refuse toute base distante.
//
// Un VRAI insert-deals.mjs tourne sur une archive et sa trace : motifs du journal,
// produits déjà en base non journalisés, ligne du rapport quotidien ; puis purge à
// 30 jours, RLS, table absente (le pipeline continue et le signale), résumé du lundi.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { ecrireArchiveEtTrace } from "../_lib/traceScraper.mjs";
import { lireResume } from "../_lib/resumeRun.mjs";
import { enregistrerEcartes, motifAccepte } from "../_lib/journalEcartes.mjs";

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

const SLUG = "test-seuil1";
const AILLEURS = "test-seuil1-ailleurs";
const SOURCE = "test-seuil1";
const dossierPipeline = fileURLToPath(new URL("..", import.meta.url));
const dossier = mkdtempSync(join(tmpdir(), "seuil-1-"));
const client = new pg.Client({ connectionString: url });
await client.connect();
const un = async (sql, params = []) => (await client.query(sql, params)).rows[0];
const tous = async (sql, params = []) => (await client.query(sql, params)).rows;

/** EAN-13 valide (clé de contrôle calculée). */
function ean13(douze) {
  const somme = [...douze].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return douze + ((10 - (somme % 10)) % 10);
}
const EAN = ean13("611100000042");

const element = (nom, prix, barre, categorie, extra = {}) => ({
  titre: `Seuil un ${nom}`,
  prix_promo: prix,
  prix_normal: barre,
  categorie,
  description: null,
  photo_url: null,
  lien: `https://exemple.test/seuil-1/${nom}`,
  date_fin: null,
  enseigne: SLUG,
  ville: "National",
  statut: "auto_draft",
  ...extra,
});

function lancer(nom, elements, releves = elements) {
  const temp = join(dossier, nom);
  mkdirSync(temp);
  const archive = join(dossier, `2026-12-06_05-00_${SOURCE}.json`);
  ecrireArchiveEtTrace(archive, elements, {
    lus: releves.length,
    plafondAtteint: false,
    interrompu: false,
    enseigne: SLUG,
    releves: releves.map((e) => ({
      titre: e.titre, prix: e.prix_promo, prixNormal: e.prix_normal, lien: e.lien, dateFin: null, photoUrl: null,
      ...(e.disponible === false ? { disponible: false } : {}),
    })),
  });
  const env = { ...process.env, RUNNER_TEMP: temp, GITHUB_RUN_ID: "424242" };
  delete env.SUPABASE_URL;
  delete env.SUPABASE_SECRET_KEY;
  const sortie = execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", archive], { cwd: dossierPipeline, env, stdio: "pipe" }).toString();
  return { sortie, discord: Object.values(lireResume(temp)).join("\n") };
}

try {
  console.log("Migration 0048");
  const table = await un(
    `select c.relrowsecurity as rls, (select count(*)::int from pg_policies p where p.tablename = 'pipeline_ecartes') as policies
       from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'pipeline_ecartes'`
  );
  check("table pipeline_ecartes créée, RLS activée, aucune politique", table?.rls === true && table.policies === 0);
  const index = (await tous(`select indexname from pg_indexes where tablename = 'pipeline_ecartes'`)).map((r) => r.indexname);
  check("index (cree_le) et (source, motif)", index.includes("pipeline_ecartes_cree_le_idx") && index.includes("pipeline_ecartes_source_motif_idx"));

  console.log("Run simulé (insert-deals.mjs réel)");
  await client.query(`insert into enseignes (slug, nom) values ($1, 'Test SEUIL-1'), ($2, 'Test SEUIL-1 ailleurs')`, [SLUG, AILLEURS]);
  // Même EAN vendu 100 DH ailleurs aujourd'hui : un barré à 300 est gonflé (> 2 × 100).
  const { id: produitAilleurs } = await un(
    `insert into produits (enseigne_id, lien_canonique, titre, ean, categorie) values ((select id from enseignes where slug = $1), 'https://ailleurs.test/p', 'Crème ailleurs', $2, 'Beauté') returning id`,
    [AILLEURS, EAN]
  );
  await client.query(`insert into releves_prix (produit_id, prix, source_releve) values ($1, 100, 'scraping')`, [produitAilleurs]);
  // Produit déjà en base (fiche expirée, jamais publiée) : écarté par la remise, mais pas journalisé.
  const dejaLa = element("deja-en-base", 95, 100, "Mode");
  await client.query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, statut, score, lien)
     values ('sxdejaenba', $1, (select id from enseignes where slug = $2), 'Mode', 'physique', 95, 100, 'expire', 0, $3)`,
    [dejaLa.titre, SLUG, dejaLa.lien]
  );
  const elements = [
    element("iphone", 10000, 10500, "High-Tech"),
    element("iphone-mode", 10000, 10500, "Mode"),
    element("excessive", 15, 100, "Maison"),
    element("epuise", 50, 100, "Maison", { disponible: false }),
    element("biere", 5, 10, "Alimentaire", { titre: "Seuil un bière blonde 33 cl" }),
    element("gonfle", 150, 300, "Beauté", { ean: EAN }),
    element("frigo", 8000, 8240, "Électroménager"),
    element("maison-10", 900, 1000, "Maison"),
    element("maison-90", 90, 100, "Maison"),
    element("occasion", 500, 1000, "High-Tech", { titre: "Seuil un iPhone d'occasion" }),
    element("pirate", 500, 1000, "Gaming", { titre: "Seuil un PS4 flashée jailbreak" }),
    dejaLa,
  ];
  const run = lancer("run", elements);
  const insere = (await tous(`select titre from deals where enseigne_id = (select id from enseignes where slug = $1) and statut = 'auto_draft'`, [SLUG])).map((r) => r.titre);
  check("règle unique à l'insertion : iPhone High-Tech, frigo, 10 % et 100 DH insérés",
    ["iphone", "frigo", "maison-10"].every((n) => insere.includes(`Seuil un ${n}`)) && insere.length === 3);
  const journal = await tous(`select titre, motif, categorie, prix::float8 as prix, prix_barre::float8 as barre, economie::float8 as economie, remise::float8 as remise, run_id::int as run
                                from pipeline_ecartes where source = $1 order by titre`, [SOURCE]);
  const motifDe = (nom) => journal.find((l) => l.titre === `Seuil un ${nom}` || l.titre === nom)?.motif;
  check("remise_insuffisante : iPhone en Mode, 90 au lieu de 100", motifDe("iphone-mode") === "remise_insuffisante" && motifDe("maison-90") === "remise_insuffisante");
  check("remise_excessive : 85 %", motifDe("excessive") === "remise_excessive");
  check("epuise", motifDe("epuise") === "epuise");
  check("contenu_exclu", motifDe("Seuil un bière blonde 33 cl") === "contenu_exclu");
  check("prix_barre_gonfle", motifDe("gonfle") === "prix_barre_gonfle");
  check("non_neuf (65ᵉ amendement) : écarté et journalisé, jamais inséré", motifDe("Seuil un iPhone d'occasion") === "non_neuf" && !insere.includes("Seuil un iPhone d'occasion"));
  check("produit_pirate (65ᵉ amendement) : écarté et journalisé, jamais inséré", motifDe("Seuil un PS4 flashée jailbreak") === "produit_pirate" && !insere.includes("Seuil un PS4 flashée jailbreak"));
  check("produit déjà en base : non journalisé", motifDe("deja-en-base") === undefined);
  check("huit écartés journalisés, rien d'autre", journal.length === 8);
  const mode = journal.find((l) => l.titre === "Seuil un iphone-mode");
  check("colonnes : catégorie, prix, barré, économie, remise, run", mode?.categorie === "Mode" && mode.prix === 10000 && mode.barre === 10500 && mode.economie === 500 && mode.remise === 4.76 && mode.run === 424242);
  check("rapport quotidien : écartés par motif",
    run.discord.includes(`${SOURCE} : écartés : 8 (remise_insuffisante 2, remise_excessive 1, epuise 1, prix_barre_gonfle 1, contenu_exclu 1, non_neuf 1, produit_pirate 1)`));

  console.log("Code en service avant la migration 0055");
  check("base à jour : motifs « non_neuf » et « produit_pirate » acceptés", (await motifAccepte(client, "non_neuf")) && (await motifAccepte(client, "produit_pirate")));
  await client.query("begin");
  await client.query("alter table public.pipeline_ecartes drop constraint pipeline_ecartes_motif_check");
  await client.query("alter table public.pipeline_ecartes add constraint pipeline_ecartes_motif_check check (motif in ('remise_insuffisante', 'remise_excessive', 'epuise', 'prix_barre_gonfle', 'contenu_exclu', 'report_plafond')) not valid");
  const avant = await enregistrerEcartes(client, ["non_neuf", "produit_pirate"].map((motif) => ({ source: SOURCE, titre: "Seuil un ancien", motif })), { purger: false });
  check("base d'avant : lignes non écrites et signalées, transaction intacte", avant.motifsInconnus === 2 && (await un("select 1 as ok")).ok === 1);
  await client.query("rollback");

  console.log("Purge à 30 jours");
  await client.query(
    `insert into pipeline_ecartes (run_id, source, titre, motif, cree_le) values
       (1, $1, 'vieux 31 jours', 'epuise', now() - interval '31 days'),
       (1, $1, 'récent 29 jours', 'epuise', now() - interval '29 days')`,
    [SOURCE]
  );
  const purge = await enregistrerEcartes(client, []);
  const restants = (await tous(`select titre from pipeline_ecartes where source = $1 and run_id = 1`, [SOURCE])).map((r) => r.titre);
  check("ligne de plus de 30 jours purgée, ligne de 29 jours conservée", purge.statut === "ecrit" && purge.purges >= 1 && restants.join() === "récent 29 jours");

  console.log("Résumé du lundi");
  const { messages } = await un(`select array_to_string(analytique.resume_hebdomadaire(public.jour_maroc() + 1), E'\\n') as messages`);
  check("section « Écartés de la semaine » : total, ≥ 100 DH, motifs, catégories",
    /Écartés de la semaine : \d+/.test(messages) && /Économie d'au moins 100 DH : \d+/.test(messages) &&
      messages.includes("• motif remise_insuffisante : ") && messages.includes("• catégorie Mode : "));

  console.log("RLS");
  for (const role of ["anon", "authenticated"]) {
    await client.query("begin");
    await client.query(`set local role ${role}`);
    let refuse = false;
    try {
      await client.query("select count(*) from public.pipeline_ecartes");
    } catch (err) {
      refuse = /permission denied/.test(err.message);
    }
    await client.query("rollback");
    check(`lecture ${role} refusée`, refuse);
  }
  await client.query("begin");
  await client.query("set local role service_role");
  const service = await un("select count(*)::int as n from public.pipeline_ecartes");
  await client.query("rollback");
  check("lecture par le rôle de service", service.n >= 7);

  console.log("Table absente : le pipeline continue et le signale");
  await client.query("alter table public.pipeline_ecartes rename to pipeline_ecartes_absente");
  try {
    const sansTable = lancer("sans-table", [element("sans-table", 50, 100, "Maison"), element("sans-table-faible", 95, 100, "Maison")]);
    const n = await un(`select count(*)::int as n from deals where titre = 'Seuil un sans-table'`);
    check("deal inséré malgré la table absente", n.n === 1);
    check("signalement Discord explicite", sansTable.discord.includes("table pipeline_ecartes absente") && sansTable.discord.includes("1 écarté(s) de test-seuil1 non enregistré(s)"));
  } finally {
    await client.query("alter table public.pipeline_ecartes_absente rename to pipeline_ecartes");
  }
} finally {
  rmSync(dossier, { recursive: true, force: true });
  await client.query("delete from pipeline_ecartes where source = $1", [SOURCE]);
  await client.query("delete from pipeline_runs where source = $1", [SOURCE]);
  await client.query("delete from journal_audit where cible_type = 'deal' and cible_id in (select public_id from deals where enseigne_id = (select id from enseignes where slug = $1))", [SLUG]);
  await client.query("delete from deals where enseigne_id in (select id from enseignes where slug = any($1::text[]))", [[SLUG, AILLEURS]]);
  await client.query("delete from produits where enseigne_id in (select id from enseignes where slug = any($1::text[]))", [[SLUG, AILLEURS]]);
  await client.query("delete from enseignes where slug = any($1::text[])", [[SLUG, AILLEURS]]);
  await client.end();
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
