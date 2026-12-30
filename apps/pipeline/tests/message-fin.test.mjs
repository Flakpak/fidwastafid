// Message Discord unique de fin de collecte (SRC-8) : le vrai preparer-bilan.mjs range le bilan de chaque job, le vrai
// signaler-fin-run.mjs les lit et envoie, contre une fausse API et un faux Discord sur cette machine. Aucun réseau extérieur.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ETAPES_SOURCES, JOBS_COLLECTE, jobDeSource, lireSourcesAttendues, SOURCES_AUTRE_JOB } from "../_lib/messageFinRun.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, "..", "..", "..");
const YML = readFileSync(join(RACINE, ".github", "workflows", "pipeline-quotidien.yml"), "utf8").replace(/\r/g, "");
const ATTENDUES = lireSourcesAttendues(YML.match(/SOURCES_ATTENDUES: >-\n([\s\S]*?)\n\njobs:/)[1]);
const TSX = join(ICI, "..", "node_modules", "tsx", "dist", "cli.mjs");
let echecs = 0;
const check = (nom, ok, vu) => {
  console.log(`${ok ? "  ok" : "ÉCHEC"} — ${nom}`);
  if (!ok) {
    echecs++;
    if (vu !== undefined) console.log(vu);
  }
};

let lignes = [];
let messages = [];
const serveur = createServer((req, res) => {
  let corps = "";
  req.on("data", (c) => (corps += c));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/discord") {
      messages.push(JSON.parse(corps).content);
      return res.writeHead(204).end();
    }
    return res.end(JSON.stringify({ lignes }));
  });
});
await new Promise((r) => serveur.listen(0, "127.0.0.1", r));
const origine = `http://127.0.0.1:${serveur.address().port}`;

const AVAL = { cle_robot: "success", publication: "success", expiration_auto_draft: "success", revalidation: "success" };
/** Étapes d'un job, toutes réussies, puis les changements demandés. */
const etapesDe = (job, plus = {}) => ({
  ...(job === "pipeline" ? AVAL : { cle_robot: "success" }),
  ...Object.fromEntries(ATTENDUES.filter((s) => jobDeSource(s) === job).flatMap((s) => ETAPES_SOURCES[s].map((id) => [id, "success"]))),
  ...plus,
});
const ligne = (source, cause = "ok", inseres = 3) => ({ source, cause, extraits: 10, retenus: 5, inseres: cause === "ok" ? inseres : 0, doublons: 0, interrompu: false });

/** Une collecte entière. `jobs` : { job: { resultat, etapes, fichiers, bilan: "absent" | "abîmé" } }. */
async function collecte({ lignes: l = ATTENDUES.map((s) => ligne(s)), jobs = {} } = {}) {
  lignes = l;
  messages = [];
  const racine = mkdtempSync(join(tmpdir(), "message-fin-"));
  for (const job of JOBS_COLLECTE) {
    const { etapes, fichiers = {}, bilan, resultat } = jobs[job] ?? {};
    if (bilan === "absent" || resultat === "skipped") continue;
    const temp = join(racine, "temp", job);
    mkdirSync(join(temp, "fidwastafid-robots"), { recursive: true });
    for (const [nom, contenu] of Object.entries(fichiers)) writeFileSync(join(temp, nom), contenu);
    const steps = Object.fromEntries(Object.entries(etapesDe(job, etapes)).map(([id, outcome]) => [id, { outcome, conclusion: "success", outputs: { fichier: "SORTIE-SECRETE" } }]));
    const r = spawnSync(process.execPath, [join(RACINE, ".github", "scripts", "preparer-bilan.mjs"), join(racine, "bilans", job)], { env: { ...process.env, RUNNER_TEMP: temp, STEPS_JSON: JSON.stringify(steps) }, encoding: "utf8" });
    if (r.status !== 0) throw new Error(r.stderr);
    if (bilan === "abîmé") writeFileSync(join(racine, "bilans", job, "etapes.json"), "{coupé");
  }
  const env = {
    ...process.env,
    INGESTION_MODE: "api",
    INGESTION_URL: origine,
    INGESTION_JETON: "essai",
    INGESTION_CLE_SIGNATURE: "ab".repeat(32),
    DISCORD_ALERTE_WEBHOOK: `${origine}/discord`,
    SOURCES_ATTENDUES: ATTENDUES.join(","),
    RUN_ID: "7",
    RUN_URL: "https://github.com/exemple/depot/actions/runs/7",
    BILANS_DOSSIER: join(racine, "bilans"),
    RESULTATS_JSON: JSON.stringify(Object.fromEntries(JOBS_COLLECTE.map((j) => [j, jobs[j]?.resultat ?? "success"]))),
  };
  delete env.RUNNER_TEMP;
  delete env.STEPS_JSON;
  const code = await new Promise((ok) => {
    const p = spawn(process.execPath, [TSX, "signaler-fin-run.mjs"], { cwd: join(ICI, ".."), env });
    let sortie = "";
    p.stdout.on("data", (c) => (sortie += c));
    p.stderr.on("data", (c) => (sortie += c));
    p.on("close", (c) => {
      if (c !== 0) console.log(sortie);
      ok(c);
    });
  });
  const secret = existsSync(join(racine, "bilans", "skechers", "etapes.json")) && readFileSync(join(racine, "bilans", "skechers", "etapes.json"), "utf8").includes("SECRETE");
  rmSync(racine, { recursive: true, force: true });
  const m = messages[0] ?? "";
  if (process.env.MONTRER) console.log(`\n--- message (${m.length} caractères)\n${m}\n---`);
  return { code, m, n: messages.length, secret, tete: m.split("\n")[0], toutes: ATTENDUES.every((s) => new RegExp(`(^|[ ,•])${s} `, "m").test(m)) };
}
const bon = (r) => r.code === 0 && r.n === 1 && r.m.length <= 2000;
const sauf = (sources, autres = []) => [...ATTENDUES.filter((s) => !sources.includes(s)).map((s) => ligne(s)), ...autres];

console.log("1. tout réussi");
{
  const r = await collecte();
  check("un seul message, COMPLET, 29 sources sur 29 avec leur vrai nombre", bon(r) && r.toutes && r.tete.startsWith("✅ fidwastafid — run COMPLET") && r.tete.endsWith("29/29 sources collectées, 87 deal(s) inséré(s)"), r.m);
  check("aucune sortie d'étape dans le bilan transmis", r.secret === false);
  const calme = await collecte({ lignes: ATTENDUES.map((s) => ligne(s, "deja_en_base")) });
  check("journée sans nouveauté : les 29 sources tiennent encore dans le message, COMPLET", bon(calme) && calme.toutes && calme.tete.includes("COMPLET"), calme.m);
  const charge = await collecte({
    lignes: ATTENDUES.map((s, i) => ligne(s, i % 3 ? "ok" : "deja_en_base", 100)),
    jobs: { pipeline: { fichiers: { "fidwastafid-resume.json": JSON.stringify(Object.fromEntries(ATTENDUES.map((s) => [s, `🗑️ ${s} : écartés : ${"9".repeat(60)}`]))) } } },
  });
  check("journée chargée : le résumé est coupé, jamais une source", bon(charge) && charge.toutes && /… et \d+ autres$/.test(charge.m), charge.m);
}

console.log("2. une enseigne en échec");
{
  const r = await collecte({ lignes: sauf(["puma"], [ligne("puma", "injoignable")]), jobs: { "nouvelles-enseignes": { etapes: { scraping_puma: "failure", insertion_puma: "skipped" } } } });
  check("PARTIEL, 28 sur 29, Puma nommée avec sa cause, les autres présentes", bon(r) && r.toutes && r.tete.includes("PARTIEL") && r.tete.includes("28/29") && r.m.includes("• puma : ÉCHEC — injoignable, 0 inséré(s)"), r.m);
  check("son job a réussi : aucun job annoncé en échec", !r.m.includes("Collecte incomplète"));
}

console.log("3. un job annulé avant d'avoir commencé ses étapes");
{
  const r = await collecte({ lignes: sauf(["skechers"]), jobs: { skechers: { resultat: "cancelled", bilan: "absent" } } });
  check("le message part, PARTIEL, le job est nommé et Skechers dit pourquoi elle manque", bon(r) && r.toutes && r.tete.includes("PARTIEL") && r.m.includes("Collecte incomplète : job skechers annulé ou coupé avant la fin") && r.m.includes("• skechers : ÉCHEC — job skechers annulé ou coupé avant la fin"), r.m);
  const s = await collecte({ lignes: sauf(["skechers"]), jobs: { skechers: { resultat: "skipped" } } });
  check("job non lancé : dit « non exécuté », pas « illisible »", bon(s) && s.m.includes("• skechers : ÉCHEC — job skechers non exécuté") && !s.m.includes("illisible"), s.m);
}

console.log("4. un job coupé par sa limite de temps");
{
  const r = await collecte({
    lignes: sauf(["king-jouet", "gobebe"]),
    jobs: { "nouvelles-enseignes": { resultat: "cancelled", etapes: { scraping_king_jouet: "cancelled", insertion_king_jouet: "skipped", scraping_gobebe: "skipped", insertion_gobebe: "skipped" } } },
  });
  check("PARTIEL, enseignes déjà déposées avec leurs vrais nombres", bon(r) && r.toutes && r.tete.includes("27/29") && ["delonghi", "puma", "dolidol"].every((x) => new RegExp(`${x} (: ok — ok, )?3`).test(r.m)), r.m);
  check("enseigne coupée et enseigne jamais lue distinguées", r.m.includes("• king-jouet : ÉCHEC — étape coupée avant la fin") && r.m.includes("• gobebe : ÉCHEC — étape de collecte non exécutée"), r.m);
  const p = await collecte({ lignes: sauf(["mojaa"]), jobs: { pipeline: { resultat: "cancelled", etapes: { scraping_mojaa: "cancelled", insertion_mojaa: "skipped", publication: "cancelled", expiration_auto_draft: "skipped", revalidation: "skipped" } } } });
  check("« pipeline » coupé : le message part quand même et cite la publication", bon(p) && p.m.includes("Étapes aval en échec : publication automatique") && p.m.includes("job pipeline annulé ou coupé"), p.m);
}

console.log("5. une enseigne coupée par SOURCES_COUPEES");
{
  const r = await collecte({ lignes: sauf(["dolidol"], [ligne("dolidol", "coupee")]), jobs: { "nouvelles-enseignes": { etapes: { insertion_dolidol: "skipped" } } } });
  check("COMPLET, 29 sur 29, Dolidol dite coupée par l'interrupteur", bon(r) && r.toutes && r.tete.includes("COMPLET") && r.tete.includes("29/29") && /dolidol : ok — coupée par l'interrupteur|coupée par l'interrupteur : dolidol 0/.test(r.m), r.m);
}

console.log("6. état illisible");
for (const bilan of ["absent", "abîmé"]) {
  const r = await collecte({ jobs: { "nouvelles-enseignes": { bilan } } });
  check(`bilan ${bilan} d'un job réussi : c'est dit, et rien n'est annoncé partiel à tort`, bon(r) && r.toutes && r.tete.includes("COMPLET") && r.m.includes(`état du job nouvelles-enseignes illisible (bilan ${bilan}`), r.m);
}
{
  const r = await collecte({ lignes: sauf(["gobebe"]), jobs: { "nouvelles-enseignes": { bilan: "absent", resultat: "failure" } } });
  check("bilan absent d'un job en échec : PARTIEL, job et enseigne nommés", bon(r) && r.tete.includes("PARTIEL") && r.m.includes("Collecte incomplète : job nouvelles-enseignes en échec") && r.m.includes("• gobebe : ÉCHEC — job nouvelles-enseignes en échec"), r.m);
  const t = await collecte({ lignes: [], jobs: Object.fromEntries(JOBS_COLLECTE.map((j) => [j, { bilan: "absent", resultat: "cancelled" }])) });
  check("tout annulé, aucun bilan : le message part, ÉCHOUÉ", bon(t) && t.tete.includes("ÉCHOUÉ") && t.tete.includes("0/29"), t.m);
}

console.log("refus de sites, photos, alertes et éditions des trois jobs");
{
  const incidents = (...x) => x.map((i) => JSON.stringify(i)).join("\n") + "\n";
  const r = await collecte({
    jobs: {
      pipeline: { fichiers: { "fidwastafid-robots/incidents.jsonl": incidents({ type: "refus", detail: "https://inwi.ma/a (interdit par robots.txt)" }), "fidwastafid-alertes.json": '{"b":"⚠️ alerte de pipeline"}', "fidwastafid-photos-nombres.json": '{"biougnach":2}', "fidwastafid-photos-causes.json": '{"biougnach":{"HTTP 400":2}}', "fidwastafid-resume.json": '{"edition-x":"Édition ouverte"}' } },
      "nouvelles-enseignes": { fichiers: { "fidwastafid-robots/incidents.jsonl": incidents({ type: "refus", detail: "https://ma.puma.com/b (interdit par robots.txt)" }, { type: "blocage", detail: "https://gobebe.ma (3 réponses 403)" }), "fidwastafid-photos-causes.json": '{"puma":{"format non reconnu":3,"HTTP 404":1}}' } },
      skechers: { fichiers: { "fidwastafid-robots/incidents.jsonl": incidents({ type: "injoignable", detail: "https://www.skechers.ma/robots.txt (HTTP 503)" }) } },
    },
  });
  check("incidents des trois jobs additionnés", r.m.includes("URL refusées par robots.txt : 2 · domaines suspendus : 1") && r.m.includes("Domaines injoignables : 1 — www.skechers.ma (HTTP 503)"), r.m);
  check("photos refusées : celles de « pipeline » et celles des jobs à part", r.m.includes("biougnach : 2 offre(s) non publiée(s), photo non lue (HTTP 400)") && r.m.includes("puma : 4 photo(s) non lue(s) (format non reconnu, HTTP 404)"), r.m);
  check("alertes reprises ; ouverture d'édition dans son propre message, comme avant", r.m.includes("⚠️ alerte de pipeline") && messages.length === 2 && messages[1] === "Édition ouverte", messages);
  const c = await collecte({ jobs: { skechers: { resultat: "failure", etapes: { cle_robot: "failure" } } } });
  check("clé du robot en échec dans un job à part : l'étape et son job sont cités, une seule fois", c.m.includes("Étapes aval en échec : contrôle de la clé du robot (skechers)") && !c.m.includes("Collecte incomplète"), c.m);
}
serveur.close();

console.log("workflow");
{
  const tranche = (nom) => YML.slice(YML.indexOf(`\n  ${nom}:\n`) + 1).split(/\n(?= {2}[a-z][a-z-]*:\n)/)[0];
  const fin = tranche("message-fin");
  check("un seul envoi dans tout le workflow, depuis « message-fin »", (YML.match(/run signaler-fin-run/g) ?? []).length === 1 && fin.includes("run signaler-fin-run"));
  check("part toujours, après les trois collectes et le rattrapage, sauf collecte déjà faite", /^ {4}needs: \[verrou, pipeline, nouvelles-enseignes, skechers, rattrapage, second-rattrapage\]$/m.test(fin) && /^ {4}if: \$\{\{ always\(\) && vars\.INGESTION_MODE == 'api' && needs\.verrou\.outputs\.executer != 'non' \}\}$/m.test(fin));
  for (const job of JOBS_COLLECTE) {
    const depot = new RegExp(`- name: Bilan du job pour le message de fin de collecte\\n {8}if: always\\(\\)\\n {8}uses: \\./\\.github/actions/bilan-job\\n {8}with:\\n {10}job: ${job}\\n {10}etapes: \\$\\{\\{ toJSON\\(steps\\) \\}\\}`);
    check(`${job} : bilan déposé même en échec ou coupé, relu sous le même nom, résultat du job transmis`, depot.test(tranche(job)) && new RegExp(`continue-on-error: true\\n {8}uses: actions/download-artifact@v8\\n {8}with:\\n {10}name: bilan-${job}-\\$\\{\\{ github\\.run_id \\}\\}\\n {10}path: \\$\\{\\{ runner\\.temp \\}\\}/bilans/${job}\\n`).test(fin) && fin.includes(`"${job}": "\${{ needs.${job}.result }}"`));
  }
  const p = tranche("pipeline");
  check("bilan de « pipeline » après publication, expirations et mise à jour du site, qui restent dans ce job", ["publication", "expiration_auto_draft", "revalidation"].every((id) => p.indexOf(`id: ${id}\n`) > 0 && p.indexOf(`id: ${id}\n`) < p.indexOf("actions/bilan-job")));
  check("la vérification des offres n'attend pas le message", !/needs:.*message-fin/.test(YML));
  check("message non envoyé : alerte", /if: failure\(\)\n\s+uses: \.\/\.github\/actions\/alerte-issue/.test(fin) && /^ {6}issues: write$/m.test(fin));
  const action = readFileSync(join(RACINE, ".github", "actions", "bilan-job", "action.yml"), "utf8");
  check("action : même nom d'artefact que celui relu, gardé un jour", action.includes("name: bilan-${{ inputs.job }}-${{ github.run_id }}") && action.includes("retention-days: 1"));
  check("sources des jobs à part : exactement celles de leurs étapes", Object.entries(SOURCES_AUTRE_JOB).every(([job, s]) => s.every((x) => tranche(job).includes(`id: ${ETAPES_SOURCES[x][0]}\n`))));
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
