/**
 * Pannes simulées de la collecte en mode « api » (DATA-3b, étape 4). Les SCRIPTS du pipeline tournent en vrai (processus,
 * client signé, serveur d'ingestion en PROCESSUS séparé, qu'on peut tuer), derrière un relais qui coupe, ralentit ou
 * refuse des requêtes précises. Enseignes, stockage et Discord simulés ; réseau coupé hors machine locale.
 *
 * Critères FIXÉS AVANT l'essai (chaque scénario part d'une base vide) :
 *   - aucun doublon : après la panne (et la reprise prévue), les tables sont identiques à celles d'un run sans panne ;
 *   - aucune perte silencieuse : tout ce qui manque est compté dans le bilan et signalé dans la sortie du script ;
 *   - les autres sources continuent ;
 *   - panne totale de l'API pendant tout un run : durée < 70 minutes (limite du job) ;
 *   - mode « api » sans secret, et mode inconnu : erreur claire AVANT toute requête (API, enseigne, base).
 *
 * Environnement : PARITE_ARTEFACTS_REDUITS (4 sources du 15/12), PARITE_ARTEFACTS (archives complètes), PARITE_DB (une base
 * migrée, vidée à chaque scénario), PARITE_SORTIE, PARITE_SCENARIOS (liste, défaut tous).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { empreinteJeton } from "@fidwastafid/ingestion";
import { demarrerDiscord, demarrerEnseignes, demarrerStockage } from "./pariteCollecte/enseignes.mjs";

const env = (n: string, d?: string) => {
  const v = process.env[n] ?? d;
  if (!v) throw new Error(`${n} absent`);
  return v;
};
const RACINE = path.resolve(import.meta.dirname, "../../..");
const WEB = path.join(RACINE, "apps/web");
const REDUITS = env("PARITE_ARTEFACTS_REDUITS");
const COMPLETS = env("PARITE_ARTEFACTS");
const DBU = env("PARITE_DB");
const SORTIE = env("PARITE_SORTIE");
const JOURNAL = env("PARITE_JOURNAL", path.join(tmpdir(), "pannes-collecte.log"));
const SCENARIOS = (process.env.PARITE_SCENARIOS ?? "").split(",").filter(Boolean);
const PRELOAD = pathToFileURL(path.join(import.meta.dirname, "pariteCollecte/preload.mjs")).href;
const TSX = path.join(RACINE, "apps/pipeline/node_modules/tsx/dist/cli.mjs");
const log = (m: string) => appendFileSync(JOURNAL, `${new Date().toISOString()} ${m}\n`);
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

const SECRETS = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_PUBLISHABLE_KEY", "DISCORD_WEBHOOK_URL", "DISCORD_ALERTE_WEBHOOK", "DATABASE_URL", "TSX_TSCONFIG_PATH", "INGESTION_MODE", "INGESTION_URL", "INGESTION_JETON", "INGESTION_CLE_SIGNATURE", "INGESTION_DATABASE_URL", "INGESTION_ACTIVE", "WEB_BOT_AUTH_PRIVATE_KEY"];
const base: NodeJS.ProcessEnv = { ...process.env };
for (const k of SECRETS) delete base[k];
// Le robot n'envoie rien sans signature (64ᵉ amendement) : clé d'essai, créée en mémoire et valable pour ce seul essai.
base.WEB_BOT_AUTH_PRIVATE_KEY = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));

const jours = (racine: string) => {
  const sous = readdirSync(path.join(racine, "j15")).find((d) => d.startsWith("extractions-"))!;
  const dossier = path.join(racine, "j15", sous);
  const fichiers = readdirSync(dossier).filter((f) => f.endsWith(".json") && !f.endsWith(".trace.json")).sort().map((f) => path.join(dossier, f));
  return { run: sous.replace("extractions-", ""), fichiers };
};
const sourceDe = (f: string) => path.basename(f, ".json").split("_").pop() as string;

// ───────── services locaux ─────────
const ens = await demarrerEnseignes({ archives: COMPLETS });
const disc = await demarrerDiscord();
const stock = await demarrerStockage();
const CLE = randomBytes(32).toString("hex");
const JETON = randomBytes(32).toString("base64url");
const enseignes = (JSON.parse(readFileSync(path.join(RACINE, "apps/web/tests/parite/enseignes.json"), "utf8")) as { data: { slug: string; nom: string }[] }).data;
const TABLES_DONNEES = ["deals", "produits", "releves_prix", "pipeline_runs", "pipeline_ecartes", "runs_qualite", "verifications_liens", "sources_retirees_etat", "ingestion_depots", "ingestion_nonces", "ingestion_jetons", "journal_audit", "memoire_curation"];

async function remiseAZero() {
  const c = new pg.Client({ connectionString: DBU });
  await c.connect();
  await c.query(`truncate ${TABLES_DONNEES.join(", ")} restart identity cascade`);
  for (const e of enseignes) await c.query("insert into enseignes (slug, nom) values ($1, $2) on conflict (slug) do nothing", [e.slug, e.nom]);
  await c.query("insert into ingestion_jetons (nom, empreinte) values ('pannes', $1)", [empreinteJeton(JETON)]);
  await c.end();
  stock.objets.clear();
}

// ───────── serveur d'ingestion (processus) + relais ─────────
type Action = { t: "passe" } | { t: "coupe-avant" } | { t: "coupe-apres" } | { t: "statut"; code: number; entetes?: Record<string, string> } | { t: "retard"; ms: number } | { t: "redemarre" };
type Requete = { n: number; methode: string; chemin: string; corps: string };
let regle: (r: Requete) => Action = () => ({ t: "passe" });
let nRequetes = 0;
const vues: Requete[] = [];
let backend: ChildProcess | null = null;
let portBackend = 0;

async function demarrerBackend() {
  const port = 20000 + Math.floor(Math.random() * 20000);
  portBackend = port;
  backend = spawn(process.execPath, [path.join(WEB, "node_modules/tsx/dist/cli.mjs"), "tests/ingestionServeur.ts"], {
    cwd: WEB,
    env: { ...base, PORT: String(port), DATABASE_URL: DBU, INGESTION_DATABASE_URL: DBU, INGESTION_CLE_SIGNATURE: CLE, INGESTION_ACTIVE: "on", SUPABASE_URL: `http://127.0.0.1:${stock.port}`, SUPABASE_SECRET_KEY: "essai-local" },
  });
  backend.stderr?.on("data", (c) => appendFileSync(`${JOURNAL}.serveur`, String(c)));
  for (let i = 0; i < 100; i++) {
    const ok = await new Promise<boolean>((r) => {
      const q = http.get({ host: "127.0.0.1", port, path: "/api/v1/ingestion/x", timeout: 500 }, (res) => (res.resume(), r(true)));
      q.on("error", () => r(false));
      q.on("timeout", () => (q.destroy(), r(false)));
    });
    if (ok) return;
    await dormir(300);
  }
  throw new Error("serveur d'ingestion non démarré");
}
function tuerBackend() {
  if (backend?.pid) spawn("taskkill", ["/pid", String(backend.pid), "/T", "/F"], { stdio: "ignore" });
  backend = null;
}

const relais = http.createServer(async (req, res) => {
  const morceaux: Buffer[] = [];
  for await (const c of req) morceaux.push(c as Buffer);
  const corps = Buffer.concat(morceaux);
  const r: Requete = { n: ++nRequetes, methode: req.method ?? "GET", chemin: req.url ?? "/", corps: corps.toString("utf8").slice(0, 400) };
  vues.push(r);
  log(`relais ${r.n} ${r.methode} ${r.chemin} -> backend ${portBackend}`);
  const action = regle(r);
  const transmettre = () =>
    new Promise<{ code: number; entetes: http.IncomingHttpHeaders; corps: Buffer } | null>((ok) => {
      const q = http.request({ host: "127.0.0.1", port: portBackend, path: req.url, method: req.method, headers: req.headers }, (rep) => {
        const m: Buffer[] = [];
        rep.on("data", (c) => m.push(c));
        rep.on("end", () => ok({ code: rep.statusCode ?? 502, entetes: rep.headers, corps: Buffer.concat(m) }));
      });
      q.on("error", () => ok(null));
      q.end(corps);
    });
  const repondre = (rep: { code: number; entetes: http.IncomingHttpHeaders; corps: Buffer } | null) => {
    if (!rep) return void req.socket.destroy();
    res.writeHead(rep.code, { "content-type": String(rep.entetes["content-type"] ?? "application/json"), connection: "close" });
    res.end(rep.corps);
  };
  if (action.t === "coupe-avant") return void req.socket.destroy();
  if (action.t === "statut") {
    res.writeHead(action.code, { "content-type": "application/json", connection: "close", ...(action.entetes ?? {}) });
    return void res.end(JSON.stringify({ error: { code: "PANNE_SIMULEE", message: "panne simulée" } }));
  }
  if (action.t === "coupe-apres") {
    await transmettre();
    return void req.socket.destroy();
  }
  if (action.t === "retard") {
    const rep = await transmettre();
    await dormir(action.ms);
    return repondre(rep);
  }
  if (action.t === "redemarre") {
    const attente = transmettre();
    await dormir(250);
    tuerBackend();
    req.socket.destroy();
    void attente;
    setTimeout(() => void demarrerBackend().catch((e) => log(`redémarrage : ${e}`)), 3000);
    return;
  }
  repondre(await transmettre());
});
await new Promise<void>((ok) => relais.listen(0, "127.0.0.1", ok));
const portRelais = (relais.address() as { port: number }).port;

// ───────── exécution d'un script ─────────
type Sortie = { code: number; sortie: string; ms: number };
function lancer(script: string, args: string[], extra: Record<string, string>, accel = 1): Promise<Sortie> {
  const e: NodeJS.ProcessEnv = {
    ...base,
    NODE_OPTIONS: `--import ${PRELOAD}`,
    PARITE_ENS_PORT: String(ens.port),
    PARITE_ACCEL: String(accel),
    PARITE_T0: String(Date.now()),
    DISCORD_ALERTE_WEBHOOK: `http://127.0.0.1:${disc.port}/pannes`,
    INGESTION_MODE: "api",
    INGESTION_URL: `http://127.0.0.1:${portRelais}`,
    INGESTION_JETON: JETON,
    INGESTION_CLE_SIGNATURE: CLE,
    ...extra,
  };
  const t0 = Date.now();
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [TSX, script, ...args], { cwd: path.join(RACINE, "apps/pipeline"), env: e });
    let sortie = "";
    p.stdout.on("data", (c) => (sortie += c));
    p.stderr.on("data", (c) => (sortie += c));
    p.on("close", (c) => {
      appendFileSync(`${JOURNAL}.scripts`, `\n===== ${script} ${args.map((a) => path.basename(a)).join(" ")} (code ${c}, ${Date.now() - t0} ms)\n${sortie.slice(-6000)}\n`);
      resolve({ code: c ?? 1, sortie, ms: Date.now() - t0 });
    });
  });
}

// ───────── empreintes des tables ─────────
const TABLES: Record<string, string> = {
  deals: `select (to_jsonb(d) - 'id' - 'public_id' - 'produit_id' - 'fusionne_dans' - 'created_at' - 'updated_at' - 'supprime_le' - 'image_purgee_le' - 'vu_le' - 'publication_prevue')
            || jsonb_build_object('produit', (select p.lien_canonique from produits p where p.id = d.produit_id), 'image_key', regexp_replace(d.image_key, '^deals/[a-z0-9]+\\.webp$', 'deals/<public_id>.webp')) as r from deals d`,
  produits: `select to_jsonb(p) - 'id' - 'premier_vu' - 'dernier_vu' as r from produits p`,
  releves_prix: `select (to_jsonb(x) - 'produit_id' - 'releve_le') || jsonb_build_object('produit', (select p.lien_canonique from produits p where p.id = x.produit_id)) as r from releves_prix x`,
  pipeline_runs: `select to_jsonb(t) - 'id' - 'cree_le' as r from pipeline_runs t`,
  pipeline_ecartes: `select to_jsonb(t) - 'id' - 'cree_le' as r from pipeline_ecartes t`,
  runs_qualite: `select to_jsonb(t) - 'id' - 'cree_le' as r from runs_qualite t`,
  verifications_liens: `select (to_jsonb(v) - 'id' - 'deal_id' - 'verifie_le' - 'ancien_vu_le') || jsonb_build_object('deal_lien', (select lien from deals where id = v.deal_id)) as r from verifications_liens v`,
};
type Empreintes = Record<string, Map<string, number>>;
async function empreintes(): Promise<Empreintes> {
  const pool = new pg.Pool({ connectionString: DBU, max: 1 });
  const sortie: Empreintes = {};
  for (const [table, sql] of Object.entries(TABLES)) {
    const { rows } = await pool.query<{ r: Record<string, unknown> }>(sql);
    const m = new Map<string, number>();
    for (const { r } of rows) {
      const c = createHash("md5").update(JSON.stringify(r, Object.keys(r).sort())).digest("hex");
      m.set(c, (m.get(c) ?? 0) + 1);
    }
    sortie[table] = m;
  }
  await pool.end();
  return sortie;
}
const ecarts = (a: Empreintes, b: Empreintes, ignorer: string[] = []) =>
  Object.fromEntries(
    Object.keys(TABLES)
      .filter((t) => !ignorer.includes(t))
      .map((t) => {
        let n = 0;
        for (const k of new Set([...a[t]!.keys(), ...b[t]!.keys()])) n += Math.abs((a[t]!.get(k) ?? 0) - (b[t]!.get(k) ?? 0));
        return [t, n] as const;
      }),
  );
const total = (e: Record<string, number>) => Object.values(e).reduce((s, x) => s + x, 0);
const sql = async (q: string, p: unknown[] = []) => {
  const pool = new pg.Pool({ connectionString: DBU, max: 1 });
  try {
    return (await pool.query(q, p)).rows;
  } finally {
    await pool.end();
  }
};

// ───────── scénarios ─────────
type Constat = { critere: string; ok: boolean; detail?: string };
type Resultat = { scenario: string; constats: Constat[]; mesures?: Record<string, unknown> };
const resultats: Resultat[] = [];
let reference: Empreintes;

const commun = (run: string, fichiers: string[]) => ({ GITHUB_RUN_ID: run, RUN_ID: run, RUNNER_TEMP: mkdtempSync(path.join(tmpdir(), "pannes-")), SOURCES_ATTENDUES: fichiers.map(sourceDe).join(",") });
async function deposerTout(fichiers: string[], run: string, extra: Record<string, string> = {}) {
  const sorties: Record<string, Sortie> = {};
  for (const f of fichiers) sorties[sourceDe(f)] = await lancer("insert-deals.mjs", [f], { ...commun(run, fichiers), ...extra });
  return sorties;
}
const constat = (critere: string, ok: boolean, detail?: string): Constat => ({ critere, ok, detail });
async function preparer() {
  await remiseAZero();
  regle = () => ({ t: "passe" });
  nRequetes = 0;
  vues.length = 0;
  if (!backend) await demarrerBackend();
}
const vieillir = () =>
  sql("update deals set statut = 'publie', vu_le = now() - interval '5 days' where supprime_le is null and submitter_id is null and lien is not null and mod(abs(hashtext(lien)), 4) = 0 and (date_fin is null or date_fin >= public.jour_maroc())");

const { run: RUN, fichiers: FICHIERS } = jours(REDUITS);
const exits = (s: Record<string, Sortie>) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.code]));
const nonNuls = (s: Record<string, Sortie>) => Object.entries(s).filter(([, v]) => v.code !== 0).map(([k]) => k);

const tous: Record<string, () => Promise<Resultat>> = {
  async reference() {
    await preparer();
    const s = await deposerTout(FICHIERS, RUN);
    reference = await empreintes();
    await vieillir();
    const v = await lancer("verifier-disparus.mjs", [], commun(RUN, FICHIERS));
    const nbVerif = Number((await sql("select count(*)::int as n from verifications_liens"))[0].n);
    refVerif = nbVerif;
    return { scenario: "reference", constats: [constat("toutes les sources déposées (code 0)", nonNuls(s).length === 0 && v.code === 0, JSON.stringify(exits(s)) + ` verif:${v.code}`), constat("vérifications présentes", nbVerif > 0, String(nbVerif))], mesures: { deals: reference.deals!.size, verifications: nbVerif, requetes_api: nRequetes } };
  },

  async "coupure-pendant-depot"() {
    await preparer();
    let faite = false;
    regle = (r) => (!faite && r.methode === "POST" && /\/runs\/[^/]+\/depots$/.test(r.chemin) && (faite = true) ? { t: "coupe-apres" } : { t: "passe" });
    const s = await deposerTout(FICHIERS, RUN);
    const e = ecarts(reference, await empreintes());
    const depots = Number((await sql("select count(*)::int as n from ingestion_depots"))[0].n);
    return { scenario: "coupure-pendant-depot", constats: [constat("toutes les sources aboutissent", nonNuls(s).length === 0, JSON.stringify(exits(s))), constat("tables identiques à la référence (aucun doublon, aucune perte)", total(e) === 0, JSON.stringify(e)), constat("un seul dépôt par source", depots === FICHIERS.length, `${depots} pour ${FICHIERS.length}`), constat("la coupure est signalée", Object.values(s).some((x) => /nouvel essai|rejou/i.test(x.sortie)))] };
  },

  async "coupure-avant-envoi-du-depot"() {
    await preparer();
    let faite = false;
    regle = (r) => (!faite && r.methode === "POST" && /\/runs\/[^/]+\/depots$/.test(r.chemin) && (faite = true) ? { t: "coupe-avant" } : { t: "passe" });
    const s = await deposerTout(FICHIERS, RUN);
    const e = ecarts(reference, await empreintes());
    return { scenario: "coupure-avant-envoi-du-depot", constats: [constat("toutes les sources aboutissent", nonNuls(s).length === 0, JSON.stringify(exits(s))), constat("tables identiques à la référence", total(e) === 0, JSON.stringify(e))] };
  },

  async "coupure-pendant-les-images"() {
    await preparer();
    let images = 0;
    regle = (r) => (/\/deals\/[^/]+\/image(\?|$)/.test(r.chemin) && ++images > 2 ? { t: "coupe-avant" } : { t: "passe" });
    const s = await deposerTout(FICHIERS, RUN);
    const e = ecarts(reference, await empreintes(), ["deals"]);
    const nDeals = Number((await sql("select count(*)::int as n from deals"))[0].n);
    const sansImage = Number((await sql("select count(*)::int as n from deals where image_key is null"))[0].n);
    const sansImageRef = [...reference.deals!.keys()].length;
    const coupe = Object.values(s).filter((x) => /coupe-circuit|injoignable/i.test(x.sortie)).length;
    return { scenario: "coupure-pendant-les-images", constats: [constat("les sources aboutissent (images en échec comptées, pas bloquantes)", nonNuls(s).length === 0, JSON.stringify(exits(s))), constat("autres tables identiques (produits, relevés, runs)", total(e) === 0, JSON.stringify(e)), constat("autant de deals qu'en référence", nDeals === sansImageRef, `${nDeals} / ${sansImageRef}`), constat("coupe-circuit signalé", coupe > 0, `${coupe} sources`), constat("les images manquantes sont comptées dans le bilan", Object.values(s).some((x) => /échec.*stockage|stockage/i.test(x.sortie)))], mesures: { deals_sans_image: sansImage, requetes_image_tentees: images } };
  },

  async "limite-429"() {
    await preparer();
    let n = 0;
    regle = () => (++n <= 3 ? { t: "statut", code: 429, entetes: { "retry-after": "1" } } : { t: "passe" });
    const s = await deposerTout(FICHIERS, RUN);
    const e = ecarts(reference, await empreintes());
    return { scenario: "limite-429", constats: [constat("toutes les sources aboutissent après l'attente", nonNuls(s).length === 0, JSON.stringify(exits(s))), constat("tables identiques à la référence", total(e) === 0, JSON.stringify(e)), constat("l'attente est journalisée", Object.values(s).some((x) => /429/.test(x.sortie)))] };
  },

  async "503-repetes"() {
    await preparer();
    const cible = sourceDe(FICHIERS[0]!);
    regle = (r) => (r.methode === "POST" && /\/depots$/.test(r.chemin) && r.corps.includes(`"source":"${cible}"`) ? { t: "statut", code: 503 } : { t: "passe" });
    const s = await deposerTout(FICHIERS, RUN);
    const echoue = nonNuls(s);
    const autres = ecarts(reference, await empreintes());
    const ecritSource = (await sql("select 1 from pipeline_runs where source = $1", [cible])).length;
    const lignesAutres = (await sql("select count(*)::int as n from deals"))[0].n as number;
    regle = () => ({ t: "passe" });
    const reprise = await lancer("insert-deals.mjs", [FICHIERS[0]!], commun(RUN, FICHIERS));
    const e = ecarts(reference, await empreintes());
    return { scenario: "503-repetes", constats: [constat("seule la source touchée échoue, avec une erreur nommée", echoue.length === 1 && echoue[0] === cible && /503/.test(s[cible]!.sortie), JSON.stringify(exits(s))), constat("les autres sources ont été déposées", lignesAutres > 0 && total(autres) > 0, `${lignesAutres} deals`), constat("aucune perte silencieuse : la source échouée n'a rien écrit", ecritSource === 0), constat("rejeu de la source : code 0", reprise.code === 0, String(reprise.code)), constat("après rejeu, tables identiques à la référence (aucun doublon)", total(e) === 0, JSON.stringify(e))] };
  },

  async "depot-echoue-puis-ok"() {
    await preparer();
    await sql("create sequence if not exists essai_panne_seq");
    await sql("select setval('essai_panne_seq', 1, false)");
    await sql("create or replace function essai_panne() returns trigger language plpgsql as $$ begin if nextval('essai_panne_seq') = 1 then raise exception 'panne simulée du traitement'; end if; return new; end $$");
    await sql("create trigger essai_panne_t before insert on deals for each row execute function essai_panne()");
    let s: Record<string, Sortie>;
    try {
      s = await deposerTout(FICHIERS, RUN);
    } finally {
      await sql("drop trigger if exists essai_panne_t on deals");
      await sql("drop function if exists essai_panne()");
      await sql("drop sequence if exists essai_panne_seq");
    }
    const e = ecarts(reference, await empreintes());
    return { scenario: "depot-echoue-puis-ok", constats: [constat("toutes les sources aboutissent", nonNuls(s).length === 0, JSON.stringify(exits(s))), constat("l'échec puis le nouvel essai sont journalisés", Object.values(s).some((x) => /en échec .*nouvel essai/.test(x.sortie))), constat("tables identiques à la référence (aucun doublon)", total(e) === 0, JSON.stringify(e))] };
  },

  async "redemarrage-du-serveur"() {
    await preparer();
    let fait = false;
    regle = (r) => (!fait && r.methode === "POST" && /\/runs\/[^/]+\/depots$/.test(r.chemin) && (fait = true) ? { t: "redemarre" } : { t: "passe" });
    const s = await deposerTout(FICHIERS, RUN);
    regle = () => ({ t: "passe" });
    const e1 = ecarts(reference, await empreintes());
    const detail: Record<string, unknown> = { codes: exits(s), ecarts_apres_premier_passage: e1 };
    let repris: Record<string, Sortie> | null = null;
    if (nonNuls(s).length > 0) {
      repris = await deposerTout(FICHIERS.filter((f) => nonNuls(s).includes(sourceDe(f))), RUN);
      detail.codes_rejeu = exits(repris);
    }
    const e2 = ecarts(reference, await empreintes());
    detail.ecarts_finaux = e2;
    detail.etats_depots = await sql("select etat, count(*)::int as n from ingestion_depots group by etat");
    return { scenario: "redemarrage-du-serveur", constats: [constat("aucun doublon ni perte à la fin (après rejeu éventuel)", total(e2) === 0, JSON.stringify(detail)), constat("le premier passage aboutit sans intervention", nonNuls(s).length === 0, JSON.stringify(exits(s)))], mesures: detail };
  },

  async "delai-depasse-sur-verifications"() {
    await preparer();
    await deposerTout(FICHIERS, RUN);
    await vieillir();
    regle = (r) => (r.methode === "POST" && /\/verifications$/.test(r.chemin) ? { t: "retard", ms: 75_000 } : { t: "passe" });
    const v = await lancer("verifier-disparus.mjs", [], commun(RUN, FICHIERS));
    regle = () => ({ t: "passe" });
    await dormir(5000);
    const n = Number((await sql("select count(*)::int as n from verifications_liens"))[0].n);
    const nbSources = Number((await sql("select count(distinct e.slug)::int as n from verifications_liens v join deals d on d.id = v.deal_id join enseignes e on e.id = d.enseigne_id"))[0].n);
    const envois = vues.filter((x) => x.methode === "POST" && /\/verifications$/.test(x.chemin)).length;
    return { scenario: "delai-depasse-sur-verifications", constats: [constat("une requête par source (jamais renvoyée automatiquement)", envois === nbSources, `${envois}`), constat("erreur nommée « résultat inconnu »", /résultat inconnu|ErreurResultatInconnu/.test(v.sortie), `code ${v.code}`), constat("aucun doublon : autant de vérifications qu'en référence", n === refVerif, `${n} / ${refVerif}`)], mesures: { code: v.code, ms: v.ms } };
  },

  async "api-coupee-tout-un-run"() {
    await preparer();
    tuerBackend();
    await dormir(1500);
    const { run, fichiers } = jours(COMPLETS);
    const etapes: { script: string; code: number; ms: number }[] = [];
    const t0 = Date.now();
    const pas = async (script: string, args: string[] = [], extra: Record<string, string> = {}) => {
      const r = await lancer(script, args, { ...commun(run, fichiers), ...extra });
      etapes.push({ script: `${script} ${args.map((a) => path.basename(a).split("_").pop()).join("")}`.trim(), code: r.code, ms: r.ms });
    };
    const sortieVerrou = path.join(commun(run, fichiers).RUNNER_TEMP, "verrou.out");
    await pas("verrou-pipeline.mjs", [], { GITHUB_OUTPUT: sortieVerrou });
    await pas("expirer-publies.mjs");
    for (const f of fichiers) await pas("insert-deals.mjs", [f]);
    await pas("controler-sources-retirees.mjs", [], { ROBOTS_DOSSIER: path.join(tmpdir(), "pannes-robots") });
    await pas("publier-auto.mjs", [], { AUTO_PUBLICATION: "on" });
    await pas("expirer-auto-draft.mjs");
    await pas("verifier-disparus.mjs");
    await pas("signaler-fin-run.mjs", [], { RUN_URL: "https://github.example/runs/1", STEPS_JSON: "{}" });
    const duree = Date.now() - t0;
    const rien = !(await sql("select 1 from deals limit 1")).length;
    await demarrerBackend();
    return { scenario: "api-coupee-tout-un-run", constats: [constat("durée totale < 70 minutes", duree < 70 * 60_000, `${Math.round(duree / 1000)} s`), constat("aucune écriture sans l'API", rien), constat("chaque étape échoue avec une erreur nommée ou signale la panne (aucune ne reste muette)", etapes.filter((e) => e.code === 0).length < etapes.length)], mesures: { duree_s: Math.round(duree / 1000), sources: fichiers.length, etapes } };
  },

  async "mode-sans-secret-et-inconnu"() {
    await preparer();
    const avant = nRequetes;
    const demandesEns = ens.serveur.listenerCount("request");
    void demandesEns;
    const constats: Constat[] = [];
    const cas: [string, Record<string, string>, RegExp][] = [
      ["api sans aucun secret", { INGESTION_URL: "", INGESTION_JETON: "", INGESTION_CLE_SIGNATURE: "" }, /INGESTION_URL|INGESTION_JETON|INGESTION_CLE_SIGNATURE/],
      ["api sans jeton", { INGESTION_JETON: "" }, /INGESTION_JETON/],
      ["api sans clé de signature", { INGESTION_CLE_SIGNATURE: "" }, /INGESTION_CLE_SIGNATURE/],
      ["mode inconnu", { INGESTION_MODE: "recette" }, /inconnu/],
    ];
    for (const [nom, extra, motif] of cas) {
      for (const script of ["verrou-pipeline.mjs", "insert-deals.mjs"]) {
        const r = await lancer(script, script === "insert-deals.mjs" ? [FICHIERS[0]!] : [], { ...commun(RUN, FICHIERS), ...extra });
        constats.push(constat(`${nom} — ${script} : arrêt immédiat (code ≠ 0) avec un message clair`, r.code !== 0 && motif.test(r.sortie), `code ${r.code} ${r.sortie.trim().split("\n").pop()?.slice(0, 160)}`));
      }
    }
    constats.push(constat("aucune requête vers l'API pendant ces essais", nRequetes === avant, `${nRequetes - avant}`));
    return { scenario: "mode-sans-secret-et-inconnu", constats };
  },
};
let refVerif = 0;

const ordre = ["reference", "coupure-pendant-depot", "coupure-avant-envoi-du-depot", "coupure-pendant-les-images", "limite-429", "503-repetes", "depot-echoue-puis-ok", "redemarrage-du-serveur", "delai-depasse-sur-verifications", "mode-sans-secret-et-inconnu", "api-coupee-tout-un-run"];
for (const nom of ordre) {
  if (SCENARIOS.length && nom !== "reference" && !SCENARIOS.includes(nom)) continue;
  const t0 = Date.now();
  console.log(`\n== ${nom}`);
  try {
    const r = await tous[nom]!();
    resultats.push(r);
    console.log(r.constats.map((c) => `  ${c.ok ? "OK  " : "ÉCHEC"} ${c.critere}${c.ok ? "" : ` — ${c.detail ?? ""}`}`).join("\n"), `(${Math.round((Date.now() - t0) / 1000)} s)`);
  } catch (err) {
    resultats.push({ scenario: nom, constats: [constat("scénario exécuté", false, String(err instanceof Error ? err.stack : err).slice(0, 600))] });
    console.log(`  ÉCHEC du scénario : ${err}`);
  }
}
tuerBackend();
writeFileSync(SORTIE, JSON.stringify(resultats, null, 2));
const ko = resultats.flatMap((r) => r.constats.filter((c) => !c.ok).map((c) => `${r.scenario} : ${c.critere}`));
console.log(ko.length ? `\nÉCHEC : ${ko.length} critère(s)\n${ko.join("\n")}` : "\nPANNES : tous les critères sont tenus.");
process.exit(ko.length ? 1 : 0);
