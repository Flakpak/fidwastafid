// tri.mjs — CI-ECO, premier job de ci.yml : décide quels essais tournent, et écrit la décision (sorties du job, résumé).
//
//   requis   : essais exigés par les fichiers modifiés (choisir-essais.mjs) ;
//   prouvés  : essais déjà réussis sur un arbre git STRICTEMENT identique (preuve ci-dessous) ;
//   reportés : essais lourds, tant que la PR est en brouillon ;
//   joués    : requis − prouvés − reportés.
//
// Preuve : verdict.mjs dépose, à la fin d'un passage de PR réussi, l'artefact « preuve-<arbre> » (arbre testé, essais joués).
// Elle n'est admise que si TOUT est vrai ; au moindre doute (ou à la moindre erreur), passage complet :
//   - TOUTES les exécutions de ci.yml pour ce commit de PR (événement pull_request) sont terminées et réussies en entier. Seule
//     une exécution annulée est ignorée : elle a été remplacée, elle ne prouve rien et ne contredit rien (choisirPreuve) ;
//   - cette exécution vient de ce dépôt, jamais d'un fork ;
//   - l'arbre écrit dans la preuve est celui du commit présent ;
//   - elle a 7 jours au plus.
// Sur main, le commit de PR est le second parent du commit de fusion : un envoi direct ou un squash n'a donc jamais de preuve.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { choisir, ESSAIS, LOURDS } from "./choisir-essais.mjs";

export const AGE_MAX_JOURS = 7;

/** Essais prouvés par `preuve`, ou une raison de la refuser. Fonction pure (essais : tests/tri.test.mjs). */
export function examinerPreuve({ execution, preuve, arbre, commit, depot, maintenant }) {
  const non = (raison) => ({ essais: [], raison });
  if (!execution) return non("aucune exécution de PR pour ce commit");
  if (execution.path !== ".github/workflows/ci.yml" || execution.event !== "pull_request") return non("exécution d'un autre type");
  if (execution.head_sha !== commit) return non("exécution d'un autre commit");
  if (execution.head_repository?.full_name !== depot) return non("exécution venue d'un fork");
  if (execution.status !== "completed" || execution.conclusion !== "success") return non(`dernière exécution : ${execution.conclusion ?? execution.status}`);
  if (!preuve) return non("dernière exécution sans preuve pour cet arbre");
  if (!/^[0-9a-f]{40}$/.test(arbre ?? "") || preuve.arbre !== arbre) return non("arbre différent");
  if (!Array.isArray(preuve.essais) || preuve.essais.some((e) => !ESSAIS.includes(e))) return non("preuve illisible");
  const age = (new Date(maintenant) - new Date(preuve.date)) / 86_400_000;
  if (!(age >= 0 && age <= AGE_MAX_JOURS)) return non(`preuve de plus de ${AGE_MAX_JOURS} jours ou sans date`);
  return { essais: preuve.essais, date: preuve.date, raison: `arbre identique prouvé par l'exécution ${execution.id}` };
}

/**
 * Preuve à retenir quand un même commit a plusieurs exécutions (envoi, puis « prête à relire ») : leur ordre de numéro n'est pas
 * sûr. Une exécution en échec ou en cours fait tout refuser ; sinon, la preuve la plus complète. `lire(execution)` rend sa preuve.
 */
export function choisirPreuve({ executions, lire, ...contexte }) {
  const recentes = [...executions].sort((a, b) => b.id - a.id);
  const utiles = recentes.filter((r) => r.conclusion !== "cancelled");
  if (utiles.length === 0) return examinerPreuve({ execution: recentes[0], ...contexte });
  const douteuse = utiles.find((r) => r.status !== "completed" || r.conclusion !== "success");
  if (douteuse) return examinerPreuve({ execution: douteuse, ...contexte });
  const examens = utiles.map((r) => examinerPreuve({ execution: r, preuve: lire(r), ...contexte }));
  return examens.filter((p) => p.date).sort((a, b) => b.essais.length - a.essais.length)[0] ?? examens[0];
}

/** Décision complète. `trouverPreuve()` n'est appelée que si elle peut servir. */
/** Une fusion faite avec le jeton interne ne déclenche rien : maj-auto.yml lance ci.yml sur main, traité alors comme l'envoi de la fusion. */
export const commeUnEnvoi = ({ evenement, apresFusion, reference }) => evenement === "workflow_dispatch" && apresFusion === "true" && reference === "refs/heads/main";

export function decider({ evenement, brouillon = false, dimanche = false, fichiers = [], trouverPreuve = () => ({ essais: [], raison: "aucune" }) }) {
  const complet = (motif) => ({ requis: [...ESSAIS], prouves: [], reportes: [], joues: [...ESSAIS], motif });
  // Chaque nuit : ce qui dépend de services extérieurs (Supabase). Le dimanche : tout (images de base, paquets, versions).
  if (evenement === "schedule") {
    if (dimanche) return complet("passage complet du dimanche");
    const e = ["integration", "migrations"];
    return { requis: e, prouves: [], reportes: [], joues: e, motif: "passage de nuit : services extérieurs" };
  }
  if (evenement !== "pull_request" && evenement !== "push") return complet("passage complet à la demande");

  const choix = choisir(fichiers);
  if (choix.essais.length === 0) return { requis: [], prouves: [], reportes: [], joues: [], motif: choix.motif };
  const p = trouverPreuve();
  let requis = choix.essais;
  let motif = `${choix.motif} ; ${p.raison}`;
  // main et arbre non prouvé (une autre fusion est passée entre-temps, envoi direct…) : passage complet.
  if (evenement === "push" && !p.date) {
    requis = [...ESSAIS];
    motif = `passage complet sur main : ${p.raison}`;
  }
  const prouves = requis.filter((e) => p.essais.includes(e));
  const reportes = evenement === "pull_request" && brouillon ? requis.filter((e) => LOURDS.includes(e) && !prouves.includes(e)) : [];
  return { requis, prouves, reportes, joues: requis.filter((e) => !prouves.includes(e) && !reportes.includes(e)), motif, datePreuve: prouves.length ? p.date : undefined };
}

/** L'ancien User-Agent du robot dans la documentation : seul contrôle de garde-fou-robot.test.mjs qui lit docs/ et les .md. */
export function ancienUserAgent(fichiers, lire) {
  const ancien = "FidwastafidBot/1.0 (+https://fidwastafid" + ".com)";
  const historiques = new Set(["docs/CONTRAT-V1.md", "docs/audits/SRC-HT-0.md"]);
  return fichiers.filter((f) => /\.(md|mjs|js|cjs|ts|tsx|yml|yaml|json|sh|txt)$/.test(f) && !historiques.has(f) && (lire(f) ?? "").includes(ancien));
}

const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1 << 28 }).trim();
const gh = (...a) => execFileSync("gh", a, { encoding: "utf8", maxBuffer: 1 << 28 }).trim();

function lirePreuve({ commit, arbre, depot, sauf }) {
  try {
    if (!/^[0-9a-f]{40}$/.test(commit ?? "")) return { essais: [], raison: "aucun commit de PR" };
    const liste = JSON.parse(gh("api", `repos/${depot}/actions/workflows/ci.yml/runs?head_sha=${commit}&event=pull_request&per_page=100`)).workflow_runs;
    const lire = (execution) => {
      const d = mkdtempSync(join(tmpdir(), "preuve-"));
      try {
        gh("run", "download", String(execution.id), "-R", depot, "-n", `preuve-${arbre}`, "-D", d);
        return JSON.parse(readFileSync(join(d, "preuve.json"), "utf8"));
      } catch { return undefined; /* pas de preuve pour cet arbre : refusée par examinerPreuve */ }
      finally { rmSync(d, { recursive: true, force: true }); }
    };
    return choisirPreuve({ executions: liste.filter((r) => String(r.id) !== sauf), lire, arbre, commit, depot, maintenant: new Date().toISOString() });
  } catch (e) {
    return { essais: [], raison: `preuve illisible (${String(e.message).split("\n")[0]})` };
  }
}

function principal() {
  const env = process.env;
  const apresFusion = commeUnEnvoi({ evenement: env.GITHUB_EVENT_NAME, apresFusion: env.APRES_FUSION, reference: env.GITHUB_REF });
  const evenement = apresFusion ? "push" : env.GITHUB_EVENT_NAME;
  const ev = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  const arbre = git("rev-parse", "HEAD^{tree}");
  const lignes = (t) => t.split("\0").filter(Boolean);

  const fautifs = ancienUserAgent(lignes(git("ls-files", "-z")), (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } });
  if (fautifs.length) { console.error(`::error::ancien User-Agent du robot dans : ${fautifs.join(", ")}`); process.exit(1); }

  let fichiers = [];
  let commit;
  try {
    // --no-renames : un fichier déplacé compte par son ancien ET son nouveau chemin
    if (evenement === "pull_request") {
      fichiers = lignes(git("diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"));
      commit = ev.pull_request.head.sha;
    } else if (evenement === "push") {
      const avant = apresFusion ? git("rev-parse", "HEAD^1") : ev.before;
      fichiers = lignes(git("diff", "--name-only", "--no-renames", "-z", avant, "HEAD"));
      // la preuve ne vaut que pour UNE fusion : le commit précédent de main est le premier parent
      if (git("rev-parse", "HEAD^1") === avant) commit = git("rev-parse", "HEAD^2");
    }
  } catch (e) {
    console.log(`::notice::différences ou parents illisibles, passage prudent (${String(e.message).split("\n")[0]})`);
  }
  const d = decider({
    evenement, fichiers,
    brouillon: ev.pull_request?.draft === true,
    dimanche: new Date().getUTCDay() === 0,
    trouverPreuve: () => lirePreuve({ commit, arbre, depot: env.GITHUB_REPOSITORY, sauf: env.GITHUB_RUN_ID }),
  });
  const sorties = [`arbre=${arbre}`, `reportes=${d.reportes.join(" ")}`, `prouves=${d.prouves.join(" ")}`, `date_preuve=${d.datePreuve ?? ""}`];
  for (const e of ESSAIS) sorties.push(`${e}=${d.joues.includes(e) ? "oui" : "non"}`);
  appendFileSync(env.GITHUB_OUTPUT, sorties.join("\n") + "\n");
  const etat = (e) => d.joues.includes(e) ? "joué" : d.prouves.includes(e) ? "déjà prouvé" : d.reportes.includes(e) ? "reporté (brouillon)" : "sans objet";
  const texte = [`### Tri des essais`, "", d.motif, "", `Fichiers modifiés : ${fichiers.length}. Arbre : \`${arbre}\`.`, "", "| Essai | Décision |", "|---|---|", ...ESSAIS.map((e) => `| ${e} | ${etat(e)} |`), ""].join("\n");
  console.log(texte);
  appendFileSync(env.GITHUB_STEP_SUMMARY, texte + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) principal();
