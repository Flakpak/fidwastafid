// RATTRAPAGE-1 (77ᵉ amendement) : relecture d'une source muette depuis une autre machine. Les vrais scripts (échec mis de côté,
// décision, relecture, clôture, bilans, message) contre une fausse API et un faux Discord sur cette machine ; le collecteur et
// l'insertion sont simulés. Aucun réseau extérieur, aucune enseigne.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { creerClient } from "@fidwastafid/robot";
import { SOURCES_SRC8 } from "@fidwastafid/ingestion/lib/sourcesSrc8.mjs";
import { decider, DUREE_LECTURES_MS, echeance, lireMuettes as lireMuettesDesJobs } from "../../../.github/scripts/rattrapage-decision.mjs";
import { lireMachine, lireSetupInfo } from "../../../.github/scripts/machine.mjs";
import { cloturer } from "../cloturer-rattrapage.mjs";
import { ETAPES_SOURCES, JOBS_COLLECTE, jobDeSource, lireSourcesAttendues } from "../_lib/messageFinRun.mjs";
import { lireMuettes, lireResultats, muetteDeuxFois, rattrapagePrevu } from "../_lib/rattrapage.mjs";
import { commandeCollecte, rattraper } from "../rattraper.mjs";
import { DELAIS_PAR_SITE } from "../robots.mjs";
import { limiterNouvelles } from "../scraper-src5.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, "..", "..", "..");
const YML = readFileSync(join(RACINE, ".github", "workflows", "pipeline-quotidien.yml"), "utf8").replace(/\r/g, "");
const ATTENDUES = lireSourcesAttendues(YML.match(/SOURCES_ATTENDUES: >-\n([\s\S]*?)\n\njobs:/)[1]);
const TSX = join(ICI, "..", "node_modules", "tsx", "dist", "cli.mjs");
let echecs = 0;
const check = (nom, ok, vu) => {
  console.log(`  ${ok ? "✓" : "✗"} ${nom}`);
  if (!ok) {
    echecs++;
    if (vu !== undefined) console.log(typeof vu === "string" ? vu : JSON.stringify(vu));
  }
};

// ───── fausse API d'ingestion, une par journée : un seul résultat par source et par run, comme le vrai site
async function fausseApi() {
  const etat = { lignes: [], messages: [] };
  const serveur = createServer((req, res) => {
    let corps = "";
    req.on("data", (c) => (corps += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/discord") {
        etat.messages.push(JSON.parse(corps).content);
        return res.writeHead(204).end();
      }
      if (req.method === "POST" && /\/runs\/7\/echecs$/.test(req.url)) {
        const { source, cause } = JSON.parse(corps);
        if (etat.lignes.some((l) => l.source === source)) return res.writeHead(409).end(JSON.stringify({ error: { code: "CONFLICT", message: "déjà un résultat" } }));
        etat.lignes.push(ligne(source, cause));
        return res.writeHead(201).end(JSON.stringify({ source, cause, rejeu: false }));
      }
      return res.end(JSON.stringify({ lignes: etat.lignes }));
    });
  });
  await new Promise((r) => serveur.listen(0, "127.0.0.1", r));
  return { etat, serveur, origine: `http://127.0.0.1:${serveur.address().port}` };
}
const ligne = (source, cause = "ok", inseres = 3) => ({ source, cause, extraits: 10, retenus: 5, inseres: cause === "ok" ? inseres : 0, doublons: 0, interrompu: false });
const envApi = (origine) => ({ INGESTION_MODE: "api", INGESTION_URL: origine, INGESTION_JETON: "essai", INGESTION_CLE_SIGNATURE: "ab".repeat(32), DISCORD_ALERTE_WEBHOOK: `${origine}/discord`, GITHUB_RUN_ID: "7", RUN_ID: "7" });

const lancerAvec = (base) => (args, env) =>
  new Promise((ok) => {
    const propre = { ...process.env, ...base, ...env };
    const p = spawn(process.execPath, args, { cwd: join(ICI, ".."), env: propre });
    let sortie = "";
    p.stdout.on("data", (c) => (sortie += c));
    p.stderr.on("data", (c) => (sortie += c));
    p.on("close", (code) => ok({ code, sortie }));
  });

const AWS = { fournisseur: "AWS", region: "us-west-2" };
const AZURE = { fournisseur: "Azure", region: "eastus2" };
const HOTES = { "ab-maroc": "www.ab-maroc.com", "yves-rocher": "www.yves-rocher.ma", "ambiance-design": "ambiance-design.ma", skechers: "skechers.ma" };
const muet = (s) => ({ type: "injoignable", detail: `https://${HOTES[s]}/robots.txt (délai dépassé, injoignable deux fois, cause inconnue)` });
const refus403 = (s) => ({ type: "injoignable", detail: `https://${HOTES[s]}/robots.txt (HTTP 403)` });
const ecrireIncidents = (dossier, liste) => {
  mkdirSync(join(dossier, "fidwastafid-robots"), { recursive: true });
  writeFileSync(join(dossier, "fidwastafid-robots", "incidents.jsonl"), liste.map((i) => JSON.stringify(i) + "\n").join(""));
};

/**
 * Une journée entière. `incidents` : { source: incident } de la collecte ; `machines` : [collecte, rattrapage, second rattrapage].
 * `seconde` : ce que fait la source à la relecture ("lue", "vide", "muette", "refus", "insertion", "panne").
 */
async function journee({ incidents = {}, machines = [AWS, AZURE, AZURE], seconde = {}, env = {} }) {
  const racine = mkdtempSync(join(tmpdir(), "rattrapage-"));
  const { etat, serveur, origine } = await fausseApi();
  const lancer = lancerAvec(envApi(origine));
  const enEchec = Object.keys(incidents);
  const { lignes, messages } = etat;
  lignes.push(...ATTENDUES.filter((s) => !enEchec.includes(s)).map((s) => ligne(s)));
  const lectures = [];
  const depots = [];
  const temp = (job) => {
    const d = join(racine, "temp", job);
    mkdirSync(join(d, "fidwastafid-robots"), { recursive: true });
    return d;
  };
  const deposerBilan = async (job, etapes) => {
    const steps = Object.fromEntries(Object.entries(etapes).map(([id, outcome]) => [id, { outcome }]));
    const r = await lancer([join(RACINE, ".github", "scripts", "preparer-bilan.mjs"), join(racine, "bilans", job)], { RUNNER_TEMP: temp(job), STEPS_JSON: JSON.stringify(steps) });
    if (r.code !== 0) throw new Error(r.sortie);
  };

  // 1. collecte : le vrai enregistrer-echec-scraping.mjs, comme le lancent les étapes du workflow
  for (const job of JOBS_COLLECTE) {
    const d = temp(job);
    writeFileSync(join(d, "fidwastafid-machine.json"), JSON.stringify(machines[0]));
    const siens = enEchec.filter((s) => jobDeSource(s) === job);
    ecrireIncidents(d, siens.map((s) => incidents[s]));
    for (const s of siens) {
      const r = await lancer([TSX, "enregistrer-echec-scraping.mjs", s, "injoignable"], { RUNNER_TEMP: d, RATTRAPAGE_DIFFERE: "oui", ...env });
      if (r.code !== 0) throw new Error(r.sortie);
    }
    await deposerBilan(job, Object.fromEntries(ATTENDUES.filter((s) => jobDeSource(s) === job).flatMap((s) => [[ETAPES_SOURCES[s][0], siens.includes(s) ? "failure" : "success"], [ETAPES_SOURCES[s][1], siens.includes(s) ? "skipped" : "success"]])));
  }
  const muettes = JOBS_COLLECTE.flatMap((j) => lireMuettes(temp(j)));
  const enregistreesALaCollecte = lignes.filter((l) => enEchec.includes(l.source)).map((l) => l.source);

  // 2. rattrapage : la décision puis la relecture ; collecteur et insertion simulés, enregistrement d'échec réel
  const resultats = { pipeline: "success", "nouvelles-enseignes": "success", skechers: "success", rattrapage: "skipped", "second-rattrapage": "skipped" };
  const relire = async (job, machine, liste, dernier) => {
    const d = temp(job);
    writeFileSync(join(d, "fidwastafid-machine.json"), JSON.stringify(machine));
    const { aLire, reste } = decider(liste, machine);
    resultats[job] = "success";
    if (aLire.length > 0 || dernier) {
      const executer = async (args) => {
        if (args[0] === "enregistrer-echec-scraping.mjs") return lancer([TSX, ...args], { RUNNER_TEMP: d });
        const source = args[0] === "insert-deals.mjs" ? args[1].match(/_([a-z-]+)\.json$/)[1] : aLire.map((m) => m.source).find((s) => commandeCollecte(s).join() === args.join());
        const cas = seconde[source] ?? "lue";
        if (args[0] === "insert-deals.mjs") {
          depots.push(source);
          if (cas === "insertion") return { code: 1, sortie: "" };
          if (lignes.some((l) => l.source === source)) throw new Error("second résultat pour la même source");
          lignes.push(ligne(source));
          return { code: 0, sortie: "RESUME_JSON={}" };
        }
        lectures.push({ source, job });
        if (cas === "panne") throw new Error("panne de la machine");
        if (cas === "muette") ecrireIncidents(d, [muet(source)]);
        if (cas === "refus") ecrireIncidents(d, [refus403(source), { type: "cause", constat: { adresse: `https://${HOTES[source]}/robots.txt`, nature: "robots.txt", resume: "HTTP 403, règle du site", arret: true } }]);
        return ["muette", "refus"].includes(cas) ? { code: 1, sortie: "❌" } : { code: 0, sortie: `→ Archive : extractions/2026-12-31_05-50_${source}.json\n` };
      };
      try {
        await rattraper({ aLire, nonLues: reste, dernier, limite: Date.now() + 60_000, machine, dossier: d, executer, lireArchive: (f) => (seconde[f.match(/_([a-z-]+)\.json$/)[1]] === "vide" ? [] : [{}]) });
      } catch {
        resultats[job] = "failure";
      }
    }
    await deposerBilan(job, { rattrapage: resultats[job], publication: "success", revalidation: "success" });
    return reste;
  };
  if (muettes.length > 0 && env.RATTRAPAGE !== "off") {
    const reste = await relire("rattrapage", machines[1], muettes, false);
    if (resultats.rattrapage === "success" && reste.length > 0) await relire("second-rattrapage", machines[2], reste, true);
  }

  // 3. message, puis clôture : les deux jobs partent en même temps, le message ne doit pas dépendre de la clôture
  const BILANS = join(racine, "bilans");
  const m = await lancer([TSX, "signaler-fin-run.mjs"], { BILANS_DOSSIER: BILANS, RESULTATS_JSON: JSON.stringify(resultats), SOURCES_ATTENDUES: ATTENDUES.join(","), RUN_URL: "https://github.com/exemple/depot/actions/runs/7", RUNNER_TEMP: "", STEPS_JSON: "" });
  const c = await lancer([TSX, "cloturer-rattrapage.mjs"], { BILANS_DOSSIER: BILANS });
  const res = { muettes, enregistreesALaCollecte, lectures, depots, resultats, message: messages[0] ?? "", n: messages.length, code: m.code, cloture: c, fin: lignes, detail: Object.assign({}, ...["rattrapage", "second-rattrapage"].map((j) => lireResultats(join(racine, "temp", j)))) };
  serveur.close();
  rmSync(racine, { recursive: true, force: true });
  if (process.env.MONTRER) console.log(`--- ${res.message.length} caractères\n${res.message}\n---`);
  return res;
}
const cause = (r, s) => r.fin.filter((l) => l.source === s).map((l) => l.cause).join();
/** Invariants de toute journée : un message, sous la limite, et exactement un résultat par source. */
const sain = (r) => r.code === 0 && r.n === 1 && r.message.length <= 2000 && r.cloture.code === 0 && ATTENDUES.every((s) => r.fin.filter((l) => l.source === s).length === 1);

console.log("1. journées entières");
const cas = {
  aucune: {},
  rattrapee: { incidents: { "ab-maroc": muet("ab-maroc"), skechers: muet("skechers") } },
  partout: { incidents: { "yves-rocher": muet("yves-rocher") }, seconde: { "yves-rocher": "muette" } },
  refus: { incidents: { "ab-maroc": refus403("ab-maroc") } },
  relais: { incidents: { "ab-maroc": muet("ab-maroc") }, machines: [AWS, AWS, AZURE] },
  deuxFois: { incidents: { "ab-maroc": muet("ab-maroc") }, machines: [AWS, { fournisseur: "AWS", region: "us-east-1" }, AWS] },
  panne: { incidents: { "ab-maroc": muet("ab-maroc"), "yves-rocher": muet("yves-rocher") }, seconde: { "yves-rocher": "panne" } },
  off: { incidents: { "ab-maroc": muet("ab-maroc") }, env: { RATTRAPAGE: "off" } },
  refusEnsuite: { incidents: { "ab-maroc": muet("ab-maroc") }, seconde: { "ab-maroc": "refus" } },
  vide: { incidents: { "ab-maroc": muet("ab-maroc") }, seconde: { "ab-maroc": "vide" } },
};
// Quatre à la fois : chaque journée a sa propre fausse API et ses propres dossiers.
const r = {};
const file = Object.entries(cas);
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let x = file.shift(); x; x = file.shift()) r[x[0]] = await journee(x[1]);
}));

check("aucune source muette : aucun job de rattrapage, message COMPLET sans mention", sain(r.aucune) && r.aucune.muettes.length === 0 && r.aucune.resultats.rattrapage === "skipped" && r.aucune.message.includes("COMPLET") && !/rattrap|muette/.test(r.aucune.message), r.aucune.message);
check("le fournisseur et la région de chaque job sont dans le message", r.aucune.message.includes("Machines : pipeline AWS us-west-2, nouvelles-enseignes AWS us-west-2, skechers AWS us-west-2"), r.aucune.message);
check("deux muettes de deux jobs : échec mis de côté, pas enregistré par la collecte", r.rattrapee.muettes.map((m) => `${m.source} ${m.fournisseur}`).join() === "ab-maroc AWS,skechers AWS" && r.rattrapee.enregistreesALaCollecte.length === 0);
check("muettes rattrapées : une lecture et un dépôt chacune, résultat « ok », run COMPLET 29/29", sain(r.rattrapee) && r.rattrapee.lectures.length === 2 && r.rattrapee.depots.join() === "ab-maroc,skechers" && cause(r.rattrapee, "ab-maroc") === "ok" && r.rattrapee.message.includes("COMPLET") && r.rattrapee.message.includes("29/29"), r.rattrapee.message);
check("message : « rattrapée depuis une autre machine », plus de domaine injoignable", r.rattrapee.message.includes("rattrapée depuis une autre machine (AWS us-west-2 puis Azure eastus2)") && r.rattrapee.message.includes("Domaines injoignables : 0"), r.rattrapee.message);
check("muette partout : deux machines, une seule relecture, « toujours muette », un seul échec enregistré", sain(r.partout) && r.partout.lectures.length === 1 && cause(r.partout, "yves-rocher") === "injoignable" && r.partout.message.includes("PARTIEL") && r.partout.message.includes("• yves-rocher : ÉCHEC — toujours muette depuis une autre machine"), r.partout.message);
check("refus 403 : jamais de rattrapage, échec enregistré aussitôt", sain(r.refus) && r.refus.muettes.length === 0 && r.refus.enregistreesALaCollecte.join() === "ab-maroc" && r.refus.lectures.length === 0 && r.refus.message.includes("HTTP 403") && !r.refus.message.includes("autre machine"), r.refus.message);
check("même fournisseur au premier job : aucune requête, le second job relit", sain(r.relais) && r.relais.lectures.map((l) => l.job).join() === "second-rattrapage" && cause(r.relais, "ab-maroc") === "ok" && r.relais.message.includes("rattrapée"), r.relais.lectures);
check("même fournisseur deux fois : aucune requête, dit au message, échec enregistré", sain(r.deuxFois) && r.deuxFois.lectures.length === 0 && cause(r.deuxFois, "ab-maroc") === "injoignable" && r.deuxFois.message.includes("deux machines de rattrapage chez le même fournisseur (AWS)"), r.deuxFois.message);
check("panne pendant le rattrapage : la source déjà relue est gardée, l'autre close « injoignable », le job est cité", sain(r.panne) && cause(r.panne, "ab-maroc") === "ok" && cause(r.panne, "yves-rocher") === "injoignable" && r.panne.message.includes("rattrapage non abouti") && r.panne.message.includes("job rattrapage en échec") && r.panne.cloture.sortie.includes("Échec enregistré ici : yves-rocher"), r.panne.message + r.panne.cloture.sortie);
check("RATTRAPAGE=off : comme avant, échec enregistré aussitôt, aucune relecture", sain(r.off) && r.off.muettes.length === 0 && r.off.enregistreesALaCollecte.join() === "ab-maroc" && r.off.lectures.length === 0);
check("refus à la relecture : dit comme un refus, aucune troisième lecture", sain(r.refusEnsuite) && r.refusEnsuite.lectures.length === 1 && r.refusEnsuite.detail["ab-maroc"].etat === "refus" && r.refusEnsuite.message.includes("refus du site"), r.refusEnsuite.message);
check("relue sans offre : « rien retenu », aucun dépôt", sain(r.vide) && r.vide.depots.length === 0 && cause(r.vide, "ab-maroc") === "rien_retenu");

console.log("2. qui est rattrapé");
{
  const s = "ab-maroc";
  const non = (d) => ({ type: "injoignable", detail: `https://www.ab-maroc.com/robots.txt (${d})` });
  check("muette aux deux tentatives", muetteDeuxFois(s, [muet(s)]));
  check("certificat, DNS, 500, réponse au second essai, attentes épuisées : jamais", ["CERT_HAS_EXPIRED", "ENOTFOUND", "HTTP 500", "HTTP 403, après une première tentative sans réponse", "délai dépassé, pas de seconde tentative : attentes du job épuisées, cause inconnue"].every((d) => !muetteDeuxFois(s, [non(d)])));
  check("muette sur un hôte mais refusée sur un autre : jamais", !muetteDeuxFois(s, [muet(s), { type: "blocage", detail: "https://cdn.ab-maroc.com (HTTP 403, site laissé)" }]));
  check("un site au nom voisin ne compte pas", !muetteDeuxFois(s, [{ type: "injoignable", detail: "https://faux-ab-maroc.com/robots.txt (délai dépassé, injoignable deux fois, cause inconnue)" }]));
  check("hors des jobs de collecte : rien n'est mis de côté", !rattrapagePrevu({}) && !rattrapagePrevu({ RATTRAPAGE_DIFFERE: "oui", RATTRAPAGE: "off" }) && rattrapagePrevu({ RATTRAPAGE_DIFFERE: "oui", RATTRAPAGE: "" }));
}

console.log("3. machine et décision");
{
  const vraiJournal = (cloud, region) => `[{"group":"Runner Image Provisioner","detail":"Hosted Compute Agent\\nVersion: 20261103.629\\nWorker ID: {21233dce}\\nRegion: ${region}\\nCloud: ${cloud}"}]`;
  check("texte de « Set up job » : AWS et Azure, avec la région", JSON.stringify([lireSetupInfo(vraiJournal("AWS", "us-west-2")), lireSetupInfo(vraiJournal("Azure", "eastus2"))]) === JSON.stringify([AWS, AZURE]), [lireSetupInfo(vraiJournal("AWS", "us-west-2")), lireSetupInfo(vraiJournal("Azure", "eastus2"))]);
  const m = await lireMachine({ setupInfo: () => null, dmi: () => "Amazon EC2", regionLocale: async () => "us-east-1\n" });
  check("sans ce texte : fabricant et service local de la machine", m.fournisseur === "AWS" && m.region === "us-east-1");
  const i = await lireMachine({ setupInfo: () => null, dmi: () => "QEMU", regionLocale: async () => "x" });
  check("rien de lisible : « inconnu »", i.fournisseur === "inconnu" && i.region === "inconnu");
  const liste = [{ source: "a", ...AWS }, { source: "b", ...AZURE }, { source: "c", fournisseur: "inconnu", region: "inconnu" }];
  const d = decider(liste, AZURE);
  check("chaque source est comparée à SA machine d'échec ; inconnu n'est jamais « différent »", d.aLire.map((x) => x.source).join() === "a" && d.reste.map((x) => x.source).join() === "b,c" && decider(liste, { fournisseur: "inconnu" }).aLire.length === 0);
  check("listes des trois jobs réunies, vides comprises, sans doublon", lireMuettesDesJobs(`[{"source":"a"}]\n\n[]\n  [{"source":"b"},{"source":"a"}]\n`).map((x) => x.source).join() === "a,b");
  check("échéance commune aux deux jobs", echeance("", 1000) === 1000 + DUREE_LECTURES_MS && echeance("5000", 1000) === 5000);
  const dossier = mkdtempSync(join(tmpdir(), "rattrapage-"));
  const appels = [];
  await rattraper({ aLire: [{ source: "kiabi" }], limite: 10, maintenant: () => 11, machine: AWS, dossier, executer: async (a) => (appels.push(a[0]), { code: 0, sortie: "" }) });
  check("temps épuisé : aucune lecture ne commence, l'échec est enregistré", appels.join() === "enregistrer-echec-scraping.mjs" && lireResultats(dossier).kiabi.etat === "temps");
  const non = await rattraper({ aLire: [], nonLues: [{ source: "kiabi" }], dernier: true, limite: 10, machine: AWS, dossier, executer: async () => ({ code: 1, sortie: "" }) });
  check("échec non enregistré : le job le dit (code 1)", non.ok === false);
  rmSync(dossier, { recursive: true });
  const fermees = [];
  await cloturer({ muettes: [{ source: "a" }, { source: "b" }, { source: "a" }], lignes: [{ source: "b" }], enregistrer: async (s) => fermees.push(s) });
  check("clôture : seulement les sources sans résultat, une fois", fermees.join() === "a");
}

console.log("4. workflow");
{
  const tranche = (nom) => YML.slice(YML.indexOf(`\n  ${nom}:\n`) + 1).split(/\n(?= {2}[a-z][a-z-]*:\n)/)[0];
  const [un, deux] = [tranche("rattrapage"), tranche("second-rattrapage")];
  const si = (b) => b.match(/^ {4}if: (.*)$/m)[1];
  check("premier job : seulement si un des trois jobs annonce une source muette", JOBS_COLLECTE.every((j) => si(un).includes(`contains(needs.${j}.outputs.muettes, 'source')`) && tranche(j).includes("muettes: ${{ steps.muettes.outputs.liste }}") && tranche(j).includes('RATTRAPAGE_DIFFERE: "oui"')));
  check("second job : seulement s'il reste une source non relue et si le premier a réussi", si(deux).includes("needs.rattrapage.result == 'success' && contains(needs.rattrapage.outputs.reste, 'source')"));
  check("retour arrière par la variable RATTRAPAGE", [un, deux].every((b) => si(b).includes("vars.RATTRAPAGE != 'off'")) && /^ {2}RATTRAPAGE: \$\{\{ vars\.RATTRAPAGE \}\}$/m.test(YML));
  check("25 minutes au plus chacun", [un, deux].every((b) => /^ {4}timeout-minutes: 25$/m.test(b)));
  check("aucun troisième job : deux machines au plus", (YML.match(/run rattraper\n/g) ?? []).length === 2);
  check("machine lue avant tout, clé contrôlée avant la relecture, publication ensuite, dans cet ordre", [un, deux].every((b) => { const p = ["scripts/machine.mjs", "rattrapage-decision.mjs", "run controler-cle-robot", "run rattraper", "run publier-auto", "api/revalidate", "actions/bilan-job"].map((x) => b.indexOf(x)); return p.every((n, i) => n > 0 && (i === 0 || n > p[i - 1])); }));
  check("machine notée dans les trois jobs de collecte, avant l'installation", JOBS_COLLECTE.every((j) => { const b = tranche(j); return b.indexOf("scripts/machine.mjs") > 0 && b.indexOf("scripts/machine.mjs") < b.indexOf("pnpm install"); }));
  check("clôture avant l'examen des séries", tranche("verification-sources").indexOf("run cloturer-rattrapage") > 0 && tranche("verification-sources").indexOf("run cloturer-rattrapage") < tranche("verification-sources").indexOf("run verifier-sources-mortes"));
  const lancees = Object.fromEntries([...YML.matchAll(/run (scraper-\S+)((?: [\w.-]+)*) \| tee/g)].map((m) => [m[1], m[2].trim()]));
  check("mêmes commandes que les étapes du workflow, pour les 29 sources", ATTENDUES.every((s) => { const script = s === "bringo-casablanca" ? "scraper-bringo" : `scraper-${s}`; return script in lancees && existsSync(join(ICI, "..", commandeCollecte(s)[0])) && commandeCollecte(s).join(" ").endsWith(lancees[script]); }));
}

console.log("5. Gobébé");
{
  const envois = [];
  let t = 0;
  // Comme le 30/12 : le site ne répond plus que 429, sans Retry-After, après 5 photos.
  let photos = 0;
  const client = creerClient({
    essaiSansSignature: true,
    delaisParSite: DELAIS_PAR_SITE,
    horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
    envoyer: async (url) => {
      envois.push({ url: String(url), t });
      if (String(url).endsWith("/robots.txt")) return new Response("User-agent: *\nDisallow:", { status: 200 });
      return ++photos > 5 ? new Response("", { status: 429 }) : new Response("photo", { status: 200 });
    },
  });
  const lues = [];
  for (let i = 0; i < 8; i++) {
    try {
      await client.requeter(`https://gobebe.ma/photo-${i}.jpg`);
      lues.push(i);
    } catch {
      // site laissé : l'offre attend la collecte suivante
    }
  }
  check("deux secondes entre deux requêtes, robots.txt compris", DELAIS_PAR_SITE["gobebe.ma"] === 2000 && envois.slice(1).every((e, i) => e.t - envois[i].t >= 2000), envois);
  check("429 après une partie des photos : les cinq lues sont gardées, le site est laissé, aucune requête de plus", lues.join() === "0,1,2,3,4" && envois.length === 1 + 5 + 3);
  const autre = [];
  t = 0;
  const c2 = creerClient({ essaiSansSignature: true, delaisParSite: DELAIS_PAR_SITE, horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) }, envoyer: async () => (autre.push(t), new Response("", { status: 200 })) });
  await c2.requeter("https://exemple.ma/a");
  await c2.requeter("https://exemple.ma/b");
  check("les autres sites gardent une seconde", autre[2] - autre[1] === 1000);

  const cfg = SOURCES_SRC8.gobebe;
  const deal = (i, plus) => ({ titre: `Jouet ${i}`, lien: `https://gobebe.ma/${i}`, prix_promo: 100 + i, prix_normal: 400, categorie: "Enfants", disponible: true, ...plus });
  const etat = { deals: [...Array.from({ length: 200 }, (_, i) => deal(i)), deal(999, { prix_promo: 10, deja_en_ligne: true })] };
  limiterNouvelles(etat, cfg.nouvellesParPassage, () => {});
  check("60 nouvelles offres au plus par passage, les meilleures remises d'abord", cfg.nouvellesParPassage === 60 && etat.deals.length === 60 && etat.deals[0].titre === "Jouet 0" && etat.candidates === 200);
  const demain = { deals: Array.from({ length: 200 }, (_, i) => deal(i, i < 29 ? { deja_en_ligne: true } : {})) };
  limiterNouvelles(demain, cfg.nouvellesParPassage, () => {});
  check("le lendemain, les offres restées sans photo sont reprises en premier", demain.deals[0].titre === "Jouet 29");
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
