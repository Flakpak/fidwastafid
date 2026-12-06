/**
 * Type réel d'une image par ses premiers octets (magic bytes), jamais par le
 * Content-Type déclaré (en-tête HTTP, extension, type MIME du navigateur),
 * arbitrairement falsifiable. Source unique, partagée par l'upload admin
 * (apps/web, _lib/dealImage.ts) et le pipeline (apps/pipeline/images.mjs) :
 * CONTRAT-V1 §3, quarante-troisième amendement.
 *
 * JPEG : FF D8 FF ; PNG : 89 50 4E 47 0D 0A 1A 0A ; WebP : « RIFF » puis
 * « WEBP » aux octets 8 à 11.
 */
export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ascii = (bytes: Uint8Array, debut: number, fin: number) => String.fromCharCode(...bytes.subarray(debut, fin));

export function sniffImageMime(bytes: Uint8Array): ImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 8 && PNG.every((octet, i) => bytes[i] === octet)) {
    return "image/png";
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}
