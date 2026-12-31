// ============================================================
// FIDWASTAFID — Relit une fois les sources muettes de la collecte (lot RATTRAPAGE-1, 77ᵉ amendement)
//
// Appelé par les jobs « rattrapage » et « second-rattrapage » de pipeline-quotidien.yml, sur une machine d'un autre fournisseur que
// celle de l'échec (.github/scripts/rattrapage-decision.mjs). Chaque source suit ses étapes habituelles, l'une après l'autre :
// même collecteur, même insertion, même enregistrement d'échec que dans les jobs de collecte.
//
// Env : A_LIRE et NON_LUES (listes JSON), DERNIER (« oui » : aucun autre job après, les sources non lues sont enregistrées
// muettes ici), LIMITE (heure en ms : plus aucune lecture ne commence ni ne continue après). Le résultat de chaque source est
// écrit au fur et à mesure : une panne ne fait pas oublier les précédentes. Code 1 si un échec n'a pas pu être enregistré.
// ============================================================
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { incidentsDe, lireMachineDuJob, noterResultat } from "./_lib/rattrapage.mjs";
import { lireIncidents } from "./robots.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));

/** Seule source dont le script ne porte pas le nom, ou demande des arguments (étape « Scraping Bringo » du workflow). */
const PARTICULIERES = { "bringo-casablanca": { script: "scraper-bringo", args: ["bringo-rayons.txt", "Casablanca"] } };

/** Programme et arguments d'un script npm « tsx <fichier> <arguments> » du pipeline. */
export function commandeDe(script, args = [], scripts = JSON.parse(readFileSync(join(ICI, "package.json"), "utf8")).scripts) {
  const [outil, ...reste] = String(scripts[script] ?? "").split(" ");
  if (outil !== "tsx" || reste.length === 0) throw new Error(`script ${script} inconnu`);
  return [...reste, ...args];
}
export const commandeCollecte = (source) => {
  const { script, args } = PARTICULIERES[source] ?? { script: `scraper-${source}`, args: [] };
  return commandeDe(script, args);
};

/**
 * L'accueil de l'enseigne (amendement 75) est lu avec la source, une fois, sur cette machine. Il ne peut jamais lui faire perdre son
 * rattrapage : aucune lecture d'accueil dans les 30 dernières secondes avant LIMITE, et l'insertion garde tout son temps, celui de
 * l'accueil en plus (ACCUEILS_MAX_S du job, et la dernière page commencée, 15 secondes au plus).
 */
const MARGE_ACCUEIL_MS = 30_000;
const PAGE_ACCUEIL_MS = 15_000;
export const tempsAccueilMs = (env = process.env) => (Number(env.ACCUEILS_MAX_S) > 0 ? Number(env.ACCUEILS_MAX_S) * 1000 + PAGE_ACCUEIL_MS : 0);

/** Lance un script du pipeline ; sortie recopiée au journal ; arrêté net après `delaiMs`. */
function executerScript(args, delaiMs, env = {}) {
  return new Promise((fini) => {
    const p = spawn(process.execPath, ["--import", "tsx", ...args], { cwd: ICI, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "inherit"] });
    let sortie = "";
    let arrete = false;
    const minuteur = setTimeout(() => {
      arrete = true;
      p.kill("SIGKILL");
    }, Math.max(0, delaiMs));
    p.stdout.on("data", (c) => {
      sortie += c;
      process.stdout.write(c);
    });
    p.on("close", (code) => {
      clearTimeout(minuteur);
      fini({ code: code ?? 1, sortie, arrete });
    });
  });
}

/**
 * @returns {Promise<{ ok: boolean, resultats: Record<string, string> }>} `ok` faux : un échec n'a pas pu être enregistré.
 */
export async function rattraper({ aLire, nonLues = [], dernier = false, limite, machine, dossier, executer = executerScript, maintenant = Date.now, lireArchive = (f) => (existsSync(join(ICI, f)) ? JSON.parse(readFileSync(join(ICI, f), "utf8")) : null) }) {
  let ok = true;
  const accueils = { ACCUEILS_FIN: String(limite - MARGE_ACCUEIL_MS) };
  const resultats = {};
  const noter = (source, etat) => {
    resultats[source] = etat;
    noterResultat(source, { etat, fournisseur: machine.fournisseur, region: machine.region }, dossier);
    console.log(`::notice::rattrapage — ${source} : ${etat}`);
  };
  const enregistrer = async (source, cause) => {
    const { code } = await executer(commandeDe("enregistrer-echec-scraping", [source, cause]), 60_000);
    if (code !== 0) {
      ok = false;
      console.log(`::error::rattrapage — ${source} : échec « ${cause} » non enregistré`);
    }
  };

  for (const { source } of aLire) {
    if (maintenant() >= limite) {
      noter(source, "temps");
      await enregistrer(source, "injoignable");
      continue;
    }
    console.log(`\n── Rattrapage de ${source}, une seule lecture (${machine.fournisseur}, ${machine.region})`);
    const { code, sortie, arrete } = await executer(commandeCollecte(source), limite - maintenant(), accueils);
    const fichier = [...sortie.matchAll(/^→ Archive : (\S+)\s*$/gm)].at(-1)?.[1];
    const deals = code === 0 && fichier ? lireArchive(fichier) : null;
    if (deals === null) {
      const siens = incidentsDe(source, lireIncidents(dossier));
      const refus = siens.some((i) => ["refus", "blocage", "cause"].includes(i.type));
      noter(source, arrete ? "temps" : refus ? "refus" : siens.some((i) => i.type === "injoignable") ? "muette" : "echec");
      await enregistrer(source, "injoignable");
      continue;
    }
    if (deals.length === 0) {
      noter(source, "rattrapee");
      await enregistrer(source, "rien_retenu");
      continue;
    }
    // Un dépôt commencé n'est pas coupé net à la même seconde que les lectures : deux minutes de plus au plus.
    const insertion = await executer(commandeDe("insert-deals", [fichier]), Math.max(limite - maintenant(), 0) + 2 * 60_000 + tempsAccueilMs(), accueils);
    noter(source, insertion.code === 0 ? "rattrapee" : "insertion");
  }
  if (dernier) {
    for (const { source } of nonLues) {
      noter(source, "meme_fournisseur");
      await enregistrer(source, "injoignable");
    }
  }
  return { ok, resultats };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { A_LIRE, NON_LUES, DERNIER, LIMITE, RUNNER_TEMP } = process.env;
  if (!RUNNER_TEMP || !A_LIRE || !Number(LIMITE)) {
    console.error("Erreur : RUNNER_TEMP, A_LIRE et LIMITE obligatoires.");
    process.exit(1);
  }
  const { ok } = await rattraper({
    aLire: JSON.parse(A_LIRE),
    nonLues: JSON.parse(NON_LUES || "[]"),
    dernier: DERNIER === "oui",
    limite: Number(LIMITE),
    machine: lireMachineDuJob(RUNNER_TEMP),
    dossier: RUNNER_TEMP,
  });
  process.exit(ok ? 0 : 1);
}
