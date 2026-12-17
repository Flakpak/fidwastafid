// ============================================================
// FIDWASTAFID — Signature des appels d'ingestion (lot DATA-3a, amendement 57)
//
// Chaque appel porte : Authorization: Bearer <jeton>, X-FWS-Horodatage (secondes UNIX),
// X-FWS-Nonce (usage unique) et X-FWS-Signature = HMAC-SHA256 hexadécimal, avec la clé de
// signature, de la chaîne : méthode, chemin avec paramètres, horodatage, nonce, SHA-256 du
// corps brut, séparés par un saut de ligne. Même code côté serveur et côté collecte (DATA-3b).
// ============================================================

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Écart d'horloge toléré entre la collecte et le serveur. */
export const TOLERANCE_HORLOGE_S = 300;

export const sha256Hex = (octets) => createHash("sha256").update(octets).digest("hex");

/** Empreinte stockée en base à la place du jeton. */
export const empreinteJeton = (jeton) => sha256Hex(jeton);

/** Chaîne signée. `chemin` : chemin ET paramètres (ex. « /api/v1/ingestion/deals/ab/image?run=12 »). */
export function chaineASigner({ methode, chemin, horodatage, nonce, corps }) {
  return [String(methode).toUpperCase(), chemin, String(horodatage), nonce, sha256Hex(corps ?? Buffer.alloc(0))].join("\n");
}

export const signer = (cle, params) => createHmac("sha256", cle).update(chaineASigner(params)).digest("hex");

/** Comparaison en temps constant de deux chaînes de longueurs quelconques. */
export function egalTempsConstant(a, b) {
  const ha = createHash("sha256").update(String(a)).digest();
  const hb = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(ha, hb) && String(a).length === String(b).length;
}

export const verifierSignature = (cle, params, recue) => egalTempsConstant(signer(cle, params), recue);

/** Horodatage dans la tolérance ? (`maintenantS` : secondes UNIX, injectable pour les essais) */
export function horodatageAcceptable(horodatage, maintenantS = Math.floor(Date.now() / 1000)) {
  if (!/^\d{9,12}$/.test(String(horodatage))) return false;
  return Math.abs(maintenantS - Number(horodatage)) <= TOLERANCE_HORLOGE_S;
}
