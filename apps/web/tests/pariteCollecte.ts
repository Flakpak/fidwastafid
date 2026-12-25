/**
 * Parité DATA-3b : les SCRIPTS du pipeline rejouent les archives du 15, 16 et 17/12 (étapes dans l'ordre du workflow,
 * AVEC images, descriptions et vérification des disparus) sur trois bases jetables :
 *   A = code de main (afb2852), mode direct ;  B = scripts de DATA-3b en mode « api » (serveur d'ingestion en processus) ;
 *   C = mêmes scripts en mode « base ».
 * Les enseignes sont jouées par un serveur local déterministe (images valides, refusées, absentes, corrompues ; pages
 * disponibles, épuisées, disparues), le stockage et Discord sont simulés ; le réseau est coupé hors machine locale.
 *
 * Critères FIXÉS AVANT l'essai : 0 ligne différente sur deals (image_key et image_source compris), produits,
 * releves_prix, pipeline_runs, pipeline_ecartes, runs_qualite, verifications_liens, sources_retirees_etat, hors
 * identifiants, public_id et horodatages ; mêmes objets de stockage (clé et empreinte) ; mêmes RESUME_JSON ; mêmes
 * messages Discord, hors la ligne « mode : … ». On corrige le code, jamais la comparaison.
 *
 * Environnement : PARITE_CODE_A (dossier du code A, dépendances installées), PARITE_ARTEFACTS (j15, j16, j17),
 * PARITE_DB_A / _B / _C, PARITE_SORTIE (JSON), PARITE_ACCEL (facteur de temps, défaut 1), PARITE_JOURS (défaut j15,j16,j17),
 * PARITE_MODES (défaut A,B,C).
 */
import { spawn } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { empreinteJeton } from "@fidwastafid/ingestion";
import { demarrerDiscord, demarrerEnseignes, demarrerStockage } from "./pariteCollecte/enseignes.mjs";

const env = (n: string, defaut?: string) => {
  const v = process.env[n] ?? defaut;
  if (!v) throw new Error(`${n} absent`);
  return v;
};
const RACINE_B = path.resolve(import.meta.dirname, "../../..");
const CODE: Record<string, string> = { A: env("PARITE_CODE_A"), B: RACINE_B, C: RACINE_B };
const ARTEFACTS = env("PARITE_ARTEFACTS");
const DB: Record<string, string> = { A: env("PARITE_DB_A"), B: env("PARITE_DB_B"), C: env("PARITE_DB_C") };
const JOURS = env("PARITE_JOURS", "j15,j16,j17").split(",");
const MODES = env("PARITE_MODES", "A,B,C").split(",");
const ACCEL = Number(env("PARITE_ACCEL", "1"));
const T0 = Date.now();
// Même horloge accélérée que les processus enfants (preload.mjs) : le serveur d'ingestion du harnais vérifie l'horodatage des signatures.
if (ACCEL > 1) {
  const reel = Date.now.bind(Date);
  Date.now = () => T0 + (reel() - T0) * ACCEL;
}
const JOURNAL = env("PARITE_JOURNAL", path.join(tmpdir(), "parite-collecte.log"));
const PRELOAD = pathToFileURL(path.join(import.meta.dirname, "pariteCollecte/preload.mjs")).href;
const SOURCES_SECRETS = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_PUBLISHABLE_KEY", "DISCORD_WEBHOOK_URL", "DISCORD_ALERTE_WEBHOOK", "DATABASE_URL", "TSX_TSCONFIG_PATH", "INGESTION_MODE", "INGESTION_URL", "INGESTION_JETON", "INGESTION_CLE_SIGNATURE", "WEB_BOT_AUTH_PRIVATE_KEY"];
const sansSecret: NodeJS.ProcessEnv = { ...process.env };
for (const k of SOURCES_SECRETS) delete sansSecret[k];
// Le robot n'envoie rien sans signature (64ᵉ amendement) : clé d'essai, créée en mémoire et valable pour ce seul essai.
sansSecret.WEB_BOT_AUTH_PRIVATE_KEY = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
const log = (m: string) => appendFileSync(JOURNAL, `${new Date().toISOString()} ${m}\n`);

function dossierJour(jour: string) {
  const sous = readdirSync(path.join(ARTEFACTS, jour)).find((d) => d.startsWith("extractions-"));
  if (!sous) throw new Error(`pas d'extractions pour ${jour}`);
  return { racine: path.join(ARTEFACTS, jour, sous), run: sous.replace("extractions-", "") };
}
const archives = (jour: string) => {
  const { racine } = dossierJour(jour);
  return readdirSync(racine).filter((f) => f.endsWith(".json") && !f.endsWith(".trace.json")).sort().map((f) => path.join(racine, f));
};
const sourceDe = (f: string) => path.basename(f, ".json").split("_").pop() as string;

// ───────── services locaux ─────────
const ens = await demarrerEnseignes({ archives: ARTEFACTS });
const disc = await demarrerDiscord();
const stock: Record<string, Awaited<ReturnType<typeof demarrerStockage>>> = {};
for (const m of MODES) stock[m] = await demarrerStockage();

// ───────── bases : remises à zéro (tables de données seulement), enseignes identiques ─────────
const TABLES_DONNEES = ["deals", "produits", "releves_prix", "pipeline_runs", "pipeline_ecartes", "runs_qualite", "verifications_liens", "sources_retirees_etat", "ingestion_depots", "ingestion_nonces", "ingestion_jetons", "journal_audit", "memoire_curation"];
const enseignes = (JSON.parse(readFileSync(path.join(RACINE_B, "apps/web/tests/parite/enseignes.json"), "utf8")) as { data: { slug: string; nom: string }[] }).data;
for (const m of MODES) {
  const c = new pg.Client({ connectionString: DB[m] });
  await c.connect();
  await c.query(`truncate ${TABLES_DONNEES.join(", ")} restart identity cascade`);
  for (const e of enseignes) await c.query("insert into enseignes (slug, nom) values ($1, $2) on conflict (slug) do nothing", [e.slug, e.nom]);
  await c.end();
}

// ───────── serveur d'ingestion (mode B) ─────────
const CLE = randomBytes(32).toString("hex");
const JETON = randomBytes(32).toString("base64url");
let base = "";
let serveurB: { close: () => void } | null = null;
if (MODES.includes("B")) {
  process.env.INGESTION_ACTIVE = "on";
  process.env.DATABASE_URL = DB.B;
  process.env.INGESTION_DATABASE_URL = DB.B;
  process.env.INGESTION_CLE_SIGNATURE = CLE;
  process.env.SUPABASE_URL = `http://127.0.0.1:${stock.B!.port}`;
  process.env.SUPABASE_SECRET_KEY = "essai-local";
  const pool = new pg.Pool({ connectionString: DB.B, max: 1 });
  await pool.query("insert into ingestion_jetons (nom, empreinte) values ('parite', $1)", [empreinteJeton(JETON)]);
  await pool.end();
  const { demarrerServeur } = await import("./ingestionServeur.js");
  const d = await demarrerServeur();
  serveurB = d.serveur;
  base = new URL(d.base).origin;
}

// ───────── exécution d'un script ─────────
type Etape = { jour: string; script: string; argument?: string; ms: number; code: number };
function lancer(mode: string, script: string, args: string[], extra: Record<string, string>): Promise<{ code: number; sortie: string }> {
  const code = CODE[mode] as string;
  const tsx = path.join(code!, "apps/pipeline/node_modules/tsx/dist/cli.mjs");
  const e: NodeJS.ProcessEnv = {
    ...sansSecret,
    NODE_OPTIONS: `--import ${PRELOAD}`,
    PARITE_ENS_PORT: String(ens.port),
    PARITE_ACCEL: String(ACCEL),
    PARITE_T0: String(T0),
    DISCORD_ALERTE_WEBHOOK: `http://127.0.0.1:${disc.port}/${mode}`,
    ...(mode === "B"
      ? { INGESTION_MODE: "api", INGESTION_URL: base, INGESTION_JETON: JETON, INGESTION_CLE_SIGNATURE: CLE }
      : { DATABASE_URL: DB[mode]!, SUPABASE_URL: `http://127.0.0.1:${stock[mode]!.port}`, SUPABASE_SECRET_KEY: "essai-local", ...(mode === "C" ? { INGESTION_MODE: "base" } : {}) }),
    ...extra,
  };
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [tsx, script, ...args], { cwd: path.join(code!, "apps/pipeline"), env: e });
    let sortie = "";
    p.stdout.on("data", (c) => (sortie += c));
    p.stderr.on("data", (c) => (sortie += c));
    p.on("close", (c) => {
      appendFileSync(`${JOURNAL}.${mode}`, `\n===== ${script} ${args.join(" ")} (code ${c})\n${sortie.slice(-20000)}\n`);
      resolve({ code: c ?? 1, sortie });
    });
  });
}

// ───────── un mode, du 15 au 17 ─────────
async function executerMode(mode: string) {
  const etapes: Etape[] = [];
  const resumes: Record<string, string[]> = {};
  const verrous: string[] = [];
  const pool = new pg.Pool({ connectionString: DB[mode], max: 1 });
  for (const jour of JOURS) {
    const { run } = dossierJour(jour);
    const tmp = mkdtempSync(path.join(tmpdir(), `parite-${mode}-${jour}-`));
    const commun = { GITHUB_RUN_ID: run, RUN_ID: run, RUNNER_TEMP: tmp, SOURCES_ATTENDUES: archives(jour).map(sourceDe).join(",") };
    const pas = async (script: string, args: string[] = [], extra: Record<string, string> = {}, tolerer = false) => {
      const t0 = Date.now();
      const r = await lancer(mode, script, args, { ...commun, ...extra });
      etapes.push({ jour, script, argument: args[0] ? path.basename(args[0]) : undefined, ms: Date.now() - t0, code: r.code });
      log(`${mode} ${jour} ${script} ${args[0] ? path.basename(args[0]) : ""} code ${r.code} ${Date.now() - t0} ms`);
      if (r.code !== 0 && !tolerer) throw new Error(`${mode} ${jour} ${script} ${args.join(" ")} : code ${r.code}\n${r.sortie.slice(-2500)}`);
      return r.sortie;
    };
    const sortieVerrou = join(tmp, "verrou.out");
    await pas("verrou-pipeline.mjs", [], { GITHUB_OUTPUT: sortieVerrou });
    verrous.push(readFileSync(sortieVerrou, "utf8").replace(/\r/g, ""));
    await pas("expirer-publies.mjs");
    for (const f of archives(jour)) {
      const s = await pas("insert-deals.mjs", [f]);
      (resumes[`${jour} ${path.basename(f)}`] ??= []).push(...s.split("\n").filter((l) => l.startsWith("RESUME_JSON=")));
    }
    await pas("controler-sources-retirees.mjs", [], { ROBOTS_DOSSIER: join(tmp, "sources-retirees") }, true);
    await pas("publier-auto.mjs", [], { AUTO_PUBLICATION: "on" });
    await pas("expirer-auto-draft.mjs");
    if (jour !== JOURS[0]) {
      // Même préparation dans les trois bases : un quart des deals devient « publié, non revu depuis 5 jours »
      await pool.query("update deals set statut = 'publie', vu_le = now() - interval '5 days' where supprime_le is null and submitter_id is null and lien is not null and mod(abs(hashtext(lien)), 4) = 0 and (date_fin is null or date_fin >= public.jour_maroc())");
      await pas("verifier-disparus.mjs");
    }
    const steps = JSON.stringify({ sources_retirees: { outcome: "success" }, publication: { outcome: "success" }, expiration_auto_draft: { outcome: "success" }, disparus: { outcome: "success" } });
    await pas("signaler-fin-run.mjs", [], { RUN_URL: `https://github.example/runs/${run}`, STEPS_JSON: steps });
  }
  await pool.end();
  return { etapes, resumes, verrous };
}
const join = path.join;

console.log(`modes ${MODES.join(",")} en parallèle, jours ${JOURS.join(",")}, facteur de temps ${ACCEL} …`);
const t0 = Date.now();
const resultats = Object.fromEntries(await Promise.all(MODES.map(async (m) => [m, await executerMode(m)] as const)));
const duree_totale_s = Math.round((Date.now() - t0) / 1000);

// ───────── comparaison ─────────
const TABLES: Record<string, string> = {
  deals: `select (to_jsonb(d) - 'id' - 'public_id' - 'produit_id' - 'fusionne_dans' - 'created_at' - 'updated_at' - 'supprime_le' - 'image_purgee_le' - 'vu_le' - 'publication_prevue')
            || jsonb_build_object('produit', (select p.lien_canonique from produits p where p.id = d.produit_id), 'image_key', regexp_replace(d.image_key, '^deals/[a-z0-9]+\\.webp$', 'deals/<public_id>.webp')) as r from deals d`,
  produits: `select to_jsonb(p) - 'id' - 'premier_vu' - 'dernier_vu' as r from produits p`,
  releves_prix: `select (to_jsonb(x) - 'produit_id' - 'releve_le')
            || jsonb_build_object('produit', (select p.lien_canonique from produits p where p.id = x.produit_id)) as r from releves_prix x`,
  pipeline_runs: `select to_jsonb(t) - 'id' - 'cree_le' as r from pipeline_runs t`,
  pipeline_ecartes: `select to_jsonb(t) - 'id' - 'cree_le' as r from pipeline_ecartes t`,
  runs_qualite: `select to_jsonb(t) - 'id' - 'cree_le' as r from runs_qualite t`,
  verifications_liens: `select (to_jsonb(v) - 'id' - 'deal_id' - 'verifie_le' - 'ancien_vu_le') || jsonb_build_object('deal_lien', (select lien from deals where id = v.deal_id)) as r from verifications_liens v`,
  sources_retirees_etat: `select to_jsonb(s) - 'change_le' - 'verifie_le' as r from sources_retirees_etat s`,
};
type Empreintes = Record<string, { n: number; lignes: Map<string, number> }>;
async function empreintes(url: string): Promise<Empreintes> {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const sortie: Empreintes = {};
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
const comparer = (x: Empreintes, y: Empreintes) =>
  Object.keys(TABLES).map((table) => {
    const a = x[table]!;
    const b = y[table]!;
    let ecart = 0;
    for (const k of new Set([...a.lignes.keys(), ...b.lignes.keys()])) ecart += Math.abs((a.lignes.get(k) ?? 0) - (b.lignes.get(k) ?? 0));
    return { table, lignes_a: a.n, lignes_b: b.n, lignes_differentes: ecart };
  });
const emp: Record<string, Empreintes> = {};
for (const m of MODES) emp[m] = await empreintes(DB[m]!);

// clés d objets = deals/<public_id>.webp (public_id aléatoire) : comparées par les empreintes de leur contenu
const objets = (m: string) => [...stock[m]!.objets.values()].sort().join("\n");
const normaliser = (corps: string) => corps.split("\\n").filter((l) => !/^mode : /.test(l)).join("\\n");
const discord = (m: string) => (disc.messages.get(`/${m}`) ?? []).map(normaliser);
const egal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const resultat: Record<string, unknown> = { commit_teste: env("PARITE_COMMIT", "inconnu"), jours: JOURS, modes: MODES, facteur_temps: ACCEL, duree_totale_s };
const contre: Record<string, unknown> = {};
const total: number[] = [];
for (const m of MODES.filter((x) => x !== "A")) {
  const tables = comparer(emp.A!, emp[m]!);
  total.push(...tables.map((t) => t.lignes_differentes));
  const stockage = objets("A") === objets(m);
  const resumes = egal(resultats.A!.resumes, resultats[m]!.resumes);
  const messages = egal(discord("A"), discord(m));
  const verrous = egal(resultats.A!.verrous, resultats[m]!.verrous);
  contre[`A_contre_${m}`] = { tables, objets_de_stockage: { a: stock.A!.objets.size, autre: stock[m]!.objets.size, identiques: stockage }, resume_json_identiques: resumes, messages_discord: { a: discord("A").length, autre: discord(m).length, identiques: messages }, sorties_verrou_identiques: verrous };
  if (!stockage || !resumes || !messages || !verrous) total.push(1);
}
resultat.comparaisons = contre;
resultat.details = {
  resumes: Object.fromEntries(MODES.map((m) => [m, resultats[m]!.resumes])),
  discord: Object.fromEntries(MODES.map((m) => [m, discord(m)])),
  objets: Object.fromEntries(MODES.map((m) => [m, objets(m).split("\n")])),
};
resultat.durees_par_mode_s = Object.fromEntries(MODES.map((m) => [m, Math.round(resultats[m]!.etapes.reduce((s, e) => s + e.ms, 0) / 1000)]));
resultat.etapes = Object.fromEntries(MODES.map((m) => [m, resultats[m]!.etapes]));

// Requêtes de l'API par fenêtre de 10 minutes (durée « virtuelle » : la fenêtre réelle est divisée par le facteur de temps)
if (MODES.includes("B")) {
  const pool = new pg.Pool({ connectionString: DB.B, max: 1 });
  const { rows } = await pool.query<{ t: number }>("select extract(epoch from recu_le)::float8 as t from ingestion_nonces order by recu_le");
  await pool.end();
  const fenetre = 600 / ACCEL;
  let max = 0;
  for (let i = 0, j = 0; i < rows.length; i++) {
    while (rows[i]!.t - rows[j]!.t > fenetre) j++;
    max = Math.max(max, i - j + 1);
  }
  resultat.requetes_api = { total: rows.length, max_par_10_min: max };
}
serveurB?.close();
writeFileSync(env("PARITE_SORTIE"), JSON.stringify(resultat, null, 2));
const resume = JSON.stringify(contre, (k, v) => (k === "etapes" ? undefined : v), 1);
console.log(resume);
const vide = Object.values(contre).some((c) => (c as { tables: { lignes_a: number }[] }).tables.every((t) => t.lignes_a === 0));
if (vide) {
  console.error("ÉCHEC : tables vides, la comparaison ne prouve rien");
  process.exit(1);
}
if (total.some((x) => x > 0)) {
  console.error(`ÉCHEC : écart(s) — voir ${env("PARITE_SORTIE")}`);
  process.exit(1);
}
console.log("PARITÉ : 0 ligne différente, mêmes objets de stockage, mêmes RESUME_JSON, mêmes messages Discord.");
process.exit(0);
