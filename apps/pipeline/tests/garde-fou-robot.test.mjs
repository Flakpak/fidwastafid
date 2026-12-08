// Garde-fou du robot (lot BOT-1b, quarante-cinquième amendement). Aucun réseau.
// Échoue si :
//   1. l'ancien User-Agent (sans « /robot ») apparaît encore dans le dépôt ;
//   2. un workflow qui exécute du code de collecte ou d'essai ne reçoit pas
//      WEB_BOT_AUTH_PRIVATE_KEY ;
//   3. un fichier de collecte ou d'essai (apps/pipeline, scripts) envoie une
//      requête HTTP lui-même au lieu de passer par le client commun
//      (apps/pipeline/robots.mjs).
// Toute exception est listée ci-dessous, avec sa raison.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { USER_AGENT } from "../robots.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const chemin = (f) => relative(RACINE, f).split(sep).join("/");
/** Fichiers du dépôt sous `dossier`, hors dépendances, sorties de build et .git. */
function fichiers(dossier, extensions) {
  const ignores = new Set(["node_modules", ".git", ".next", "dist", "coverage"]);
  const out = [];
  const parcourir = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (ignores.has(e.name)) continue;
      const f = join(d, e.name);
      if (e.isDirectory()) parcourir(f);
      else if (extensions.some((x) => e.name.endsWith(x))) out.push(f);
    }
  };
  parcourir(dossier);
  return out;
}

console.log("garde-fou — User-Agent du robot");
{
  check(`User-Agent du client commun : « ${USER_AGENT} »`, USER_AGENT === "FidwastafidBot/1.0 (+https://fidwastafid.com/robot)");
  // Écrit en deux morceaux pour que ce fichier ne se signale pas lui-même.
  const ANCIEN = "FidwastafidBot/1.0 (+https://fidwastafid" + ".com)";
  // Exceptions : textes historiques, jamais réécrits.
  const HISTORIQUES = new Set([
    "docs/CONTRAT-V1.md", // trente-deuxième amendement, cité tel qu'adopté ; le 45ᵉ le remplace
    "docs/audits/SRC-HT-0.md", // compte rendu daté d'un audit déjà mené
  ]);
  const textes = fichiers(RACINE, [".md", ".mjs", ".js", ".cjs", ".ts", ".tsx", ".yml", ".yaml", ".json", ".sh", ".txt"]);
  const fautifs = textes.map(chemin).filter((f) => !HISTORIQUES.has(f) && readFileSync(join(RACINE, f), "utf8").includes(ANCIEN));
  check(`ancien User-Agent absent (${textes.length} fichiers lus)${fautifs.length ? " : " + fautifs.join(", ") : ""}`, fautifs.length === 0);
}

console.log("garde-fou — clé de signature dans les workflows de collecte et d'essai");
{
  // Exécute du code de collecte ou d'essai : script du pipeline ou de scripts/audit.
  const COLLECTE = /pnpm --filter pipeline run|scripts\/audit\/|apps\/pipeline\/[\w/-]+\.(m?js|ts)/;
  // Exceptions : workflows qui lancent du code du pipeline sans jamais joindre une enseigne.
  const SANS_ENSEIGNE = new Map([
    ["ci.yml", "tests sans réseau vers les enseignes, base jetable"],
    ["purge-images.yml", "purger-images : Supabase Storage seulement"],
    ["purge-lignes.yml", "purger-lignes : base Postgres seulement"],
  ]);
  const CLE = /^env:\n(?:[ \t]*#.*\n|[ \t]*\n|[ \t]+\S.*\n)*?[ \t]+WEB_BOT_AUTH_PRIVATE_KEY: \$\{\{ secrets\.WEB_BOT_AUTH_PRIVATE_KEY \}\}$/m;
  const dossier = join(RACINE, ".github", "workflows");
  const workflows = readdirSync(dossier).filter((f) => /\.ya?ml$/.test(f));
  const collecte = workflows.filter((f) => COLLECTE.test(readFileSync(join(dossier, f), "utf8")) && !SANS_ENSEIGNE.has(f));
  const sansCle = collecte.filter((f) => !CLE.test(readFileSync(join(dossier, f), "utf8")));
  check(`workflows de collecte et d'essai (${collecte.join(", ")}) : secret au niveau du workflow${sansCle.length ? " — absent de " + sansCle.join(", ") : ""}`, collecte.length > 0 && sansCle.length === 0);
  for (const f of collecte) check(`${f} : WEB_BOT_AUTH_PRIVATE_KEY reçu`, !sansCle.includes(f));
  for (const [f, raison] of SANS_ENSEIGNE) check(`exception ${f} (${raison}) : le workflow existe`, workflows.includes(f));
}

console.log("garde-fou — tout envoi de collecte ou d'essai passe par le client commun");
{
  // Exceptions : le client lui-même, et nos propres services (jamais une enseigne).
  const ADMIS = new Map([
    ["apps/pipeline/robots.mjs", "le client commun"],
    ["apps/pipeline/extract-catalogue.mjs", "API Anthropic"],
    ["apps/pipeline/purger-images.mjs", "Supabase Storage"],
    ["apps/pipeline/verifier-purge-storage.mjs", "Supabase Storage"],
  ]);
  const EMETTEUR = /\bfetch\(|from ["'](undici|axios|got|node-fetch|superagent)["']|require\(["'](undici|axios|got|node-fetch|https?|node:https?)["']\)|from ["']node:https?["']|from ["']https?["']/;
  const sources = [
    ...fichiers(join(RACINE, "apps", "pipeline"), [".mjs", ".js", ".cjs", ".ts"]),
    ...fichiers(join(RACINE, "scripts"), [".mjs", ".js", ".cjs", ".ts"]),
  ]
    .map(chemin)
    .filter((f) => !f.startsWith("apps/pipeline/tests/"));
  const fautifs = [];
  for (const f of sources) {
    const src = readFileSync(join(RACINE, f), "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    if (EMETTEUR.test(src) && !ADMIS.has(f)) fautifs.push(f);
    if (/from ["']playwright["']/.test(src) && !/route\.continue\(\{ headers: await entetes\(/.test(src)) fautifs.push(`${f} (navigateur non signé)`);
  }
  check(`aucun autre émetteur HTTP (${sources.length} fichiers lus)${fautifs.length ? " : " + fautifs.join(", ") : ""}`, fautifs.length === 0);
  for (const [f, raison] of ADMIS) {
    if (f.endsWith("robots.mjs")) continue;
    const src = readFileSync(join(RACINE, f), "utf8");
    const cibles = [...src.matchAll(/fetch\(\s*([^,)]+)/g)].map((m) => m[1]);
    check(`exception ${f} (${raison}) : fetch direct vers ce service seulement`, cibles.length > 0 && cibles.every((c) => /anthropic|SUPABASE_URL|url\b/.test(c)));
  }
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
