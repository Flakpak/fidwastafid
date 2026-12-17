/**
 * Parité DATA-3a : le code d'avant (A, main@afb2852, mode direct) et le code d'après (B, API d'ingestion par
 * HTTP signé ; C, mode direct du nouveau code) rejouent les mêmes archives sur trois bases jetables ; les tables
 * résultantes doivent être identiques, hors identifiants, public_id et horodatages. Réseau et stockage coupés.
 *
 * Environnement : PARITE_CODE_A (dossier du code A, dépendances installées), PARITE_CODE_B (racine du nouveau code),
 * PARITE_ARTEFACTS (dossier contenant un sous-dossier par jour : j15, j16, j17, chacun avec « extractions-<run> »),
 * PARITE_RUNS (« j15=<run>,j16=<run>,j17=<run> »), PARITE_DB_A / _B / _C (URL des trois bases migrées),
 * PARITE_SORTIE (fichier JSON de résultat).
 * Le jeu de comparaison est fixé AVANT l'essai (liste des colonnes exclues ci-dessous) : on corrige le code, jamais la comparaison.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { creerClientIngestion, empreinteJeton } from "@fidwastafid/ingestion";
import { demarrerServeur } from "./ingestionServeur.js";

const env = (n: string) => {
  const v = process.env[n];
  if (!v) throw new Error(`${n} absent`);
  return v;
};
const CODE_A = env("PARITE_CODE_A");
const CODE_B = env("PARITE_CODE_B");
const ARTEFACTS = env("PARITE_ARTEFACTS");
const DB = { A: env("PARITE_DB_A"), B: env("PARITE_DB_B"), C: env("PARITE_DB_C") };
const RUNS = Object.fromEntries(env("PARITE_RUNS").split(",").map((x) => x.split("=") as [string, string]));
const JOURS = ["j15", "j16", "j17"];
const BLOC = path.join(CODE_B, "apps/web/tests/parite/bloc-reseau.mjs");
const sansSecret: NodeJS.ProcessEnv = { ...process.env };
for (const k of ["TSX_TSCONFIG_PATH", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_PUBLISHABLE_KEY", "DISCORD_WEBHOOK_URL"]) delete sansSecret[k];

function archivesDuJour(jour: string): string[] {
  const dossier = readdirSync(path.join(ARTEFACTS, jour)).find((d) => d.startsWith("extractions-"));
  if (!dossier) throw new Error(`pas d'extractions pour ${jour}`);
  const racine = path.join(ARTEFACTS, jour, dossier);
  return readdirSync(racine).filter((f) => f.endsWith(".json") && !f.endsWith(".trace.json")).sort().map((f) => path.join(racine, f));
}

// ───────── modes directs (A : ancien code ; C : nouveau code) ─────────
function direct(code: string, base: string, script: string, args: string[], extra: Record<string, string> = {}) {
  const tsx = path.join(code, "apps/pipeline/node_modules/tsx/dist/cli.mjs");
  const r = spawnSync(process.execPath, [tsx, script, ...args], {
    cwd: path.join(code, "apps/pipeline"),
    env: { ...sansSecret, DATABASE_URL: base, NODE_OPTIONS: `--import ${BLOC.replace(/\\/g, "/").replace(/^([A-Za-z]):/, "file:///$1:")}`, ...extra },
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`${script} ${args.join(" ")} : code ${r.status}\n${r.stdout.slice(-2000)}\n${r.stderr.slice(-2000)}`);
  return r.stdout + r.stderr;
}
function rejouerDirect(code: string, base: string) {
  const sortie: string[] = [];
  for (const jour of JOURS) {
    const tmp = mkdtempSync(path.join(tmpdir(), "parite-run-"));
    const run = RUNS[jour] as string;
    direct(code, base, "expirer-publies.mjs", []);
    for (const f of archivesDuJour(jour)) {
      const t0 = Date.now();
      direct(code, base, "insert-deals.mjs", [f], { GITHUB_RUN_ID: run, RUNNER_TEMP: tmp });
      sortie.push(`${jour} ${path.basename(f)} ${Date.now() - t0} ms`);
    }
    direct(code, base, "publier-auto.mjs", [], { AUTO_PUBLICATION: "on" });
    direct(code, base, "expirer-auto-draft.mjs", []);
  }
  return sortie;
}

// ───────── mode API (B) ─────────
async function rejouerApi(base: string, client: ReturnType<typeof creerClientIngestion>, racine: string, pool: pg.Pool, seulJour?: string) {
  const mesures: { jour: string; fichier: string; octets: number; ms: number }[] = [];
  const depots: { run: string; corps: Buffer }[] = [];
  for (const jour of seulJour ? [seulJour] : JOURS) {
    const run = RUNS[jour] as string;
    const ap = (m: string, c: string, corps?: unknown) => client.appeler(m, racine + c, corps as never);
    if (!seulJour) {
      const e = await ap("POST", `/runs/${run}/etapes/expirer-publies`, {});
      if (e.status !== 200) throw new Error(`expirer-publies ${e.status} ${e.texte}`);
    }
    for (const f of archivesDuJour(jour)) {
      const source = path.basename(f, ".json").split("_").pop() as string;
      const t = JSON.parse(readFileSync(f.replace(/\.json$/, ".trace.json"), "utf8"));
      const corps = {
        source,
        archive: JSON.parse(readFileSync(f, "utf8")),
        trace: { lus: t.lus, plafondAtteint: t.plafondAtteint, interrompu: t.interrompu, enseigne: t.enseigne, releves: t.releves, partielCrawlDelay: t.partielCrawlDelay === true, crawlDelayS: t.crawlDelayS ?? null },
        images_actives: false,
      };
      const octets = Buffer.from(JSON.stringify(corps));
      const t0 = Date.now();
      const dep = await ap("POST", `/runs/${run}/depots`, octets);
      if (dep.status !== 202) throw new Error(`dépôt ${source} : ${dep.status} ${dep.texte}`);
      for (;;) {
        const etat = await ap("GET", `/depots/${dep.json?.id}`);
        if (etat.json?.etat === "termine") break;
        if (etat.json?.etat === "echoue") throw new Error(`dépôt ${source} en échec : ${etat.json?.motif}`);
        await new Promise((r) => setTimeout(r, 100));
      }
      mesures.push({ jour, fichier: path.basename(f), octets: octets.length, ms: Date.now() - t0 });
      depots.push({ run, corps: octets });
    }
    if (!seulJour) {
      const pa = await ap("POST", `/runs/${run}/etapes/publier-auto`, { auto_publication: "on" });
      const ea = await ap("POST", `/runs/${run}/etapes/expirer-auto-draft`, {});
      if (pa.status !== 200 || ea.status !== 200) throw new Error(`étapes de fin : ${pa.status} ${ea.status}`);
    }
  }
  void base;
  void pool;
  return { mesures, depots };
}

// ───────── comparaison ─────────
const TABLES: Record<string, string> = {
  deals: `select (to_jsonb(d) - 'id' - 'public_id' - 'produit_id' - 'fusionne_dans' - 'created_at' - 'updated_at' - 'supprime_le' - 'image_purgee_le' - 'vu_le' - 'publication_prevue')
            || jsonb_build_object('produit', (select p.lien_canonique from produits p where p.id = d.produit_id)) as r from deals d`,
  produits: `select to_jsonb(p) - 'id' - 'premier_vu' - 'dernier_vu' as r from produits p`,
  releves_prix: `select (to_jsonb(x) - 'produit_id' - 'releve_le')
            || jsonb_build_object('produit', (select p.lien_canonique from produits p where p.id = x.produit_id)) as r from releves_prix x`,
  pipeline_runs: `select to_jsonb(t) - 'id' - 'cree_le' as r from pipeline_runs t`,
  pipeline_ecartes: `select to_jsonb(t) - 'id' - 'cree_le' as r from pipeline_ecartes t`,
  runs_qualite: `select to_jsonb(t) - 'id' - 'cree_le' as r from runs_qualite t`,
};
async function empreintes(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const sortie: Record<string, { n: number; lignes: Map<string, number> }> = {};
  for (const [table, sql] of Object.entries(TABLES)) {
    const { rows } = await pool.query<{ r: unknown }>(sql);
    const lignes = new Map<string, number>();
    for (const { r } of rows) {
      const cle = createHash("md5").update(JSON.stringify(r, Object.keys(r as object).sort())).digest("hex");
      lignes.set(cle, (lignes.get(cle) ?? 0) + 1);
    }
    sortie[table] = { n: rows.length, lignes };
  }
  await pool.end();
  return sortie;
}
function comparer(x: Awaited<ReturnType<typeof empreintes>>, y: Awaited<ReturnType<typeof empreintes>>) {
  return Object.keys(TABLES).map((table) => {
    const a = x[table] as { n: number; lignes: Map<string, number> };
    const b = y[table] as { n: number; lignes: Map<string, number> };
    let ecart = 0;
    for (const k of new Set([...a.lignes.keys(), ...b.lignes.keys()])) ecart += Math.abs((a.lignes.get(k) ?? 0) - (b.lignes.get(k) ?? 0));
    return { table, lignes_a: a.n, lignes_b: b.n, lignes_differentes: ecart };
  });
}

// ───────── déroulé ─────────
// Mêmes enseignes dans les trois bases : liste publique de fidwastafid.com (apps/web/tests/parite/enseignes.json).
const enseignes = (JSON.parse(readFileSync(path.join(CODE_B, "apps/web/tests/parite/enseignes.json"), "utf8")) as { data: { slug: string; nom: string }[] }).data;
for (const url of Object.values(DB)) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  for (const e of enseignes) await c.query("insert into enseignes (slug, nom) values ($1, $2) on conflict (slug) do nothing", [e.slug, e.nom]);
  await c.end();
}
const resultat: Record<string, unknown> = {};
const t0 = Date.now();
console.log("A : ancien code, mode direct …");
resultat.dureeA = rejouerDirect(CODE_A, DB.A);
console.log("C : nouveau code, mode direct …");
resultat.dureeC = rejouerDirect(CODE_B, DB.C);

console.log("B : nouveau code, API d'ingestion par HTTP …");
const CLE = randomBytes(32).toString("hex");
const JETON = randomBytes(32).toString("base64url");
process.env.INGESTION_ACTIVE = "on";
process.env.DATABASE_URL = DB.B;
process.env.INGESTION_DATABASE_URL = DB.B;
process.env.INGESTION_CLE_SIGNATURE = CLE;
delete process.env.SUPABASE_URL;
const poolB = new pg.Pool({ connectionString: DB.B, max: 2 });
await poolB.query("insert into ingestion_jetons (nom, empreinte) values ('parite', $1)", [empreinteJeton(JETON)]);
const { serveur, base } = await demarrerServeur();
const racine = new URL(base).pathname;
const client = creerClientIngestion({ base: new URL(base).origin, jeton: JETON, cle: CLE });
const { mesures, depots } = await rejouerApi(base, client, racine, poolB);
resultat.depotsApi = mesures;

const eA = await empreintes(DB.A);
const eB = await empreintes(DB.B);
const eC = await empreintes(DB.C);
resultat.A_contre_B = comparer(eA, eB);
resultat.A_contre_C = comparer(eA, eC);

console.log("rejeu : redépôt de tous les dépôts du 17/12 …");
const avantRejeu = await empreintes(DB.B);
const rejeu: { statut: number; id: string }[] = [];
for (const d of depots.filter((x) => x.run === RUNS.j17)) {
  const r = await client.appeler("POST", `${racine}/runs/${d.run}/depots`, d.corps);
  rejeu.push({ statut: r.status, id: r.json?.id });
}
const apresRejeu = await empreintes(DB.B);
resultat.rejeu = { depots_rejoues: rejeu.length, statuts: [...new Set(rejeu.map((r) => r.statut))], ecart: comparer(avantRejeu, apresRejeu) };
resultat.duree_totale_s = Math.round((Date.now() - t0) / 1000);
serveur.close();
await poolB.end();

writeFileSync(env("PARITE_SORTIE"), JSON.stringify(resultat, null, 2));
console.log(JSON.stringify({ A_contre_B: resultat.A_contre_B, A_contre_C: resultat.A_contre_C, rejeu: resultat.rejeu }, null, 2));
const total = [...(resultat.A_contre_B as { lignes_differentes: number }[]), ...(resultat.A_contre_C as { lignes_differentes: number }[]), ...((resultat.rejeu as { ecart: { lignes_differentes: number }[] }).ecart)].reduce((s, x) => s + x.lignes_differentes, 0);
const vide = (resultat.A_contre_B as { lignes_a: number }[]).every((x) => x.lignes_a === 0);
if (total > 0 || vide) {
  console.error(vide ? "ÉCHEC : tables vides, la comparaison ne prouve rien" : `ÉCHEC : ${total} ligne(s) différente(s)`);
  process.exit(1);
}
console.log("PARITÉ : 0 ligne différente.");
