// Garde-fou du robot (lot BOT-1b, quarante-cinquième amendement). Aucun réseau.
// Échoue si :
//   1. l'ancien User-Agent (sans « /robot ») apparaît encore dans le dépôt ;
//   2. un workflow qui exécute du code de collecte ou d'essai ne reçoit pas
//      WEB_BOT_AUTH_PRIVATE_KEY ;
//   3. un fichier de collecte ou d'essai (apps/pipeline, scripts) envoie une
//      requête HTTP lui-même au lieu de passer par le client commun
//      (packages/robot/client.mjs, instancié par apps/pipeline/robots.mjs) ;
//   4. le site (apps/web) porte un User-Agent de navigateur ou un autre
//      User-Agent que celui du robot, ou envoie une requête par le client du
//      robot ou vers un site externe (64ᵉ amendement : le site publie la clé
//      du robot, il n'envoie aucune de ses requêtes).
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
    ["packages/robot/client.mjs", "le client commun"],
    ["apps/pipeline/extract-catalogue.mjs", "API Anthropic"],
    ["apps/pipeline/verifier-purge-storage.mjs", "Supabase Storage"],
    // DATA-4b : purger-images.mjs, dealImage.ts et dealImageStorage.ts ne font plus aucun envoi HTTP : ils passent par le module de stockage partagé (packages/ingestion/lib/stockageImages.mjs).
    // DATA-3b : le client signé de la collecte ne parle qu'à NOTRE API d'ingestion, jamais à une enseigne.
    ["apps/pipeline/_lib/controleCle.mjs", "notre répertoire de clés (REPERTOIRE_CLES)"],
    ["apps/pipeline/_lib/acces.mjs", "notre API d'ingestion (INGESTION_URL), chemin /api/v1/ingestion/ seulement"],
  ]);
  const EMETTEUR = /\bfetch\(|from ["'](undici|axios|got|node-fetch|superagent)["']|require\(["'](undici|axios|got|node-fetch|https?|node:https?)["']\)|from ["']node:https?["']|from ["']https?["']/;
  const sources = [
    ...fichiers(join(RACINE, "apps", "pipeline"), [".mjs", ".js", ".cjs", ".ts"]),
    ...fichiers(join(RACINE, "scripts"), [".mjs", ".js", ".cjs", ".ts"]),
    ...fichiers(join(RACINE, "packages", "robot"), [".mjs", ".js"]),
  ]
    .map(chemin)
    .filter((f) => !f.startsWith("apps/pipeline/tests/"));
  const fautifs = [];
  for (const f of sources) {
    const src = readFileSync(join(RACINE, f), "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    if (EMETTEUR.test(src) && !ADMIS.has(f)) fautifs.push(f);
    // 64ᵉ amendement : un navigateur n'envoie rien lui-même, tout est fait par le client commun.
    if (/from ["']playwright["']/.test(src) && (/route\.continue\(/.test(src) || !/await requeter\(/.test(src) || !/route\.fulfill\(/.test(src) || !/serviceWorkers: "block"/.test(src))) fautifs.push(`${f} (navigateur qui envoie lui-même)`);
    if (f !== "packages/robot/client.mjs" && !f.startsWith("scripts/audit/ev-audit/") && /essaiSansSignature/.test(src)) fautifs.push(`${f} (mode sans signature hors des tests)`);
  }
  check(`aucun autre émetteur HTTP (${sources.length} fichiers lus)${fautifs.length ? " : " + fautifs.join(", ") : ""}`, fautifs.length === 0);
  {
    const acces = readFileSync(join(RACINE, "apps/pipeline/_lib/acces.mjs"), "utf8");
    check(
      "acces.mjs : l'adresse visée est refusée si elle n'est pas notre API d'ingestion (INGESTION_URL + /api/v1/ingestion/)",
      /url\.startsWith\(config\.base \+ "\/api\/v1\/ingestion\/"\)/.test(acces) && (acces.match(/\bfetch\(/g) ?? []).length === 1
    );
  }
  for (const [f, raison] of ADMIS) {
    if (f === "packages/robot/client.mjs") continue;
    const src = readFileSync(join(RACINE, f), "utf8");
    const cibles = [...src.matchAll(/fetch\(\s*([^,)]+)/g)].map((m) => m[1]);
    check(`exception ${f} (${raison}) : fetch direct vers ce service seulement`, cibles.length > 0 && cibles.every((c) => /anthropic|SUPABASE_URL|^REPERTOIRE_CLES$|url\b/.test(c)));
  }
}

console.log("garde-fou — site (apps/web) : aucune requête du robot");
{
  const sansCommentaires = (src) => src.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const web = [
    ...fichiers(join(RACINE, "apps", "web", "src"), [".ts", ".tsx", ".js", ".mjs"]),
    ...fichiers(join(RACINE, "apps", "web", "scripts"), [".ts", ".tsx", ".js", ".mjs"]),
  ].map(chemin);
  const code = (f) => sansCommentaires(readFileSync(join(RACINE, f), "utf8"));

  check("site : mode sans signature jamais utilisé hors des tests (64ᵉ amendement)", web.every((f) => !/essaiSansSignature/.test(code(f))));

  // 64ᵉ amendement : le site ne prend du module partagé que la signature du répertoire de clés, jamais le client.
  const usages = web.flatMap((f) => [...code(f).matchAll(/["'`]([^"'`\n]*(?:@fidwastafid\/robot|packages\/robot)[^"'`\n]*)["'`]/g)].map((m) => `${f} : ${m[1]}`));
  check(
    `site : aucune requête par le client du robot (module partagé utilisé par : ${usages.join(", ")})`,
    usages.join() === "apps/web/src/app/.well-known/http-message-signatures-directory/route.ts : @fidwastafid/robot/web-bot-auth" &&
      web.every((f) => !/\b(creerClient|creerSignataire|requeter)\b/.test(code(f))),
  );

  // User-Agent de navigateur, où qu'il soit (site, module partagé, collecte, essai).
  const NAVIGATEUR = /Mozilla\/|Chrome\/|Safari\/|AppleWebKit/;
  const sources = [
    ...web,
    ...fichiers(join(RACINE, "packages", "robot"), [".mjs", ".js", ".ts"]).map(chemin),
    ...fichiers(join(RACINE, "apps", "pipeline"), [".mjs", ".js", ".ts"]).map(chemin).filter((f) => !f.startsWith("apps/pipeline/tests/")),
    ...fichiers(join(RACINE, "scripts"), [".mjs", ".js", ".ts"]).map(chemin),
  ];
  const navigateur = sources.filter((f) => NAVIGATEUR.test(code(f)));
  check(`aucun User-Agent de navigateur (${sources.length} fichiers lus)${navigateur.length ? " : " + navigateur.join(", ") : ""}`, navigateur.length === 0);
  // Tout en-tête User-Agent posé dans le code vaut la constante du robot.
  const autres = sources.filter((f) =>
    [...code(f).matchAll(/["']User-Agent["']\s*[:,]\s*([^,)}\n]+)/gi)].some((m) => m[1].trim() !== "USER_AGENT"),
  );
  check(`aucun autre User-Agent que celui du robot${autres.length ? " : " + autres.join(", ") : ""}`, autres.length === 0);

  // Exceptions : nos propres services, jamais un site externe. [raison, marque du service dans le fichier]
  const ADMIS_WEB = new Map([
    ["apps/web/src/app/api/v1/_lib/supabaseAdmin.ts", ["Supabase, API d'administration", /process\.env\.SUPABASE_URL/]],
    ["apps/web/src/lib/supabaseAuthClient.ts", ["Supabase Auth", /readEnv\("SUPABASE_URL"\)/]],
    ["apps/web/src/app/api/v1/_lib/discord.ts", ["Discord, webhook de nos alertes", /process\.env\.DISCORD_WEBHOOK_URL/]],
    ["apps/web/src/app/api/v1/_lib/telegram.ts", ["Telegram, notre bot de diffusion", /"https:\/\/api\.telegram\.org"/]],
    ["apps/web/src/app/api/v1/_lib/turnstile.ts", ["Cloudflare Turnstile, anti-robot de nos formulaires", /"https:\/\/challenges\.cloudflare\.com\/turnstile\//]],
  ]);
  const LIB = /from ["'](undici|axios|got|node-fetch|superagent|node:https?|https?)["']|require\(["'](undici|axios|got|node-fetch|https?|node:https?)["']\)/;
  // Appel vers notre propre API : URL relative, chaîne commençant par « / »,
  // ou fabrique urlXxx( du même fichier dont chaque `return` commence par « /api/ ».
  const RELATIF = /^\s*["'`]\//;
  const FABRIQUE = /^\s*`?\$?\{?(url[A-Z]\w*)\(/;
  const fabriqueRelative = (src, nom) => {
    const debut = src.indexOf(`function ${nom}(`);
    if (debut < 0) return false;
    const corps = src.slice(debut, src.indexOf("\n  }\n", debut));
    const retours = [...corps.matchAll(/\breturn\s+(\S+)/g)].map((m) => m[1]);
    return retours.length > 0 && retours.every((r) => /^["'`]\/api\//.test(r));
  };
  const fautifs = [];
  for (const f of web) {
    if (ADMIS_WEB.has(f)) continue;
    const src = code(f);
    const appels = [...src.matchAll(/\bfetch\(([^\n]*)/g)].map((m) => m[1]);
    const relatif = (a) => RELATIF.test(a) || (FABRIQUE.test(a) && fabriqueRelative(src, a.match(FABRIQUE)[1]));
    if (LIB.test(src) || !appels.every(relatif)) fautifs.push(f);
  }
  check(`aucune requête externe hors de nos services (${web.length} fichiers lus)${fautifs.length ? " : " + fautifs.join(", ") : ""}`, fautifs.length === 0);
  for (const [f, [raison, marque]] of ADMIS_WEB) {
    check(`exception ${f} (${raison})`, web.includes(f) && marque.test(readFileSync(join(RACINE, f), "utf8")));
  }
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
