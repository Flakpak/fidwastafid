import repertoire from "./repertoire.json";

export const runtime = "nodejs";
export const dynamic = "force-static";

/**
 * Répertoire de clés du robot (CONTRAT-V1 §3, quarante-cinquième amendement,
 * lot BOT-1) — Web Bot Auth, documentation Cloudflare
 * (developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/).
 *
 * - JWK Set : seulement kty, crv et x (jamais d) ;
 * - type de contenu `application/http-message-signatures-directory+json` ;
 * - réponse signée par la clé publiée (tag « http-message-signatures-directory »,
 *   composant `"@authority";req` = fidwastafid.com).
 *
 * La signature ne couvre que l'autorité et ses paramètres, rien qui dépende de
 * la requête : elle est calculée une fois à la création de la clé (valable un
 * an, voir `expires`), hors du site, pour que la clé privée n'existe que dans
 * le secret GitHub WEB_BOT_AUTH_PRIVATE_KEY. Un test échoue 30 jours
 * avant l'échéance (apps/web/tests/repertoireCles.ts).
 */
export function GET() {
  return new Response(JSON.stringify({ keys: repertoire.keys }), {
    headers: {
      "Content-Type": "application/http-message-signatures-directory+json",
      "Signature-Input": repertoire.signature_input,
      Signature: repertoire.signature,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
