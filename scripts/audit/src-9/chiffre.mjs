// SCW-2 : le dépôt est public, aucune page d'enseigne n'y est lisible. Chaque corps est chiffré avant d'être écrit
// (AES-256-GCM, une clé neuve par run) ; la clé du run est chiffrée avec la clé publique de l'étude (RSA-OAEP, SHA-256).
// La clé privée reste sur le poste de Kamel.
import { constants, createCipheriv, createDecipheriv, privateDecrypt, publicEncrypt, randomBytes } from "node:crypto";

const oaep = (key) => ({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" });

export function ouvrirChiffre(clePublique) {
  const cle = randomBytes(32);
  return {
    /** Clé du run, lisible avec la seule clé privée de l'étude. */
    enveloppe: publicEncrypt(oaep(clePublique), cle).toString("base64"),
    /** Vecteur (12), étiquette (16), puis texte chiffré. */
    chiffrer(clair) {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", cle, iv);
      const corps = Buffer.concat([c.update(clair), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), corps]);
    },
  };
}
export function dechiffrer(clePrivee, enveloppe, paquet) {
  const cle = privateDecrypt(oaep(clePrivee), Buffer.from(enveloppe, "base64"));
  const d = createDecipheriv("aes-256-gcm", cle, paquet.subarray(0, 12));
  d.setAuthTag(paquet.subarray(12, 28));
  return Buffer.concat([d.update(paquet.subarray(28)), d.final()]);
}
