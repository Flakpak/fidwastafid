import { creerClient, type Client } from "@fidwastafid/robot";
import { envoiPublic } from "./ssrf.js";

/**
 * Client du robot côté site (lot BOT-1b, CONTRAT-V1 §3, 45ᵉ amendement) : le
 * même client que le pipeline (packages/robot/client.mjs), jamais une copie —
 * User-Agent du robot, robots.txt lu avant toute requête et à chaque saut de
 * redirection, une seconde au moins entre deux requêtes vers un même site,
 * aucun contournement. Chaque envoi passe par `envoiPublic` (garde SSRF).
 *
 * Pas de signature Web Bot Auth pour l'instant : aucune clé sur Vercel
 * (`cleSignature` non fourni, donc ni signature ni incident). La signature côté
 * site est le lot BOT-1c (clé ajoutée sur Vercel par Kamel).
 *
 * Une instance par processus, pour que le délai par site vaille d'une requête
 * d'admin à l'autre ; renouvelée toutes les 15 min pour relire robots.txt.
 */
const DUREE_CLIENT_MS = 15 * 60_000;

let courant: { client: Client; depuis: number } | null = null;

export function clientRobot(maintenant: number = Date.now()): Client {
  if (!courant || maintenant - courant.depuis > DUREE_CLIENT_MS) {
    courant = { client: creerClient({ envoyer: (url, init) => envoiPublic(url, init) }), depuis: maintenant };
  }
  return courant.client;
}
