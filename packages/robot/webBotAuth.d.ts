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
