// ============================================================
// FIDWASTAFID — Signature des requêtes du robot, Web Bot Auth (lot BOT-1,
// CONTRAT-V1 §3, quarante-cinquième amendement)
//
// Exigences relevées dans la documentation Cloudflare
// (developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/) :
//   - algorithme Ed25519 seulement ;
//   - Signature-Agent : chaîne structurée entre guillemets, URL https du
//     répertoire de clés (pas la forme dictionnaire). Adresse complète : les
//     brouillons IETF y lisent l'URI qui mène au répertoire ; l'origine seule
//     n'est qu'un exemple (relu le 24/12/2026, BOT-2) ;
//   - composants couverts : "@authority" et "signature-agent" ;
//   - paramètres : created, expires, keyid (empreinte JWK, RFC 7638, base64url),
//     alg="ed25519", nonce, tag="web-bot-auth" ;
//   - durée courte (« une minute suffit souvent ») : ici 60 s, jamais plus de 5 min.
//
// La clé privée vient du secret WEB_BOT_AUTH_PRIVATE_KEY (JWK Ed25519) ; elle
// n'est jamais affichée ni journalisée. La signature ne sert qu'à identifier le
// robot : robots.txt, rythme et interdiction de contourner restent inchangés.
// ============================================================

import { createHash, createPrivateKey, createPublicKey, randomBytes, sign } from "node:crypto";

export const REPERTOIRE_CLES = "https://fidwastafid.com/.well-known/http-message-signatures-directory";
export const DUREE_SIGNATURE_S = 60;
export const DUREE_MAX_S = 300;
export const TAG = "web-bot-auth";
/** Répertoire de clés : autorité signée (jamais l'hôte reçu), étiquette et type de contenu. */
export const AUTORITE_REPERTOIRE = "fidwastafid.com";
export const TAG_REPERTOIRE = "http-message-signatures-directory";
export const TYPE_REPERTOIRE = "application/http-message-signatures-directory+json";

/** Empreinte JWK (RFC 7638) d'une clé publique Ed25519 : keyid de Web Bot Auth. */
export function empreinteJwk({ crv, kty, x }) {
  return createHash("sha256").update(JSON.stringify({ crv, kty, x })).digest("base64url");
}

/** « @authority » (RFC 9421 §2.2.3) : hôte en minuscules, port seulement s'il n'est pas celui du protocole. */
export function autorite(url) {
  const u = new URL(url);
  return u.host.toLowerCase();
}

/** Clé privée, clé publique calculée depuis elle et empreinte. Lève si le JWK est absent ou invalide. */
function lireCle(jwkTexte) {
  if (!jwkTexte) throw new Error("secret WEB_BOT_AUTH_PRIVATE_KEY absent");
  const jwk = JSON.parse(jwkTexte);
  if (jwk?.kty !== "OKP" || jwk.crv !== "Ed25519" || !jwk.d) throw new Error("clé Web Bot Auth : JWK Ed25519 privé attendu");
  const cle = createPrivateKey({ key: jwk, format: "jwk" });
  const { kty, crv, x } = createPublicKey(cle).export({ format: "jwk" });
  return { cle, publique: { kty, crv, x }, keyid: empreinteJwk({ kty, crv, x }) };
}

/**
 * Réponse du répertoire de clés (64ᵉ amendement) : corps et en-têtes, signés à chaque appel avec un
 * nonce neuf, pour cinq minutes, jamais mis en cache. La clé publique servie est calculée depuis la
 * clé privée. Lève si la clé est absente ou invalide.
 */
export function signerRepertoire(jwkTexte, { maintenant = () => Date.now() } = {}) {
  const { cle, publique, keyid } = lireCle(jwkTexte);
  const created = Math.floor(maintenant() / 1000);
  const params =
    `("@authority";req);alg="ed25519";keyid="${keyid}";nonce="${randomBytes(64).toString("base64")}"` +
    `;tag="${TAG_REPERTOIRE}";created=${created};expires=${created + DUREE_MAX_S}`;
  const base = `"@authority";req: ${AUTORITE_REPERTOIRE}\n"@signature-params": ${params}`;
  return {
    corps: JSON.stringify({ keys: [publique] }),
    entetes: {
      "Content-Type": TYPE_REPERTOIRE,
      "Signature-Input": `sig1=${params}`,
      Signature: `sig1=:${sign(null, Buffer.from(base, "utf8"), cle).toString("base64")}:`,
      "Cache-Control": "no-store",
    },
  };
}

/**
 * Signataire à partir du JWK privé (texte JSON). Lève si la clé est absente ou
 * invalide : c'est à l'appelant de signaler et de décider (voir client.mjs).
 */
export function creerSignataire(jwkTexte, { maintenant = () => Date.now(), duree = DUREE_SIGNATURE_S } = {}) {
  if (duree > DUREE_MAX_S) throw new Error(`durée de signature ${duree} s supérieure à ${DUREE_MAX_S} s`);
  const { cle, keyid } = lireCle(jwkTexte);
  const signatureAgent = `"${REPERTOIRE_CLES}"`;

  /** En-têtes Signature-Agent, Signature-Input et Signature pour une requête vers `url`. */
  function entetes(url) {
    const created = Math.floor(maintenant() / 1000);
    const expires = created + duree;
    const nonce = randomBytes(64).toString("base64");
    const params =
      `("@authority" "signature-agent");created=${created};keyid="${keyid}";alg="ed25519"` +
      `;expires=${expires};nonce="${nonce}";tag="${TAG}"`;
    const base = `"@authority": ${autorite(url)}\n"signature-agent": ${signatureAgent}\n"@signature-params": ${params}`;
    const signature = sign(null, Buffer.from(base, "utf8"), cle).toString("base64");
    return {
      "Signature-Agent": signatureAgent,
      "Signature-Input": `sig1=${params}`,
      Signature: `sig1=:${signature}:`,
    };
  }

  return { keyid, entetes };
}
