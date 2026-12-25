import { signerRepertoire } from "@fidwastafid/robot/web-bot-auth";
import repertoire from "./repertoire.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Répertoire de clés du robot (CONTRAT-V1 §3, 45ᵉ et 64ᵉ amendements, lots
 * BOT-1 et BOT-2) — Web Bot Auth, documentation Cloudflare
 * (developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/).
 *
 * Signé à CHAQUE requête avec WEB_BOT_AUTH_PRIVATE_KEY (secret du serveur, dans
 * app-env, jamais journalisé) : created = maintenant, cinq minutes, nonce neuf,
 * jamais en cache. L'autorité signée est toujours fidwastafid.com, jamais
 * l'hôte reçu ; la clé publique servie est calculée depuis la clé privée.
 *
 * Transition : secret absent → ancienne réponse statique (repertoire.json,
 * signée à la création de la première clé), avec un avertissement au journal.
 * Secret présent mais invalide → 503, jamais l'ancienne réponse.
 */
export function GET() {
  const cle = process.env.WEB_BOT_AUTH_PRIVATE_KEY;
  if (cle === undefined) {
    console.warn("répertoire de clés du robot : WEB_BOT_AUTH_PRIVATE_KEY absent, ancienne réponse statique servie");
    return new Response(JSON.stringify({ keys: repertoire.keys }), {
      headers: {
        "Content-Type": "application/http-message-signatures-directory+json",
        "Signature-Input": repertoire.signature_input,
        Signature: repertoire.signature,
        "Cache-Control": "no-store",
      },
    });
  }
  try {
    const { corps, entetes } = signerRepertoire(cle);
    return new Response(corps, { headers: entetes });
  } catch {
    // Cause non détaillée : le message d'une erreur de lecture peut citer la clé.
    console.error("répertoire de clés du robot : WEB_BOT_AUTH_PRIVATE_KEY invalide, réponse 503");
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
