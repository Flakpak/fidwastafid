// ============================================================
// FIDWASTAFID — Première étape de toute collecte (lot BOT-2, 64ᵉ amendement)
// Usage : node controler-cle-robot.mjs
//
// Vérifie que la clé du robot est publiée sur fidwastafid.com et écrit le résultat dans
// RUNNER_TEMP. Tant qu'il n'est pas « ok », le client commun n'envoie rien (arretCollecte,
// robots.mjs). Échec : alerte Discord et code 1.
//
// Prérequis : RUNNER_TEMP, WEB_BOT_AUTH_PRIVATE_KEY (jamais affichée), DISCORD_ALERTE_WEBHOOK, RUN_URL.
// ============================================================

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { controlerCle } from "./_lib/controleCle.mjs";
import { envoyerAlerte } from "./_lib/verifierDisparus.mjs";
import { fichierControleCle } from "./robots.mjs";

const { RUNNER_TEMP, WEB_BOT_AUTH_PRIVATE_KEY, DISCORD_ALERTE_WEBHOOK, RUN_URL } = process.env;
if (!RUNNER_TEMP) {
  console.error("Erreur : RUNNER_TEMP absent, résultat du contrôle impossible à écrire.");
  process.exit(1);
}

const r = await controlerCle({ cle: WEB_BOT_AUTH_PRIVATE_KEY });
const fichier = fichierControleCle(RUNNER_TEMP);
mkdirSync(dirname(fichier), { recursive: true });
writeFileSync(fichier, JSON.stringify(r));

if (r.ok) {
  console.log(`✅ Clé du robot publiée sur fidwastafid.com (empreinte ${r.keyid}).`);
} else {
  process.exitCode = 1;
  console.error(`::error::contrôle de la clé du robot : ${r.motif}. Aucune requête vers une enseigne.`);
  try {
    await envoyerAlerte(["🚨 fidwastafid — collecte ARRÊTÉE avant toute requête vers une enseigne : " + r.motif, RUN_URL].filter(Boolean).join("\n"), DISCORD_ALERTE_WEBHOOK);
  } catch (err) {
    console.error(`::error::${err.message}`);
  }
}
