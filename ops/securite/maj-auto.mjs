#!/usr/bin/env node
// maj-auto.mjs — SEC-AUTO-2 : partie « réseau » de la fusion automatique ; les décisions sont dans fusion.mjs. Lit GitHub par `gh`.
//   passage [--essai] --etat f --sortie f   suit la mise à jour en cours, puis en fusionne UNE au plus. --essai : lit tout, n'écrit rien
//   refusees [--ouvertes]                   versions refusées (issues « maj-refusee »), en JSON
//   refusees-presentes                      échoue si le commit présent contient une version refusée (web-image.yml)
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { choisirExecution } from "../../.github/scripts/attendre-ci.mjs";
import { BRANCHE_BASE, BRANCHE_NPM, DEPENDABOT, ESSAIS_BASE, FICHIER_BASE, basesDocker, changements, deciderFusion, deciderFusionBase, essaiJoue, paquets, refuseesPresentes, suivre, suivreBase } from "./fusion.mjs";
import { interrupteur } from "./interrupteur.mjs";
import { decouper, lireDepot } from "./registre.mjs";
import { envoyerMessages } from "./securite.mjs";
import { DEPOTS_AVIS, publicationsNpm } from "./versions.mjs";

const depot = process.env.GITHUB_REPOSITORY ?? "Flakpak/fidwastafid";
const gh = (...a) => execFileSync("gh", a, { encoding: "utf8", maxBuffer: 1 << 28 });
const ghAsync = async (...a) => (await promisify(execFile)("gh", a, { encoding: "utf8", maxBuffer: 1 << 28 })).stdout;
const lus = new Map(); // un avis officiel sert à plusieurs PR : lu une fois par passage
const lireUneFois = (chemin) => { if (!lus.has(chemin)) lus.set(chemin, ghAsync("api", chemin).then(JSON.parse)); return lus.get(chemin); };
const api = (c) => JSON.parse(gh("api", `repos/${depot}/${c}`));
const ETIQUETTE = "maj-refusee";
const PREFIXE = "Version refusée : ";

// jamais une liste vide en cas d'erreur : l'appelant s'arrête
export const refusees = (etat) => JSON.parse(gh("issue", "list", "-R", depot, "--label", ETIQUETTE, "--state", etat, "--limit", "500", "--json", "title"))
  .filter((i) => i.title.startsWith(PREFIXE)).flatMap((i) => i.title.slice(PREFIXE.length).split(" "));

const texteDe = (chemin, ref) => Buffer.from(gh("api", "-H", "Accept: application/vnd.github.raw+json", `repos/${depot}/contents/${chemin}?ref=${ref}`), "utf8").toString().replace(/\r/g, "");

/** Preuve déposée par ci.yml pour la dernière exécution de ce commit : ce qui était exigé, joué, et comment. */
function lireVerdict(tete) {
  const x = api(`actions/workflows/ci.yml/runs?head_sha=${tete}&event=pull_request&per_page=100`).workflow_runs.filter((r) => r.conclusion !== "cancelled" && r.head_repository?.full_name === depot);
  if (!x.length) return null;
  if (x.some((r) => r.status !== "completed")) return { commit: tete, conclusion: null, joues: [], requis: [] };
  if (x.some((r) => r.conclusion !== "success")) return { commit: tete, conclusion: "failure", joues: [], requis: [] };
  const r = x.sort((a, b) => b.id - a.id)[0];
  const verdict = api(`actions/runs/${r.id}/jobs?per_page=100`).jobs.find((j) => j.name === "openapi-check");
  const base = { commit: r.head_sha, conclusion: verdict?.conclusion ?? "failure", joues: [], requis: [] };
  const artefact = api(`actions/runs/${r.id}/artifacts?per_page=100`).artifacts.find((a) => a.name.startsWith("preuve-") && !a.expired);
  if (!artefact) return base;
  const d = mkdtempSync(join(tmpdir(), "preuve-"));
  gh("run", "download", String(r.id), "-R", depot, "-n", artefact.name, "-D", d);
  const p = JSON.parse(readFileSync(join(d, "preuve.json"), "utf8"));
  return { ...base, joues: p.joues ?? [], requis: p.requis ?? [], integration: p.integration };
}

/** Conclusion d'un workflow pour ce commit de PR ; une exécution dont tous les jobs sont sautés (brouillon) ne vaut pas réussite. */
function essaiDe(workflow, tete) {
  const x = api(`actions/workflows/${workflow}/runs?head_sha=${tete}&event=pull_request&per_page=100`).workflow_runs.filter((r) => r.conclusion !== "cancelled" && r.head_repository?.full_name === depot);
  if (!x.length || x.some((r) => r.status !== "completed")) return null;
  return x.every((r) => ["success", "skipped"].includes(r.conclusion)) ? (x.some((r) => r.conclusion === "success") ? "success" : null) : "failure";
}
/** Date de publication d'une image officielle : connue seulement si le condensat est encore celui de l'étiquette. */
async function dateImage({ nom, etiquette, condensat }) {
  try {
    const r = await fetch(`https://hub.docker.com/v2/repositories/library/${nom}/tags/${etiquette}`, { signal: AbortSignal.timeout(20_000) });
    const c = await r.json();
    return r.ok && c.digest === condensat ? c.tag_last_pushed ?? null : null;
  } catch { return null; }
}

/** `n` lectures à la fois au plus. */
async function parPaquets(liste, n, f) { for (let i = 0; i < liste.length; i += n) await Promise.all(liste.slice(i, i + n).map(f)); }

async function dossier(numero) {
  const p = api(`pulls/${numero}`);
  const pr = { numero, titre: p.title, etat: p.state, brouillon: p.draft, auteur: { login: p.user.login, id: p.user.id, type: p.user.type }, branche: p.head.ref, base: p.base.ref, memeDepot: p.head.repo?.full_name === depot, tete: p.head.sha };
  const commits = api(`pulls/${numero}/commits?per_page=100`).map((c) => ({ sha: c.sha, auteur: c.author?.login, committeur: c.committer?.login, verifie: c.commit.verification?.verified }));
  // `avant` : le point de départ de la PR, pas main, qui a pu avancer
  const origine = api(`compare/${p.base.sha}...${p.head.sha}`).merge_base_commit.sha;
  const fichiers = api(`pulls/${numero}/files?per_page=100`).map((f) => ({ nom: f.filename, statut: f.status }));
  for (const f of fichiers) if (f.statut === "modified" && (/(package\.json|pnpm-lock\.yaml)$/.test(f.nom) || f.nom === FICHIER_BASE)) { f.avant = texteDe(f.nom, origine); f.apres = texteDe(f.nom, p.head.sha); }
  if (BRANCHE_BASE.test(pr.branche)) {
    const bases = basesDocker(fichiers.find((f) => f.nom === FICHIER_BASE)?.apres ?? "").bases;
    const dates = Object.fromEntries(await Promise.all(bases.map(async (b) => [`${b.nom}:${b.etiquette}@${b.condensat}`, await dateImage(b)])));
    return { pr, commits, fichiers, dates, essais: Object.fromEntries(ESSAIS_BASE.map((e) => [e, e.endsWith(".yml") ? essaiDe(e, pr.tete) : essaiJoue(lireVerdict(pr.tete), e)])) };
  }
  const lock = fichiers.find((f) => f.nom === "pnpm-lock.yaml" && f.apres);
  const avis = {}, publications = {};
  if (lock) await parPaquets(changements(lock.avant, lock.apres).filter((x) => x.de), 8, async (x) => {
    try {
      const [globaux, officiels] = await Promise.all([
        lireUneFois(`advisories?ecosystem=npm&per_page=100&affects=${encodeURIComponent(`${x.nom}@${x.de}`)}`),
        DEPOTS_AVIS[x.nom] ? lireUneFois(`repos/${DEPOTS_AVIS[x.nom]}/security-advisories?state=published&per_page=100`) : [],
      ]);
      avis[x.nom] = [...(avis[x.nom] ?? []), ...globaux, ...officiels];
    } catch { avis[x.nom] = null; }
    try { publications[x.nom] ??= await publicationsNpm(x.nom); } catch { /* date inconnue : la PR attend */ }
  });
  return { pr, commits, fichiers, verdict: lireVerdict(pr.tete), avis, publications };
}

/** Libre maintenant et pendant les 45 minutes qui viennent : essais de main, image, puis installation par le serveur. */
function fenetreLibre(epoch) {
  for (const dans of [0, 900, 1800, 2700]) {
    try { return execFileSync("bash", ["ops/securite/fenetres.sh", "interdit", String(epoch + dans)], { encoding: "utf8" }).trim().replace(/^fenêtre interdite : /, ""); }
    catch (e) { if (e.status !== 1) throw e; }
  }
  for (const statut of ["in_progress", "queued"]) if (JSON.parse(gh("run", "list", "-R", depot, "--workflow", "pipeline-quotidien.yml", "--status", statut, "--json", "databaseId")).length) return "run du pipeline en cours";
  return "libre";
}
async function lireSite() {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch("https://fidwastafid.com/api/sante", { signal: AbortSignal.timeout(20_000), headers: { "User-Agent": "FidwastafidBot/1.0 (+https://fidwastafid.com/robot)" } }); const c = await r.json(); return { ok: r.ok && c.ok === true, commit: c.commit }; }
    catch { await new Promise((s) => setTimeout(s, 5000)); }
  }
  return null;
}
const conclusion = (x) => (!x || x.status !== "completed" ? null : x.conclusion === "success" ? "success" : "failure");

async function passage(o) {
  const essai = o.essai === true;
  const maintenant = new Date().toISOString();
  const epoch = Math.floor(Date.now() / 1000);
  const etat = o.etat && existsSync(o.etat) ? JSON.parse(readFileSync(o.etat, "utf8")) : {};
  etat.dites ??= {}; etat.installees ??= [];
  const sauver = () => { if (o.sortie) writeFileSync(o.sortie, JSON.stringify(etat, null, 2)); };
  const dire = async (type, texte) => { console.log(`[${type}] ${texte}`); if (!essai) await envoyerMessages([{ type, texte }]); };
  const inter = interrupteur(process.env.MAJ_AUTO, maintenant);
  console.log(`interrupteur : ${inter.etat}`);
  if (!etat.enCours) {
    // état perdu (artefact expiré, exécution coupée après la fusion) : une fusion récente faite par ce programme est reprise
    const f = api("pulls?state=closed&base=main&sort=updated&direction=desc&per_page=30").find((p) => p.merged_at && p.user.login === DEPENDABOT.login && new Date(maintenant) - new Date(p.merged_at) < 86_400_000 && !(etat.suivies ?? []).includes(p.number) && api(`pulls/${p.number}`).merged_by?.login === "github-actions[bot]");
    if (f) etat.enCours = { base: BRANCHE_BASE.test(f.head.ref), numero: f.number, nom: f.title, elements: [], commit: f.merge_commit_sha, date: f.merged_at };
  }
  if (etat.enCours) {
    const e = etat.enCours;
    const site = e.base ? null : await lireSite();
    const tete = api("commits/main").sha;
    const contient = Boolean(site?.commit && site.commit !== e.commit && /^[0-9a-f]{40}$/.test(site.commit) && ["ahead", "identical"].includes(api(`compare/${e.commit}...${site.commit}`).status));
    const image = api(`actions/workflows/${e.base ? "postgres-image" : "web-image"}.yml/runs?head_sha=${e.commit}&per_page=20`).workflow_runs.sort((a, b) => b.id - a.id)[0];
    // « Image web » finit en échec après publication tant que le nouveau paquet n'est pas privé (PRIVE-1) : seule la publication compte
    const publiee = image?.status === "completed" && api(`actions/runs/${image.id}/jobs`).jobs.flatMap((j) => j.steps ?? []).some((s) => s.name.startsWith("Signer l'image") && s.conclusion === "success");
    const s = (e.base ? suivreBase : suivre)({ enCours: e, site, contient, mainAvance: tete !== e.commit, ci: conclusion(choisirExecution(api(`actions/workflows/ci.yml/runs?head_sha=${e.commit}&per_page=100`).workflow_runs, e.commit)), image: publiee ? "success" : conclusion(image), maintenant });
    console.log(`mise à jour en cours (${e.nom}) : ${s.etat}`);
    if (s.etat === "refusée") {
      if (!essai) {
        gh("label", "create", ETIQUETTE, "-R", depot, "--color", "B60205", "--description", "Version refusée par les mises à jour automatiques", "--force");
        gh("issue", "create", "-R", depot, "--label", ETIQUETTE, "--title", `${PREFIXE}${(e.elements.length ? e.elements : [`PR-${e.numero}@0`]).join(" ")}`.slice(0, 250), "--body", "Notée par ops/securite/maj-auto.mjs. Jamais réessayée. Tant que cette issue est ouverte, aucune image contenant cette version n'est publiée.");
      }
    }
    if (s.etat === "installée") etat.installees.push({ nom: e.nom, date: maintenant.slice(0, 10) });
    if (["installée", "publiée", "refusée"].includes(s.etat)) { etat.suivies = [...(etat.suivies ?? []), e.numero].slice(-50); delete etat.enCours; }
    sauver();
    if (s.message && s.message !== etat.dernier) { await dire(s.etat, s.message); etat.dernier = s.message; }
  }
  if (inter.nouveaux) {
    const liste = api("pulls?state=open&base=main&per_page=100").filter((p) => p.user.login === DEPENDABOT.login && [BRANCHE_NPM, BRANCHE_BASE].some((b) => b.test(p.head.ref)));
    const exposes = new Set(lireDepot().elements.filter((e) => e.expose === "oui").flatMap((e) => e.reperes).filter((r) => r.startsWith("npm:")).map((r) => r.slice(4).replace(/(.)@[^@]*$/, "$1")));
    const [deja, fenetre] = [refusees("all"), fenetreLibre(epoch)];
    const heureParis = execFileSync("bash", ["ops/securite/fenetres.sh", "paris", String(epoch)], { encoding: "utf8" }).trim();
    const refus = [];
    for (const p of liste) {
      const d = await dossier(p.number);
      const base = BRANCHE_BASE.test(d.pr.branche);
      const commun = { ...d, inter, refusees: deja, enCours: etat.enCours, fenetre, maintenant };
      const r = base ? deciderFusionBase({ ...commun, interBase: process.env.MAJ_AUTO_POSTGRES }) : deciderFusion({ ...commun, exposes, heureParis, gel: process.env.MAJ_GEL_COLLECTE });
      console.log(`PR ${p.number} (${p.title.slice(0, 70)}) : ${r.action} — ${r.raison}`);
      const cle = `${d.pr.tete}|${r.raison}`;
      if (r.action === "refuser" && etat.dites[p.number] !== cle) { refus.push(`• PR ${p.number} — ${p.title.slice(0, 90)} : ${r.raison}`); etat.dites[p.number] = cle; }
      if (r.action !== "fusionner" || essai) continue;
      // `sha` : GitHub refuse la fusion si la PR a reçu quoi que ce soit depuis la lecture
      const m = JSON.parse(gh("api", "-X", "PUT", `repos/${depot}/pulls/${p.number}/merge`, "-f", `sha=${d.pr.tete}`, "-f", "merge_method=merge"));
      if (!m.merged) throw new Error(`fusion de la PR ${p.number} refusée par GitHub`);
      etat.enCours = { base, numero: p.number, nom: r.nom, elements: r.elements, commit: m.sha, date: maintenant };
      sauver();
      // une fusion faite avec le jeton interne ne déclenche aucun workflow : essais et publication lancés ici, sur main
      gh("workflow", "run", "ci.yml", "-R", depot, "--ref", "main", "-f", "apres_fusion=true");
      gh("workflow", "run", base ? "postgres-image.yml" : "web-image.yml", "-R", depot, "--ref", "main", "-f", `publier_commit=${m.sha}`);
      await dire("fusion", `🔧 **Mise à jour fusionnée seule** : ${r.nom} (${r.raison}). Essais de main, puis ${base ? "publication de l'image" : "installation avec retour automatique"}.`);
    }
    for (const n of Object.keys(etat.dites)) if (!liste.some((p) => String(p.number) === n)) delete etat.dites[n];
    for (const m of decouper("decision", "✋ **Mises à jour qui attendent une décision**", refus)) await dire(m.type, m.texte);
  }
  sauver();
}

const [commande, ...reste] = process.argv.slice(2);
const o = {};
for (let i = 0; i < reste.length; i++) { const n = reste[i].replace(/^--/, ""); if (reste[i + 1] && !reste[i + 1].startsWith("--")) o[n] = reste[++i]; else o[n] = true; }
if (commande === "passage") await passage(o);
else if (commande === "refusees") console.log(JSON.stringify(refusees(o.ouvertes ? "open" : "all")));
else if (commande === "refusees-presentes") {
  const lock = readFileSync("pnpm-lock.yaml", "utf8").replace(/\r/g, "");
  if (!paquets(lock).size) throw new Error("pnpm-lock.yaml illisible");
  const p = refuseesPresentes(lock, refusees("open"));
  if (p.length) { console.error(`::error::version refusée dans ce commit : ${p.join(", ")}. Rien n'est publié : fusionner une PR « revert », ou fermer l'issue « ${ETIQUETTE} » après décision.`); process.exitCode = 1; }
  else console.log("aucune version refusée dans ce commit");
} else { console.error("commandes : passage | refusees | refusees-presentes"); process.exitCode = 2; }
