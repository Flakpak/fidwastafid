// État des sources retirées (lot CONF-1b, 51ᵉ amendement, migration 0051) et séries d'échecs,
// sur une base de TEST migrée (CI : job integration ; local : docker, image de la CI).
// Refuse toute base distante.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { SQL_ENREGISTRER_ETAT } from "../_lib/controleSourcesRetirees.mjs";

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
const RUN = 9876543; // marqueur des lignes pipeline_runs de ce test
const dossierPipeline = fileURLToPath(new URL("..", import.meta.url));

try {
  console.log("Migration 0051 : table, RLS, amorçage");
  const table = await un(
    "select c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'sources_retirees_etat'"
  );
  check("table créée, RLS activée", table?.rls === true);
  const droits = await un(
    `select bool_or(has_table_privilege(r, 'public.sources_retirees_etat', 'select')) as lecture
       from unnest(array['anon', 'authenticated']) r`
  );
  check("aucun droit pour anon ni authenticated", droits.lecture === false);
  const { rows: amorce } = await client.query("select source, accessible from public.sources_retirees_etat where source in ('bestmark', 'decathlon') order by source");
  check("bestmark et decathlon amorcées inaccessibles", amorce.length === 2 && amorce.every((l) => l.accessible === false));

  console.log("Enregistrement de l'état : date de changement");
  await client.query("begin");
  await client.query("update public.sources_retirees_etat set change_le = '2026-01-01', verifie_le = '2026-01-01' where source = 'decathlon'");
  await client.query(SQL_ENREGISTRER_ETAT, ["decathlon", false, "HTTP 403"]);
  const stable = await un("select accessible, change_le::date::text as change, verifie_le > '2026-06-01' as recent, detail from public.sources_retirees_etat where source = 'decathlon'");
  check("même état : date de changement conservée, vérification mise à jour", stable.change === "2026-01-01" && stable.recent === true && stable.detail === "HTTP 403");
  await client.query(SQL_ENREGISTRER_ETAT, ["decathlon", true, "HTTP 200, 1 produit(s) reconnu(s)"]);
  const change = await un("select accessible, change_le > '2026-06-01' as recent from public.sources_retirees_etat where source = 'decathlon'");
  check("état changé : date de changement mise à jour", change.accessible === true && change.recent === true);
  await client.query(SQL_ENREGISTRER_ETAT, ["source-test-nouvelle", false, "premier contrôle"]);
  check("source jamais vue : ligne créée", (await un("select accessible from public.sources_retirees_etat where source = 'source-test-nouvelle'")).accessible === false);
  await client.query("rollback");

  console.log("Séries d'échecs : source retirée ignorée, source active inchangée");
  await client.query("delete from public.pipeline_runs where run_id = $1", [RUN]);
  for (const source of ["bestmark", "test-conf1b-active"]) {
    for (let i = 0; i < (source === "bestmark" ? 4 : 2); i++) {
      await client.query(
        "insert into public.pipeline_runs (source, run_id, cause, extraits, retenus, inseres, doublons, cree_le) values ($1, $2, 'injoignable', 0, 0, 0, 0, now() - ($3 || ' days')::interval)",
        [source, RUN, String(i)]
      );
    }
  }
  const sortie = execFileSync(process.execPath, ["--import", "tsx", "verifier-sources-mortes.mjs"], {
    cwd: dossierPipeline,
    env: { ...process.env, DATABASE_URL: url, SOURCES_ATTENDUES: "" },
    stdio: "pipe",
  }).toString();
  const alertes = sortie.split("\n").filter((l) => l.startsWith("ALERTE=")).map((l) => JSON.parse(l.slice(7)));
  check("source active en série (2 échecs, seuil 2) : alerte émise", alertes.some((a) => a.source === "test-conf1b-active" && a.cause === "injoignable" && a.serie === 2));
  check("Bestmark, retirée (4 échecs) : aucune alerte", !alertes.some((a) => a.source === "bestmark") && sortie.includes("retirée - bestmark : ignorée"));
} finally {
  await client.query("rollback").catch(() => {});
  await client.query("delete from public.pipeline_runs where run_id = $1", [RUN]);
  await client.end();
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
