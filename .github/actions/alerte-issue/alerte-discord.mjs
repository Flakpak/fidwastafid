// Alerte Discord de l'action alerte-issue (lot CRON-1).
//
// Envoi à l'ouverture (ou réouverture) d'une issue d'alerte seulement : un
// commentaire sur une issue déjà ouverte ne part pas sur Discord, sauf
// `toujours` (échec de la sauvegarde). État inconnu (étape issue en échec) :
// on envoie, jamais de silence par défaut.
//
// Tout échec d'envoi sort en code 1 : le job devient rouge. L'URL du webhook
// n'est jamais écrite dans un message.

import { pathToFileURL } from "node:url";

/** @param {{ etat: string | undefined, toujours: string | undefined }} p */
export function doitEnvoyer({ etat, toujours }) {
  return toujours === "true" || etat !== "commentee";
}

export function corpsMessage(titre, run) {
  return JSON.stringify({
    content: `⚠️ fidwastafid — ${titre}\n${run}`.slice(0, 2000),
    allowed_mentions: { parse: [] },
  });
}

/** Renvoie { code, message } ; `envoyer` a la signature de fetch. */
export async function alerter(env, envoyer) {
  if (!doitEnvoyer({ etat: env.ETAT_ISSUE, toujours: env.DISCORD_TOUJOURS })) {
    return { code: 0, message: "Issue déjà ouverte, simple commentaire : pas d'envoi Discord." };
  }
  if (!env.DISCORD_ALERTE_WEBHOOK) {
    return { code: 1, message: "::error::DISCORD_ALERTE_WEBHOOK absent : alerte Discord non envoyée." };
  }
  let reponse;
  try {
    reponse = await envoyer(env.DISCORD_ALERTE_WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: corpsMessage(env.TITRE, env.RUN),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { code: 1, message: "::error::Alerte Discord non envoyée (échec réseau)." };
  }
  return reponse.ok
    ? { code: 0, message: `Alerte Discord envoyée (HTTP ${reponse.status}).` }
    : { code: 1, message: `::error::Alerte Discord non envoyée (HTTP ${reponse.status}).` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, message } = await alerter(process.env, fetch);
  console.log(message);
  process.exitCode = code;
}
