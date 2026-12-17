// DATA-3b — l'adresse de l'API et les noms des secrets et variables sont lus dans les VRAIS fichiers (script du poste,
// workflow, acces.mjs, variables autorisées du serveur, configuration de l'API), jamais recopiés dans l'essai.
//   1. la valeur par défaut de -UrlIngestion du script, donnée à creerAcces, appelle exactement /api/v1/ingestion/runs/jour ;
//   2. les noms des secrets et variables GitHub sont les mêmes dans le script, le workflow et acces.mjs ;
//   3. les noms des variables du serveur sont les mêmes dans le script, variables-autorisees et la configuration de l'API.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { creerAcces } from "../_lib/acces.mjs";
import { lireLignesDuJour } from "../_lib/collecteApi.mjs";

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  }
}
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const lire = (...p) => readFileSync(join(racine, ...p), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
const noms = (texte, re) => [...new Set([...texte.matchAll(re)].map((m) => m[1]))].sort();
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const script = lire("ops", "poste", "ingestion-secrets.ps1");
const workflow = lire(".github", "workflows", "pipeline-quotidien.yml").replace(/^\s*#.*$/gm, "");
const acces = lire("apps", "pipeline", "_lib", "acces.mjs");
const autorisees = lire("ops", "vps", "etc", "variables-autorisees");
const dossierApi = join(racine, "apps", "web", "src", "app", "api", "v1", "_lib", "ingestion");
const configApi = readdirSync(dossierApi).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(join(dossierApi, f), "utf8")).join("\n");

// ───── 1. adresse
const defaut = /\[string\]\$UrlIngestion\s*=\s*'([^']+)'/.exec(script)?.[1];
check("valeur par défaut de -UrlIngestion lue dans le script", typeof defaut === "string", defaut);
const demandes = [];
const envoyer = async (url) => {
  demandes.push(String(url));
  return new Response(JSON.stringify({ lignes: [] }), { status: 200, headers: { "content-type": "application/json" } });
};
const env = { INGESTION_MODE: "api", INGESTION_URL: defaut, INGESTION_JETON: "j".repeat(40), INGESTION_CLE_SIGNATURE: "c".repeat(64) };
let erreur = null;
try {
  await lireLignesDuJour(creerAcces(env, { envoyer }).api());
} catch (e) {
  erreur = e;
}
check("adresse appelée pour le verrou : exactement https://fidwastafid.com/api/v1/ingestion/runs/jour", egal(demandes, ["https://fidwastafid.com/api/v1/ingestion/runs/jour"]), { demandes, erreur: erreur?.message });

// ───── 2. GitHub
const githubScript = [
  ...noms(script, /Send-GitHub\s+'(INGESTION_[A-Z_]+)'/g),
  ...noms(script, /'variable',\s*'set',\s*'(INGESTION_[A-Z_]+)'/g),
].sort();
const githubWorkflow = noms(workflow, /(?:secrets|vars)\.(INGESTION_[A-Z_]+)/g);
const requisAcces = (/const manquantes = \[([^\]]+)\]/.exec(acces)?.[1].match(/INGESTION_[A-Z_]+/g) ?? []).sort();
check("GitHub : le script pose les 3 noms de l'API (secrets et variable)", egal(githubScript, ["INGESTION_CLE_SIGNATURE", "INGESTION_JETON", "INGESTION_URL"]), githubScript);
check("GitHub : le workflow lit ces 3 noms plus INGESTION_MODE, rien d'autre", egal(githubWorkflow, [...githubScript, "INGESTION_MODE"].sort()), githubWorkflow);
check("GitHub : acces.mjs exige exactement les noms posés par le script", egal(requisAcces, githubScript), requisAcces);
check("GitHub : acces.mjs lit INGESTION_MODE, nom du workflow", /env\.INGESTION_MODE/.test(acces) && githubWorkflow.includes("INGESTION_MODE"));
check("le script ne pose jamais INGESTION_MODE (bascule séparée)", !githubScript.includes("INGESTION_MODE"));

// ───── 3. serveur
const serveurScript = noms(script, /--variable (INGESTION_[A-Z_]+)/g);
const serveurAutorisees = noms(autorisees, /^(INGESTION_[A-Z_]+)\|/gm);
const serveurConfig = noms(configApi, /process\.env\.(INGESTION_[A-Z_]+)/g);
check("serveur : le script pose INGESTION_CLE_SIGNATURE et INGESTION_ACTIVE (la base dérivée passe par fws-ingestion)", egal(serveurScript, ["INGESTION_ACTIVE", "INGESTION_CLE_SIGNATURE"]), serveurScript);
check("serveur : variables-autorisees contient tout ce que le script pose", serveurScript.every((n) => serveurAutorisees.includes(n)), { serveurScript, serveurAutorisees });
check("serveur : variables-autorisees et la configuration de l'API ont exactement les mêmes noms", egal(serveurAutorisees, serveurConfig), { serveurAutorisees, serveurConfig });

console.log(`\n${pass} ok, ${fail} échec(s)`);
process.exit(fail ? 1 : 0);
