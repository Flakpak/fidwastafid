/** TOTP (RFC 6238 : SHA-1, 6 chiffres, pas de 30 s), base32, chiffrement du secret et codes de secours. */
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const PERIODE = 30;

export function base32(octets: Uint8Array): string {
  let bits = 0;
  let valeur = 0;
  let sortie = "";
  for (const o of octets) {
    valeur = (valeur << 8) | o;
    bits += 8;
    while (bits >= 5) {
      sortie += BASE32[(valeur >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) sortie += BASE32[(valeur << (5 - bits)) & 31];
  return sortie;
}

export function codeTotp(secret: Uint8Array, pas: number): string {
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(pas));
  const h = createHmac("sha1", secret).update(compteur).digest();
  const d = h[h.length - 1]! & 15;
  return String((h.readUInt32BE(d) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export const pasCourant = (): number => Math.floor(Date.now() / 1000 / PERIODE);

/** Pas accepté (courant, précédent ou suivant) et strictement postérieur au dernier utilisé ; sinon null. */
export function verifierTotp(secret: Uint8Array, code: string, dernierPas: number | null): number | null {
  const courant = pasCourant();
  const saisi = Buffer.from(code);
  let accepte: number | null = null;
  // les trois pas sont toujours calculés, et comparés en temps constant
  for (const pas of [courant - 1, courant, courant + 1]) {
    const attendu = Buffer.from(codeTotp(secret, pas));
    const egal = saisi.length === attendu.length && timingSafeEqual(saisi, attendu);
    if (egal && accepte === null && (dernierPas === null || pas > dernierPas)) accepte = pas;
  }
  return accepte;
}

const cleChiffrement = (secretServeur: string) =>
  Buffer.from(hkdfSync("sha256", secretServeur, "fidwastafid", "totp-admin", 32));

export function chiffrer(clair: Uint8Array, secretServeur: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cleChiffrement(secretServeur), iv);
  const chiffre = Buffer.concat([c.update(clair), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), chiffre]).toString("base64");
}

export function dechiffrer(valeur: string, secretServeur: string): Buffer {
  const b = Buffer.from(valeur, "base64");
  const d = createDecipheriv("aes-256-gcm", cleChiffrement(secretServeur), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}

/** Sans caractères ambigus (0/O, 1/l/I). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function codesDeSecours(nombre = 10): string[] {
  const groupe = () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return Array.from({ length: nombre }, () => `${groupe()}-${groupe()}`);
}

export const empreinteCode = (code: string): string =>
  createHash("sha256").update(code.toLowerCase().replace(/[^a-z0-9]/g, "")).digest("hex");
