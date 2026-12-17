// ============================================================
// FIDWASTAFID — Contrôle quotidien des sources retirées (lot CONF-1b, 51ᵉ amendement)
// Usage : node controler-sources-retirees.mjs   (étape isolée du pipeline quotidien)
//
// Pour chaque source de _lib/sourcesRetirees.mjs : robots.txt puis une seule page de référence
// (deux requêtes au plus, client signé du robot), état mémorisé dans public.sources_retirees_etat.
// Un message Discord, uniquement au passage d'« inaccessible » à « accessible ». Ne réactive rien.
//
// Une source qui échoue n'arrête pas les autres. Code 1 si la base ou Discord échoue (l'étape est
// en continue-on-error : aucun autre travail n'est touché). Si le message ne part pas, l'état
// « inaccessible » est conservé : l'alerte est retentée le lendemain, jamais perdue.
// ============================================================

import { pathToFileURL } from "node:url";
import { controlerSource } from "./_lib/controleSourcesRetirees.mjs";
import { ecrireEtatSourceRetiree, lireEtatSourceRetiree } from "@fidwastafid/ingestion/lib/lectures.mjs";
import { SOURCES_RETIREES } from "./_lib/sourcesRetirees.mjs";
import { envoyerAlerte } from "./_lib/verifierDisparus.mjs";
import { requeter } from "./robots.mjs";
import { demarrer } from "./_lib/acces.mjs";
import { ecrireEtatSourceRetiree as ecrireEtatApi, lireEtatSourceRetiree as lireEtatApi } from "./_lib/collecteApi.mjs";
import { parseProduits } from "./scraper-bestmark.mjs";
import { pageEstDecathlon, parseListing } from "./scraper-decathlon.mjs";

/** Nombre de produits que le scraper de la source reconnaît dans la réponse. */
export const RECONNAISSANCE = {
  bestmark: (texte) => parseProduits(JSON.parse(texte)).releves.length,
  decathlon: (texte) => (pageEstDecathlon(texte) ? parseListing(texte).releves.length : 0),
};

async function main() {
  const { DISCORD_ALERTE_WEBHOOK } = process.env;
  const acces = demarrer();
  acces.exigerBase();
  let client = null;
  let lireEtat;
  let ecrireEtat;
  let echecs = 0;
  try {
    if (acces.mode === "api") {
      const api = acces.api();
      lireEtat = (source) => lireEtatApi(api, source);
      ecrireEtat = (source, etat) => ecrireEtatApi(api, source, etat);
    } else {
      client = await acces.ouvrirBase();
      lireEtat = (source) => lireEtatSourceRetiree(client, source);
      ecrireEtat = (source, etat) => ecrireEtatSourceRetiree(client, source, etat);
    }
    for (const def of SOURCES_RETIREES) {
      try {
        const reconnaitre = RECONNAISSANCE[def.source];
        if (!reconnaitre) throw new Error(`aucun lecteur de produits pour « ${def.source} » (RECONNAISSANCE)`);
        const { courant, decision } = await controlerSource(def, {
          requeter,
          reconnaitre,
          lireEtat,
          ecrireEtat,
          alerter: (message) => envoyerAlerte(message, DISCORD_ALERTE_WEBHOOK),
        });
        console.log(`${def.source} : ${courant.accessible ? "accessible" : "inaccessible"} (${courant.detail})${decision.alerter ? " — retour signalé" : ""}`);
      } catch (err) {
        echecs++;
        console.error(`::error::contrôle de ${def.source} en échec : ${err.message}`);
      }
    }
  } catch (err) {
    echecs++;
    console.error(`::error::contrôle des sources retirées : ${err.message}`);
  } finally {
    await client?.end().catch(() => {});
  }
  if (echecs > 0) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
