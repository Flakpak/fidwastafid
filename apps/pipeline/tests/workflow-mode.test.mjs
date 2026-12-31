// APRES-BASCULE-1 — le workflow quotidien exige INGESTION_MODE = « api » : sinon il s'arrête avant toute requête et prévient
// Discord ; il ne reçoit plus aucun secret Supabase. Texte du workflow et script d'arrêt (curl simulé) : aucun réseau.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let pass = 0;
let fail = 0;
const check = (label, ok, detail) => {
  if (ok) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`, detail ?? "");
  }
};

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const texte = readFileSync(join(racine, ".github", "workflows", "pipeline-quotidien.yml"), "utf8");
const sansCommentaires = texte.replace(/^\s*#.*$/gm, "");
const env = sansCommentaires.split(/^env:\n/m)[1].split(/^\S/m)[0];
const ligne = (nom) => env.split("\n").find((l) => l.trim().startsWith(`${nom}:`))?.split(`${nom}:`)[1].trim();

// ───── 1. ce que reçoit le workflow
check("INGESTION_MODE lu tel quel, sans valeur par défaut", ligne("INGESTION_MODE") === "${{ vars.INGESTION_MODE }}");
for (const [nom, source] of [
  ["INGESTION_URL", "vars.INGESTION_URL"],
  ["INGESTION_JETON", "secrets.INGESTION_JETON"],
  ["INGESTION_CLE_SIGNATURE", "secrets.INGESTION_CLE_SIGNATURE"],
]) {
  check(`${nom} : ${source}`, ligne(nom) === `\${{ ${source} }}`);
}
check("aucun secret Supabase ni DATABASE_URL dans tout le workflow", !/SUPABASE|DATABASE_URL/.test(sansCommentaires));
check("plus aucune valeur par défaut « base »", !/'base'|"base"/.test(sansCommentaires));
check("plus de surveillance de db-backup (désactivé) ni de reste (seuil_heures, alerte-backup)", !/surveillance-backup|seuil_heures|alerte-backup|db-backup/.test(sansCommentaires));

// ───── 2. arrêt avant toute requête : première étape du premier job, et aucun autre job sans mode « api »
const jobs = Object.fromEntries(
  sansCommentaires.split(/^jobs:\n/m)[1].split(/^(?= {2}[a-z][a-z-]*:\s*$)/m).filter((t) => /^ {2}[a-z]/.test(t)).map((t) => [t.match(/^ {2}([a-z-]+):/)[1], t]),
);
const etapesVerrou = jobs.verrou.split(/^ {6}- /m).slice(1);
check("jobs du workflow : verrou, pipeline, nouvelles-enseignes, skechers, rattrapage, second-rattrapage, message-fin, verification-disparus, verification-sources, alerte-sources", Object.keys(jobs).join() === "verrou,pipeline,nouvelles-enseignes,skechers,rattrapage,second-rattrapage,message-fin,verification-disparus,verification-sources,alerte-sources", Object.keys(jobs));
check("verrou : seul job sans « needs », le contrôle du mode suit immédiatement l'extraction du dépôt", !/needs:/.test(jobs.verrou) && /^uses: actions\/checkout/.test(etapesVerrou[0]) && /exiger-mode-api\.sh/.test(etapesVerrou[1]) && !/continue-on-error|\n {8}if:/.test(etapesVerrou[1]));
check("verrou : « executer » vaut « non » dès que le contrôle du mode échoue", jobs.verrou.includes("executer: ${{ steps.mode.outputs.executer || steps.verrou.outputs.executer }}"));
for (const nom of ["pipeline", "nouvelles-enseignes", "skechers", "rattrapage", "second-rattrapage", "message-fin", "verification-disparus", "verification-sources"]) {
  const si = jobs[nom].match(/^ {4}if: (.*)$/m)?.[1] ?? "";
  check(`${nom} : ne démarre que si le mode est « api » et si le verrou ne dit pas « non »`, si.includes("vars.INGESTION_MODE == 'api' &&") && si.includes("needs.verrou.outputs.executer != 'non'"));
}
check("alerte-sources : dépend de verification-sources réussi", /needs: verification-sources/.test(jobs["alerte-sources"]) && /verification-sources\.result == 'success'/.test(jobs["alerte-sources"]));

// SOLDES-2 : le temps des accueils est plafonné dans chaque job qui lit des sources, rattrapage compris, dont la limite est dite ici.
for (const [nom, limite, secondes] of [["pipeline", 85, 180], ["nouvelles-enseignes", 45, 60], ["skechers", 20, 90], ["rattrapage", 25, 60], ["second-rattrapage", 25, 60]]) {
  check(`${nom} : ${secondes} s d'accueils au plus, limite de ${limite} min`, new RegExp(`^ {4}timeout-minutes: ${limite}$`, "m").test(jobs[nom]) && (jobs[nom].match(/^ {6}ACCUEILS_MAX_S: "(\d+)"$/m) ?? [])[1] === String(secondes) && jobs[nom].match(/^ {4}env:$/gm).length === 1);
}

check("l'alerte « coupée avant la fin » donne la vraie limite des nouvelles enseignes", texte.includes("(limite : 45 minutes)"));

// ───── 3. le script lui-même (curl simulé : rien ne sort de la machine)
{
  const dossier = mkdtempSync(join(tmpdir(), "mode-api-"));
  const p = (n) => join(dossier, n).replaceAll("\\", "/");
  writeFileSync(p("curl"), '#!/usr/bin/env bash\n{ echo "ARGS $*"; cat; } >> "$JOURNAL_CURL"\nprintf "%s" "${CODE_CURL:-204}"\n[ "${CODE_CURL:-204}" != "000" ]\n', { mode: 0o755 });
  const lancer = (mode, plus = {}) => {
    for (const n of ["sortie", "curl.log"]) writeFileSync(p(n), "");
    const env = { ...process.env, GITHUB_OUTPUT: p("sortie"), JOURNAL_CURL: p("curl.log"), FAUX: dossier, WEBHOOK: "https://discord.invalide/SENTINELLE", ...plus };
    delete env.INGESTION_MODE;
    if (mode !== undefined) env.INGESTION_MODE = mode;
    const r = spawnSync("bash", ["-c", 'PATH="$(cd "$FAUX" && pwd):$PATH"; exec bash .github/scripts/exiger-mode-api.sh'], { cwd: racine, env, encoding: "utf8" });
    return { code: r.status, texte: r.stdout + r.stderr, sortie: readFileSync(p("sortie"), "utf8"), curl: readFileSync(p("curl.log"), "utf8") };
  };
  const bon = lancer("api");
  check("« api » : code 0, aucune sortie « executer », aucune alerte", bon.code === 0 && bon.sortie === "" && bon.curl === "", bon);
  for (const [nom, mode, mot] of [["absente", undefined, "absente"], ["vide", "", "absente"], ["« base »", "base", "« base »"], ["« API » (majuscules)", "API", "inconnue"], ["« api » suivi d'un espace", "api ", "inconnue"], ["inconnue", "xyz-SECRETE", "inconnue"]]) {
    const r = lancer(mode);
    check(`${nom} : arrêt (code 1), executer=non, message clair, une alerte Discord`, r.code === 1 && r.sortie === "executer=non\n" && r.texte.includes(`INGESTION_MODE est ${mot} : « api » exigé`) && (r.curl.match(/^ARGS /gm) ?? []).length === 1 && r.curl.includes(`INGESTION_MODE est ${mot}`), r);
    check(`${nom} : ni l'adresse du webhook dans les arguments ou le journal, ni la valeur reçue`, !/^ARGS .*SENTINELLE/m.test(r.curl) && !r.texte.includes("SENTINELLE") && !/SECRETE/.test(r.texte + r.curl));
  }
  const muet = lancer("base", { CODE_CURL: "000" });
  check("Discord injoignable : arrêt quand même, échec d'envoi signalé", muet.code === 1 && muet.sortie === "executer=non\n" && muet.texte.includes("alerte Discord non envoyée"), muet);
  rmSync(dossier, { recursive: true, force: true });
}

// ───── 4. inchangé
check("aucune étape ne redonne les secrets Supabase ou d'ingestion", !/^[ \t]{6,}(DATABASE_URL|SUPABASE_URL|SUPABASE_SECRET_KEY|INGESTION_[A-Z_]+):/m.test(sansCommentaires));
check("délai du job pipeline : 85 minutes", /^ {4}timeout-minutes: 85$/m.test(jobs.pipeline));
check("version de Node inchangée : 22", (sansCommentaires.match(/node-version: 22/g) ?? []).length >= 3 && !/node-version: 24/.test(sansCommentaires));
check("les secrets de la collecte (clé du robot, webhook Discord) restent donnés", /WEB_BOT_AUTH_PRIVATE_KEY: \$\{\{ secrets\.WEB_BOT_AUTH_PRIVATE_KEY \}\}/.test(env) && /DISCORD_ALERTE_WEBHOOK/.test(sansCommentaires));
check("l'alerte « coupée avant la fin » donne la vraie limite des nouvelles enseignes", texte.includes("(limite : 45 minutes)"));

console.log(`\n${pass} ok, ${fail} échec(s)`);
process.exit(fail ? 1 : 0);
