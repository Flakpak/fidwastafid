import { creerClient, type Client } from "@fidwastafid/robot";
import { envoiPublic } from "./ssrf.js";

/**
 * Client du robot côté site (lots BOT-1b et BOT-2, CONTRAT-V1 §3, 45ᵉ et 64ᵉ
 * amendements) : le même client que le pipeline (packages/robot/client.mjs),
 * jamais une copie — robots.txt lu avant toute requête et à chaque saut de
 * redirection, une seconde au moins entre deux requêtes vers un même site,
 * arrêt au premier refus, aucun contournement. Chaque envoi passe par
 * `envoiPublic` (garde SSRF).
 *
 * Signé avec la clé du site (WEB_BOT_AUTH_PRIVATE_KEY, celle du répertoire de
 * clés). Clé absente ou invalide : SignatureImpossible, rien n'est envoyé.
 *
 * Une instance par processus, gardée un jour : le délai par site et les sites
 * qui ont refusé le robot valent d'une requête d'admin à l'autre.
 */
const DUREE_CLIENT_MS = 24 * 60 * 60_000;
/** Une requête d'admin n'attend pas : un site qui demande une pause est laissé. */
export const BUDGET_CLIENT_MS = 5_000;

let courant: { client: Client; depuis: number } | null = null;

export function clientRobot(maintenant: number = Date.now()): Client {
  if (!courant || maintenant - courant.depuis > DUREE_CLIENT_MS) {
    courant = {
      client: creerClient({
        envoyer: (url, init) => envoiPublic(url, init),
        cleSignature: process.env.WEB_BOT_AUTH_PRIVATE_KEY,
        budgetMs: BUDGET_CLIENT_MS,
      }),
      depuis: maintenant,
    };
  }
  return courant.client;
}
