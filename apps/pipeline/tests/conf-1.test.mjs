// Lot CONF-1 (50ᵉ amendement) : domaine abandonné si robots.txt est injoignable, message Discord
// unique de fin de run, isolement des sources dans le workflow, liste des sources attendues.
// Aucun réseau, aucune base, aucune requête vers une enseigne.
import { SLUGS_SRC6 } from "../_lib/sourcesSrc6.mjs";
import { SLUGS_SRC8 } from "../_lib/sourcesSrc8.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { creerClient, RefusRobots } from "../robots.mjs";
import { parcourir } from "../scraper-bringo.mjs";
import { sourceCanonique } from "../_lib/pipelineRuns.mjs";
import { serieActuelle } from "../_lib/seriesSources.mjs";
import {
  ETAPES_AVAL,
  ETAPES_SOURCES,
  LIMITE_DISCORD,
  analyserIncidents,
  etapesAvalEnEchec,
  evaluerSources,
  ligneIncidents,
  lireSourcesAttendues,
  messageFinRun,
  statutRun,
} from "../_lib/messageFinRun.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const leve = async (f) => {
  try {
    await f();
    return null;
  } catch (err) {
    return err;
  }
};

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, "..", "..", "..");
const WORKFLOW = readFileSync(join(RACINE, ".github", "workflows", "pipeline-quotidien.yml"), "utf8");

// ------------------------------------------------------------------
console.log("robot — robots.txt injoignable : domaine abandonné, une seconde tentative seulement sans réponse (76ᵉ amendement)");
const H = "https://exemple.ma";
const panne = (code) => Object.assign(new TypeError("fetch failed"), { cause: { code } });
const cas = [
  ["erreur TLS (certificat expiré)", panne("CERT_HAS_EXPIRED"), "CERT_HAS_EXPIRED"],
  ["erreur DNS", panne("ENOTFOUND"), "ENOTFOUND"],
  ["délai dépassé", Object.assign(new Error("timeout"), { name: "TimeoutError" }), "délai dépassé"],
  ["HTTP 500", [500, "erreur"], "HTTP 500"],
  ["HTTP 503", [503, "indisponible"], "HTTP 503"],
];
for (const [nom, reponse, cause] of cas) {
  const envois = [];
  let t = 0;
  const client = creerClient({
    essaiSansSignature: true,
    delaiMinMs: 0,
    horloge: { maintenant: () => t, dormir: async (ms) => void (t += ms) },
    envoyer: async (url) => {
      envois.push(url);
      if (url === `${H}/robots.txt`) {
        if (reponse instanceof Error) throw reponse;
        return new Response(reponse[1], { status: reponse[0] });
      }
      return new Response("page", { status: 200 });
    },
  });
  const erreurs = [];
  for (let i = 0; i < 60; i++) erreurs.push(await leve(() => client.requeter(`${H}/rayon-${i}`)));
  // 503 : deux réessais au plus (64ᵉ amendement) ; sans réponse : une seconde tentative (76ᵉ) ; toute autre panne : une seule.
  const tentatives = cause === "HTTP 503" ? 3 : cause === "délai dépassé" ? 2 : 1;
  const suite = { 1: "", 2: ", injoignable deux fois, cause inconnue", 3: " après 2 réessais" }[tentatives];
  check(`${nom} : ${tentatives} requête(s) vers robots.txt, aucune page demandée`, envois.length === tentatives && envois.every((u) => u === `${H}/robots.txt`));
  check(`${nom} : 60 URL refusées par RefusRobots.abandon`, erreurs.every((e) => e instanceof RefusRobots && e.abandon === true));
  const inj = client.incidents.filter((i) => i.type === "injoignable");
  check(`${nom} : domaine compté une fois avec sa cause`, inj.length === 1 && inj[0].detail === `${H}/robots.txt (${cause}${suite})`);
  check(`${nom} : aucun « refus » par URL`, client.incidents.filter((i) => i.type === "refus").length === 0);
}
{
  const client = creerClient({
    essaiSansSignature: true,
    delaiMinMs: 0,
    envoyer: async (url) => new Response(url.endsWith("/robots.txt") ? "User-agent: *\nDisallow: /prive" : "ok", { status: 200 }),
  });
  const err = await leve(() => client.requeter(`${H}/prive/x`));
  check("robots.txt joignable, URL interdite : refus ordinaire (pas d'abandon), compté", err instanceof RefusRobots && err.abandon === false && client.incidents.filter((i) => i.type === "refus").length === 1);
  check("robots.txt joignable : les autres URL passent", (await client.requeter(`${H}/ok`)).status === 200);
}

// ------------------------------------------------------------------
console.log("scraper Bringo — parcours arrêté dès l'abandon du domaine");
{
  let appels = 0;
  let pauses = 0;
  const lirePage = async (url) => {
    appels++;
    throw new RefusRobots(url, "robots.txt injoignable : CERT_HAS_EXPIRED");
  };
  const urls = Array.from({ length: 12 }, (_, i) => `https://www.bringo.ma/fr_MA/store/s/rayon-${i}`);
  const bilan = await parcourir(urls, { lirePage, pause: async () => void pauses++ });
  check("une seule page tentée, aucune attente", appels === 1 && pauses === 0);
  check("parcours interrompu, rien lu", bilan.interrompu === true && bilan.lus === 0 && bilan.tous.length === 0);
}
{
  let appels = 0;
  const lirePage = async () => {
    appels++;
    throw new Error("HTTP 500");
  };
  const urls = Array.from({ length: 5 }, (_, i) => `https://www.bringo.ma/fr_MA/store/s/rayon-${i}`);
  await parcourir(urls, { lirePage, pause: async () => {} });
  check("autre erreur de page : les pages suivantes sont lues (comportement inchangé)", appels === 5);
}

// ------------------------------------------------------------------
console.log("nom de source — bringo aligné sur bringo-casablanca");
check("alias « bringo » → bringo-casablanca", sourceCanonique("bringo") === "bringo-casablanca");
check("noms canoniques inchangés", sourceCanonique("bringo-casablanca") === "bringo-casablanca" && sourceCanonique("inwi") === "inwi");
check(
  "série d'échecs Bringo : les runs rejoués sous le nom canonique se suivent",
  serieActuelle(["injoignable", "injoignable", "ok"])?.serie === 2
);

// ------------------------------------------------------------------
console.log("message Discord de fin de run");
const ATTENDUES = lireSourcesAttendues(WORKFLOW.match(/SOURCES_ATTENDUES: >-\n([\s\S]*?)\n\njobs:/)?.[1]);
check("SOURCES_ATTENDUES lue dans le workflow : 29 sources (8 historiques, 10 SRC-5, 5 SRC-6, 6 SRC-8)", ATTENDUES.length === 29 && ATTENDUES[0] === "bringo-casablanca");
const ligne = (source, cause = "ok", extra = {}) => ({ source, cause, extraits: 10, retenus: 5, inseres: cause === "ok" ? 3 : 0, doublons: 0, interrompu: false, ...extra });
const incidentsVides = analyserIncidents([]);
const RUN = "https://github.com/exemple/depot/actions/runs/1";

{
  const lignes = ATTENDUES.map((s) => ligne(s));
  const sources = evaluerSources({ attendues: ATTENDUES, lignes, incidents: incidentsVides });
  const m = messageFinRun({ jour: "13/12/2026", run: RUN, sources, incidents: incidentsVides });
  check("complet : statut et bilan", statutRun(sources) === "complet" && m.startsWith("✅ fidwastafid — run COMPLET du 13/12/2026 : 29/29 sources collectées, 87 deal(s) inséré(s)"));
  check("complet : lien du run, compteurs à zéro", m.includes(RUN) && m.includes("Domaines injoignables : 0") && m.includes("URL refusées par robots.txt : 0 · domaines suspendus : 0"));
}
{
  // Run du 13/12 attendu : Bringo en échec (certificat expiré), 7 autres collectées.
  const incidents = analyserIncidents([
    { type: "injoignable", detail: "https://www.bringo.ma/robots.txt (CERT_HAS_EXPIRED)" },
    { type: "injoignable", detail: "https://www.bringo.ma/robots.txt (CERT_HAS_EXPIRED)" }, // autre processus, même domaine
  ]);
  const lignes = ATTENDUES.map((s) => (s === "bringo-casablanca" ? ligne(s, "injoignable") : s === "inwi" ? ligne(s, "deja_en_base") : ligne(s)));
  const sources = evaluerSources({ attendues: ATTENDUES, lignes, incidents });
  const m = messageFinRun({ jour: "13/12/2026", run: RUN, sources, incidents });
  check("partiel : Bringo en échec, 28/29 collectées", statutRun(sources) === "partiel" && m.startsWith("⚠️ fidwastafid — run PARTIEL du 13/12/2026 : 28/29 sources collectées"));
  check("partiel : Bringo ÉCHEC avec la cause du certificat", m.includes("• bringo-casablanca : ÉCHEC — injoignable — robots.txt de www.bringo.ma : CERT_HAS_EXPIRED"));
  check("partiel : domaine injoignable compté une fois (nombre exact)", m.includes("Domaines injoignables : 1 — www.bringo.ma (CERT_HAS_EXPIRED)"));
  check("partiel : sources sans insertion listées", m.includes("Sans insertion :\nbringo-casablanca, inwi"));
  check("partiel : inwi ok « déjà en base »", m.includes("• inwi : ok — déjà en base, 0 inséré(s)"));
}
{
  const incidents = analyserIncidents([
    { type: "refus", detail: "https://inwi.ma/a (interdit par robots.txt)" },
    { type: "refus", detail: "https://inwi.ma/b (interdit par robots.txt)" },
    { type: "refus", detail: "https://inwi.ma/b (interdit par robots.txt)" },
    { type: "blocage", detail: "https://kiabi.ma (3 réponses 401/403 consécutives, domaine suspendu)" },
  ]);
  const sources = evaluerSources({ attendues: ATTENDUES, lignes: ATTENDUES.map((s) => ligne(s)), incidents });
  const m = messageFinRun({ run: RUN, sources, incidents });
  check("refus : URL distinctes comptées (2), domaine suspendu (1)", m.includes("URL refusées par robots.txt : 2 · domaines suspendus : 1"));
  check("refus rattachés à leur source", m.includes("• inwi : ok — ok, 3 inséré(s), 2 URL refusée(s)"));
}
{
  const sources = evaluerSources({ attendues: ATTENDUES, lignes: [], incidents: incidentsVides, etapes: { scraping: { outcome: "failure" }, scraping_inwi: { outcome: "skipped" } } });
  const m = messageFinRun({ run: RUN, sources, incidents: incidentsVides });
  check("échoué : aucune source n'a collecté", statutRun(sources) === "échoué" && m.startsWith("❌ fidwastafid — run ÉCHOUÉ"));
  check("échoué : cause de l'absence de ligne selon l'étape", m.includes("• bringo-casablanca : ÉCHEC — étape de collecte en échec") && m.includes("• inwi : ÉCHEC — étape de collecte non exécutée"));
}
{
  const lignes = ATTENDUES.map((s) => ligne(s, "ok", s === "biougnach" ? { interrompu: true } : {}));
  const sources = evaluerSources({ attendues: ATTENDUES, lignes, incidents: incidentsVides });
  check("parcours interrompu : source dégradée, run partiel", sources.find((s) => s.source === "biougnach")?.statut === "degrade" && statutRun(sources) === "partiel");
  const aval = etapesAvalEnEchec({ publication: { outcome: "failure" }, revalidation: { outcome: "success" } });
  check("étape aval en échec : run partiel, étape nommée", aval.join() === ETAPES_AVAL.publication && statutRun(sources.map((s) => ({ ...s, statut: "ok" })), aval) === "partiel");
  const m = messageFinRun({ run: RUN, sources, incidents: incidentsVides, aval });
  check("étape aval en échec citée dans le message", m.includes(`Étapes aval en échec : ${ETAPES_AVAL.publication}`));
}
{
  // Plus de 2 000 caractères : coupure propre, « … et N autres », lien et en-tête conservés.
  const attendues = Array.from({ length: 40 }, (_, i) => `source-numero-${i}-avec-un-nom-assez-long`);
  const incidents = analyserIncidents(
    Array.from({ length: 12 }, (_, i) => ({ type: "injoignable", detail: `https://domaine-${i}.exemple.ma/robots.txt (CERT_HAS_EXPIRED)` }))
  );
  const sources = evaluerSources({ attendues, lignes: [], incidents });
  const m = messageFinRun({ jour: "13/12/2026", run: RUN, sources, incidents, resume: ["x".repeat(500), "y".repeat(500)] });
  check(`message long : ≤ ${LIMITE_DISCORD} caractères`, m.length <= LIMITE_DISCORD);
  check("message long : en-tête, lien et bilan conservés", m.startsWith("❌ fidwastafid — run ÉCHOUÉ du 13/12/2026 : 0/40 sources collectées") && m.includes(RUN) && m.includes("Domaines injoignables : 12"));
  check("message long : domaines tronqués proprement", m.includes("… et 7 autres"));
  const fin = m.split("\n").at(-1);
  check("message long : dernière ligne « … et N autres » avec N exact", /^… et \d+ autres$/.test(fin));
  const n = Number(fin.match(/\d+/)[0]);
  const lignesSources = m.split("\n").filter((l) => l.startsWith("• source-numero")).length;
  check("message long : N = lignes omises (aucune ligne perdue sans être comptée)", lignesSources + n >= 40 && lignesSources < 40);
}

// ------------------------------------------------------------------
console.log("workflow — isolement des sources et étapes aval");
const debutJob = WORKFLOW.indexOf("\n  pipeline:\n");
const finJob = WORKFLOW.indexOf("\n  rattrapage:\n"); // le rattrapage et le message ont leurs jobs : tests/rattrapage-1.test.mjs, tests/message-fin.test.mjs
const corps = WORKFLOW.slice(debutJob, finJob);
// Étapes : { nom, id, si, continuer, commande }, lues par blocs « - name: » / « - uses: » / « - run: ».
const etapes = [];
{
  let courante = null;
  for (const l of corps.split("\n")) {
    if (/^ {6}- /.test(l)) {
      courante = { nom: l.replace(/^ {6}- (name:|uses:|run:)?\s*/, ""), id: null, si: null, continuer: false, texte: l };
      etapes.push(courante);
    } else if (courante) {
      courante.texte += `\n${l}`;
      let m;
      if ((m = l.match(/^ {8}id: (\S+)/))) courante.id = m[1];
      else if ((m = l.match(/^ {8}if: (.*)$/))) courante.si = m[1].trim();
      else if (/^ {8}continue-on-error: true/.test(l)) courante.continuer = true;
    }
  }
}
const parId = (id) => etapes.find((e) => e.id === id);
const principales = Object.entries(ETAPES_SOURCES);
check("les 29 sources attendues ont leurs étapes dans le workflow", principales.length === 29 && principales.every(([, ids]) => ids.every((id) => parId(id))));
check("ETAPES_SOURCES couvre exactement SOURCES_ATTENDUES", principales.map(([s]) => s).sort().join() === [...ATTENDUES].sort().join());
for (const [source, [scraping, insertion]] of principales) {
  check(`${source} : scraping et insertion en continue-on-error`, parId(scraping)?.continuer === true && parId(insertion)?.continuer === true);
  // SRC-6 : une source coupée par l'interrupteur réussit sans fichier, l'insertion doit alors être sautée.
  const siFichier = [...SLUGS_SRC6, ...SLUGS_SRC8].includes(source) ? ` && steps.${scraping}.outputs.fichier != ''` : "";
  check(`${source} : insertion seulement si le scraping a réussi`, parId(insertion)?.si === `steps.${scraping}.outcome == 'success'${siFichier}`);
}
for (const id of Object.keys(ETAPES_AVAL)) {
  check(`étape ${id} : exécutée sauf annulation`, parId(id)?.si === "${{ !cancelled() }}");
}
check("ordre : étapes aval après toutes les sources", ["publication", "expiration_auto_draft", "revalidation"].every((id) => etapes.indexOf(parId(id)) > etapes.indexOf(parId("insertion_biougnach"))));
check("anciennes alertes séparées retirées du job (un seul message)", !corps.includes("signaler-robots") && !corps.includes("signaler-run\n") && !corps.includes("signaler-fin-run"));
check("enregistrement d'échec Bringo sous le nom canonique", !/enregistrer-echec-scraping bringo (injoignable|rien_retenu)/.test(corps) && /enregistrer-echec-scraping bringo-casablanca injoignable/.test(corps));

// Simulation des règles de GitHub Actions : l'échec forcé d'une étape ne doit empêcher ni les
// sources suivantes ni les étapes aval. Formes de `if` présentes : absente (success()),
// steps.<id>.outcome == 'success' (success() implicite), ${{ !cancelled() }}, failure(), ${{ inputs.* }}.
function simuler(echouant) {
  const resultats = {}; // id/nom → outcome
  let jobEnEchec = false;
  const journal = [];
  for (const e of etapes) {
    if (e.si?.includes("failure()")) {
      // « Alerte — échec du pipeline » : seulement si le job a échoué.
      journal.push({ e, outcome: jobEnEchec ? "success" : "skipped" });
      continue;
    }
    let execute;
    if (e.si === "${{ inputs.simuler_echec }}") execute = false;
    else if (e.si === "${{ !cancelled() }}" || e.si === "always()") execute = true;
    else {
      const m = e.si?.match(/^steps\.(\S+)\.outcome == 'success'(?: && steps\.\S+\.outputs\.fichier != '')?$/);
      execute = !jobEnEchec && (m ? resultats[m[1]] === "success" : e.si === null);
    }
    let outcome = "skipped";
    if (execute) outcome = echouant.has(e.id ?? e.nom) ? "failure" : "success";
    if (e.id) resultats[e.id] = outcome;
    if (outcome === "failure" && !e.continuer) jobEnEchec = true;
    journal.push({ e, outcome });
  }
  return { resultats, jobEnEchec, journal };
}
const tous = principales.flatMap(([, ids]) => ids);
const aval = Object.keys(ETAPES_AVAL);
{
  const s = simuler(new Set());
  check("simulation sans échec : toutes les sources et étapes aval réussissent", [...tous, ...aval].every((id) => s.resultats[id] === "success") && !s.jobEnEchec);
}
for (const [source, [scraping, insertion]] of principales) {
  const s = simuler(new Set([scraping]));
  const autres = tous.filter((id) => ![scraping, insertion].includes(id));
  check(`échec forcé du scraping de ${source} : ${autres.length} autres étapes de sources exécutées`, autres.every((id) => s.resultats[id] === "success"));
  check(`échec forcé du scraping de ${source} : insertion sautée, étapes aval exécutées`, s.resultats[insertion] === "skipped" && aval.every((id) => s.resultats[id] === "success"));
  check(`échec forcé du scraping de ${source} : le job reste vert (échec porté par le message)`, !s.jobEnEchec);
  const t = simuler(new Set([insertion]));
  check(`échec forcé de l'insertion de ${source} : les autres sources et l'aval continuent`, tous.filter((id) => id !== insertion).every((id) => t.resultats[id] === "success") && aval.every((id) => t.resultats[id] === "success"));
}
{
  const s = simuler(new Set(tous.filter((id) => id.startsWith("scraping"))));
  check("tous les scrapings en échec : étapes aval exécutées", aval.every((id) => s.resultats[id] === "success"));
  const t = simuler(new Set(["publication"]));
  check("publication en échec : les étapes suivantes s'exécutent, job en échec signalé", ["expiration_auto_draft", "revalidation"].every((id) => t.resultats[id] === "success") && t.jobEnEchec);
}

// ------------------------------------------------------------------
console.log("alertes de série — alerte-sources ne dépend plus du succès de pipeline");
{
  const debut = WORKFLOW.indexOf("\n  alerte-sources:\n");
  const bloc = WORKFLOW.slice(debut, debut + 1800);
  const si = bloc.match(/\n {4}if: (.*)\n/)?.[1] ?? "";
  check("alerte-sources : always() explicite", si.includes("always()"));
  check("alerte-sources : exige le succès de verification-sources et des alertes non vides", si.includes("needs.verification-sources.result == 'success'") && si.includes("outputs.alertes != '[]'"));
  check("alerte-sources : dépend toujours de verification-sources", /needs: verification-sources/.test(bloc));
  const vs = WORKFLOW.slice(WORKFLOW.indexOf("\n  verification-sources:\n"), debut);
  check("verification-sources : tourne même si pipeline a échoué", /if: \$\{\{ always\(\)/.test(vs) && /needs: \[verrou, pipeline, nouvelles-enseignes, skechers, rattrapage, second-rattrapage\]/.test(vs));
  // Cas d'août 2026 : 4 échecs « injoignable » consécutifs (seuil 2) → alerte.
  const serie = serieActuelle(["injoignable", "injoignable", "injoignable", "injoignable"]);
  check("Decathlon (4 échecs injoignable, seuil 2) : série détectée → ALERTE émise", serie?.cause === "injoignable" && serie.serie === 4 && serie.serie >= 2);
}

// ------------------------------------------------------------------
console.log("SRC-6 — vérification des offres en ligne dans son propre job");
{
  const debut = WORKFLOW.indexOf("\n  verification-disparus:\n");
  const bloc = WORKFLOW.slice(debut, WORKFLOW.indexOf("# SUPERVISION DES SOURCES", debut));
  check("job présent, après la collecte, même si elle a échoué, jamais après annulation", debut > 0 && /needs: \[verrou, pipeline, nouvelles-enseignes, skechers, rattrapage, second-rattrapage\]/.test(bloc) && /if: \$\{\{ !cancelled\(\)/.test(bloc));
  check("respecte le verrou du jour et le mode API", bloc.includes("needs.verrou.outputs.executer != 'non'") && bloc.includes("vars.INGESTION_MODE == 'api'"));
  check("sa propre limite de temps, au-dessus du budget de lecture", Number(bloc.match(/timeout-minutes: (\d+)/)?.[1]) * 0.8 > 12);
  check("limite de l'étape sous celle du job : un dépassement alerte", Number(bloc.match(/ {8}timeout-minutes: (\d+)/)?.[1]) < Number(bloc.match(/\n {4}timeout-minutes: (\d+)/)?.[1]));
  check("étape retirée du job de collecte", etapes.every((e) => e.id !== "disparus") && !corps.includes("run verifier-disparus"));
  const envoi = corps.match(/uses: actions\/upload-artifact@\S+\n\s+with:\n\s+name: (etat-robot-\S+ \S+ \S+)/)?.[1];
  check("état du robot transmis d'un job à l'autre sous le même nom", Boolean(envoi) && bloc.includes(`name: ${envoi}`));
  const controle = bloc.indexOf("run controler-cle-robot");
  check("clé du robot contrôlée avant toute fiche, seulement si la collecte n'a rien transmis (64ᵉ amendement)", bloc.includes('if [ -f "$RUNNER_TEMP/fidwastafid-robots/controle-cle.json" ]; then') && controle > bloc.indexOf("actions/download-artifact") && controle < bloc.indexOf("run verifier-disparus"));
  check("un incident de signature n'est jamais muet dans l'alerte de la vérification", ligneIncidents(analyserIncidents([{ type: "signature", detail: "x" }]))?.includes("signature impossible") && ligneIncidents(analyserIncidents([])) === null);
  check("un échec alerte", /if: failure\(\)\n\s+uses: \.\/\.github\/actions\/alerte-issue/.test(bloc));
}

// ------------------------------------------------------------------
console.log("contrôle de 06:00 — liste SQL identique à SOURCES_ATTENDUES");
{
  const dir = join(RACINE, "packages", "db", "migrations");
  const migrations = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .filter((t) => t.includes("function http_prive.sources_attendues()"));
  // La liste vient de la dernière migration qui la définit (0055 : lot SRC-6) ; le reste de la logique, de 0050.
  const sql = migrations.find((t) => t.includes("function http_prive.ecarts_sources")) ?? migrations[0];
  const liste = [...(migrations.at(-1)?.match(/select array\[([^\]]*)\]/)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
  check("migration : sources_attendues() = SOURCES_ATTENDUES du workflow (même ordre)", liste.join() === ATTENDUES.join());
  check("migration : ecarts_sources et verifier_declenchements présents", Boolean(sql?.includes("function http_prive.ecarts_sources") && sql.includes("http_prive.ecarts_sources() ||")));
  check("migration : ligne historique « bringo » renommée", Boolean(sql?.includes("set source = 'bringo-casablanca' where source = 'bringo'")));
}

if (echecs > 0) {
  console.error(`\n${echecs} vérification(s) en échec.`);
  process.exit(1);
}
console.log("\nCONF-1 : toutes les vérifications passent.");
