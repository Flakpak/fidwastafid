// Types de la signature Web Bot Auth (webBotAuth.mjs).

export const REPERTOIRE_CLES: string;
export const DUREE_SIGNATURE_S: number;
export const DUREE_MAX_S: number;
export const TAG: string;
export function empreinteJwk(jwk: { crv?: string; kty?: string; x?: string }): string;
export function autorite(url: string): string;
export function creerSignataire(
  jwkTexte: string,
  options?: { maintenant?: () => number; duree?: number }
): { keyid: string; entetes: (url: string) => Record<string, string> };
export const AUTORITE_REPERTOIRE: "fidwastafid.com";
export const TAG_REPERTOIRE: string;
export const TYPE_REPERTOIRE: string;
/** Corps et en-têtes du répertoire de clés, signés à l'instant de l'appel pour cinq minutes. */
export function signerRepertoire(
  jwkTexte: string | undefined,
  options?: { maintenant?: () => number }
): { corps: string; entetes: Record<string, string> };
