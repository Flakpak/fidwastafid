// DATA-3b — le workflow quotidien lit INGESTION_MODE (« base » si la variable est absente) et n'expose à chaque mode
// que ses propres secrets. Texte du workflow seulement : aucun réseau.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let pass = 0;
let fail = 0;
const check = (label, ok) => {
  if (ok) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
};

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const texte = readFileSync(join(racine, ".github", "workflows", "pipeline-quotidien.yml"), "utf8");
const sansCommentaires = texte.replace(/^\s*#.*$/gm, "");
const env = sansCommentaires.split(/^env:\n/m)[1].split(/^\S/m)[0];
const ligne = (nom) => env.split("\n").find((l) => l.trim().startsWith(`${nom}:`))?.split(`${nom}:`)[1].trim();
const API = "(vars.INGESTION_MODE || 'base') == 'api'";
const PAS_API = "(vars.INGESTION_MODE || 'base') != 'api'";

check("INGESTION_MODE lu depuis vars.INGESTION_MODE, « base » si absente", ligne("INGESTION_MODE") === "${{ vars.INGESTION_MODE || 'base' }}");
for (const [nom, source] of [
  ["DATABASE_URL", "secrets.SUPABASE_DB_URL"],
  ["SUPABASE_URL", "secrets.SUPABASE_URL"],
  ["SUPABASE_SECRET_KEY", "secrets.SUPABASE_SECRET_KEY"],
]) {
  check(`${nom} : vide en mode « api », ${source} sinon`, ligne(nom) === `\${{ ${PAS_API} && ${source} || '' }}`);
}
for (const [nom, source] of [
  ["INGESTION_URL", "vars.INGESTION_URL"],
  ["INGESTION_JETON", "secrets.INGESTION_JETON"],
  ["INGESTION_CLE_SIGNATURE", "secrets.INGESTION_CLE_SIGNATURE"],
]) {
  check(`${nom} : ${source} en mode « api » seulement, vide sinon`, ligne(nom) === `\${{ ${API} && ${source} || '' }}`);
}
check("aucune étape ne redonne les secrets Supabase ou d'ingestion", !/^[ \t]{6,}(DATABASE_URL|SUPABASE_URL|SUPABASE_SECRET_KEY|INGESTION_[A-Z_]+):/m.test(sansCommentaires));
check("délai du job pipeline inchangé : 45 minutes", /timeout-minutes: 45/.test(sansCommentaires));
check("version de Node inchangée : 22", (sansCommentaires.match(/node-version: 22/g) ?? []).length >= 3 && !/node-version: 24/.test(sansCommentaires));
check("les secrets de la collecte (clé du robot, webhook Discord) restent donnés dans les deux modes", /WEB_BOT_AUTH_PRIVATE_KEY: \$\{\{ secrets\.WEB_BOT_AUTH_PRIVATE_KEY \}\}/.test(env) && /DISCORD_ALERTE_WEBHOOK/.test(sansCommentaires));

console.log(`\n${pass} ok, ${fail} échec(s)`);
process.exit(fail ? 1 : 0);
