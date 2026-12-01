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

console.log(`\n${pass} passés, ${fail} échoués`);
if (fail > 0) process.exit(1);
