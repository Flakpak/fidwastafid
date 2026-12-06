// ============================================================
// FIDWASTAFID — Signature des requêtes du robot, Web Bot Auth (lot BOT-1,
// CONTRAT-V1 §3, quarante-cinquième amendement)
//
// Exigences relevées dans la documentation Cloudflare
// (developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/) :
//   - algorithme Ed25519 seulement ;
//   - Signature-Agent : chaîne structurée entre guillemets, URL https du
//     répertoire de clés (pas la forme dictionnaire) ;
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

/** Empreinte JWK (RFC 7638) d'une clé publique Ed25519 : keyid de Web Bot Auth. */
export function empreinteJwk({ crv, kty, x }) {
  return createHash("sha256").update(JSON.stringify({ crv, kty, x })).digest("base64url");
}

/** « @authority » (RFC 9421 §2.2.3) : hôte en minuscules, port seulement s'il n'est pas celui du protocole. */
export function autorite(url) {
  const u = new URL(url);
  return u.host.toLowerCase();
}

/**
 * Signataire à partir du JWK privé (texte JSON). Lève si la clé est absente ou
 * invalide : c'est à l'appelant de signaler et de décider (voir robots.mjs).
 */
export function creerSignataire(jwkTexte, { maintenant = () => Date.now(), duree = DUREE_SIGNATURE_S } = {}) {
  if (!jwkTexte) throw new Error("secret WEB_BOT_AUTH_PRIVATE_KEY absent");
  if (duree > DUREE_MAX_S) throw new Error(`durée de signature ${duree} s supérieure à ${DUREE_MAX_S} s`);
  const jwk = JSON.parse(jwkTexte);
  if (jwk.kty !== "OKP" || jwk.crv !== "Ed25519" || !jwk.d) throw new Error("clé Web Bot Auth : JWK Ed25519 privé attendu");
  const cle = createPrivateKey({ key: jwk, format: "jwk" });
  const pub = createPublicKey(cle).export({ format: "jwk" });
  const keyid = empreinteJwk(pub);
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
