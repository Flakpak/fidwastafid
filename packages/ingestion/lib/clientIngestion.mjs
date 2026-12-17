// ============================================================
// FIDWASTAFID — Client signé de l'API d'ingestion (lot DATA-3a ; repris par DATA-3b côté collecte)
//
// Un appel = jeton (Authorization), horodatage, nonce à usage unique et signature HMAC-SHA256 de la
// méthode, du chemin avec paramètres, de l'horodatage, du nonce et de l'empreinte du corps brut.
// ============================================================

import { randomBytes } from "node:crypto";
import { signer } from "./signature.mjs";

/**
 * @param {{ base: string, jeton: string, cle: string, fetch?: typeof fetch, maintenantS?: () => number }} config
 */
export function creerClientIngestion({ base, jeton, cle, fetch: envoyer = fetch, maintenantS = () => Math.floor(Date.now() / 1000) }) {
  /**
   * @param {string} methode
   * @param {string} chemin chemin et paramètres, sous /api/v1/ingestion
   * @param {Buffer | string | object | null} corps objet → JSON ; Buffer → octets tels quels
   * @param {{ contentType?: string, entetes?: Record<string, string> }} options
   */
  async function appeler(methode, chemin, corps = null, { contentType, entetes = {} } = {}) {
    const octets = corps === null ? Buffer.alloc(0) : Buffer.isBuffer(corps) ? corps : Buffer.from(typeof corps === "string" ? corps : JSON.stringify(corps));
    const horodatage = String(maintenantS());
    const nonce = randomBytes(18).toString("base64url");
    const signature = signer(cle, { methode, chemin, horodatage, nonce, corps: octets });
    const reponse = await envoyer(base + chemin, {
      method: methode,
      headers: {
        Authorization: `Bearer ${jeton}`,
        "X-FWS-Horodatage": horodatage,
        "X-FWS-Nonce": nonce,
        "X-FWS-Signature": signature,
        ...(octets.length > 0 ? { "Content-Type": contentType ?? "application/json" } : {}),
        ...entetes,
      },
      ...(octets.length > 0 ? { body: octets } : {}),
    });
    const texte = await reponse.text();
    let json = null;
    try {
      json = JSON.parse(texte);
    } catch {
      /* corps non JSON */
    }
    return { status: reponse.status, json, texte, retryAfter: reponse.headers?.get?.("retry-after") ?? null };
  }
  return { appeler };
}
