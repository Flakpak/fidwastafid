import { readFileSync } from "node:fs";
import { alerter, corpsMessage, doitEnvoyer } from "../../../.github/actions/alerte-issue/alerte-discord.mjs";

let pass = 0;
let fail = 0;
function check(label, condition) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

console.log("alerte Discord — règle d'envoi (lot CRON-1)");
check("issue ouverte → envoi", doitEnvoyer({ etat: "ouverte", toujours: "false" }));
check("issue rouverte → envoi", doitEnvoyer({ etat: "rouverte", toujours: "false" }));
check("simple commentaire → pas d'envoi", !doitEnvoyer({ etat: "commentee", toujours: "false" }));
check("simple commentaire, db-backup (toujours) → envoi", doitEnvoyer({ etat: "commentee", toujours: "true" }));
check("état inconnu (étape issue en échec) → envoi", doitEnvoyer({ etat: "", toujours: "false" }));
check("état absent → envoi", doitEnvoyer({ etat: undefined, toujours: undefined }));

const URL_FACTICE = "https://webhook-factice.invalid/x";
const base = { ETAT_ISSUE: "ouverte", DISCORD_TOUJOURS: "false", DISCORD_ALERTE_WEBHOOK: URL_FACTICE, TITRE: "Titre", RUN: "https://run" };
const appels = [];
const repond = (status) => async (url, options) => {
  appels.push({ url, options });
  return { ok: status >= 200 && status < 300, status };
};

const ok = await alerter(base, repond(204));
check("204 → succès", ok.code === 0 && appels.length === 1 && appels[0].url === URL_FACTICE);
check("message exact", JSON.parse(appels[0].options.body).content === "⚠️ fidwastafid — Titre\nhttps://run");
check("aucune mention interprétée", JSON.parse(appels[0].options.body).allowed_mentions.parse.length === 0);

for (const status of [400, 404, 429, 500]) {
  const r = await alerter(base, repond(status));
  check(`${status} → job en échec, code cité`, r.code === 1 && r.message.startsWith("::error::") && r.message.includes(String(status)));
}
const reseau = await alerter(base, async () => {
  throw new Error(`échec vers ${URL_FACTICE}`);
});
check("échec réseau → job en échec, sans l'URL", reseau.code === 1 && !reseau.message.includes(URL_FACTICE));
const absent = await alerter({ ...base, DISCORD_ALERTE_WEBHOOK: "" }, repond(204));
check("secret absent → job en échec", absent.code === 1 && absent.message.includes("absent"));

const avant = appels.length;
const commentaire = await alerter({ ...base, ETAT_ISSUE: "commentee" }, repond(204));
check("commentaire → aucun appel, succès", commentaire.code === 0 && appels.length === avant);
check("message tronqué à 2000 caractères", JSON.parse(corpsMessage("a".repeat(3000), "u")).content.length === 2000);

// BIOU-2 : « deja_en_base » n'est pas un échec, le titre et la première phrase le disent. Les expressions sont lues dans le
// workflow et évaluées ici (==, &&, ||, format, fromJSON seulement : toute autre écriture fait échouer l'essai).
console.log("alerte de série — titre et première phrase selon la cause (BIOU-2)");
{
  const workflow = readFileSync(new URL("../../../.github/workflows/pipeline-quotidien.yml", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const etape = workflow.split("- name: Alerte — source en série d'échecs\n")[1].split("\n      - name: ")[0];
  const titre = etape.match(/^ {10}titre: "(.*)"$/m)[1];
  const corps = etape.split("          corps: |\n")[1].replace(/^ {12}/gm, "");
  const valeur = (jeton, alerte) => {
    if (jeton.startsWith("'")) return jeton.slice(1, -1).replaceAll("''", "'");
    if (jeton.startsWith("matrix.alerte.")) return alerte[jeton.slice("matrix.alerte.".length)];
    const appel = jeton.match(/^(format|fromJSON)\((.*)\)$/s);
    if (!appel) throw new Error(`expression non prévue : ${jeton}`);
    const [premier, ...autres] = decouper(appel[2], ",").map((j) => valeur(j, alerte));
    return appel[1] === "fromJSON" ? JSON.parse(premier) : premier.replace(/\{(\d+)\}/g, (_, i) => String(autres[i]));
  };
  /** Découpe hors des chaînes et des parenthèses. */
  function decouper(texte, separateur) {
    const parts = [""];
    let chaine = false;
    let niveau = 0;
    for (let i = 0; i < texte.length; i++) {
      const c = texte[i];
      if (c === "'") chaine = !chaine;
      else if (!chaine && c === "(") niveau++;
      else if (!chaine && c === ")") niveau--;
      if (!chaine && niveau === 0 && texte.startsWith(separateur, i)) {
        parts.push("");
        i += separateur.length - 1;
      } else parts[parts.length - 1] += c;
    }
    return parts.map((p) => p.trim());
  }
  const evaluer = (expression, alerte) => {
    const [si, sinon] = decouper(expression, "||");
    if (sinon === undefined) return valeur(si, alerte);
    const [condition, alors] = decouper(si, "&&");
    const [gauche, droite] = decouper(condition, "==").map((j) => valeur(j, alerte));
    return valeur(gauche === droite ? alors : sinon, alerte);
  };
  const rendre = (texte, alerte) => texte.replace(/\$\{\{ (.*?) \}\}/g, (tout, e) => (e.startsWith("github.") ? tout : String(evaluer(e, alerte))));
  const debut = (alerte) => rendre(corps, alerte).split("\n\n")[0];
  const suite = (alerte) => rendre(corps, alerte).split("\n\n").slice(1).join("\n\n");

  const lue = { source: "inwi", cause: "deja_en_base", serie: 16, seuil: 7 };
  check("deja_en_base : titre", rendre(titre, lue) === "Source inwi : aucune nouveauté depuis 16 collectes (site bien lu)");
  check("deja_en_base : première phrase", debut(lue) === "La source **inwi** a été lue normalement, mais n'a proposé aucune nouvelle offre depuis **16 collecte(s)** (seuil : 7).");
  for (const [cause, seuil] of [["injoignable", 2], ["rien_retenu", 5]]) {
    const echec = { source: "kiabi", cause, serie: 9, seuil };
    check(`${cause} : titre inchangé`, rendre(titre, echec) === `Source kiabi : 9 runs consécutifs en échec (${cause})`);
    check(`${cause} : première phrase inchangée`, debut(echec) === `La source **kiabi** enchaîne **9 run(s)**\navec la cause \`${cause}\` (seuil de cette cause : ${seuil}).`);
  }
  check("reste du corps commun à toutes les causes", suite(lue).startsWith("| | |\n|---|---|\n| Cause | `deja_en_base` — voir ") && suite(lue).replaceAll("deja_en_base", "X") === suite({ ...lue, cause: "injoignable" }).replaceAll("injoignable", "X"));
  check("label de dédoublonnage inchangé", etape.includes("label: alerte-source-${{ matrix.alerte.source }}\n"));
}

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
