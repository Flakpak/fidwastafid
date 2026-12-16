/**
 * Interrupteur du fournisseur d'authentification (DATA-2a). Absent ou « supabase » : Supabase Auth, comportement
 * de la production. « local » : Better Auth sur la base locale. Toute autre valeur est une erreur de
 * configuration, jamais un repli silencieux.
 */
export type ModeAuth = "supabase" | "local";

export function modeAuth(): ModeAuth {
  const valeur = process.env.AUTH_MODE;
  if (!valeur || valeur === "supabase") return "supabase";
  if (valeur === "local") return "local";
  throw new Error("AUTH_MODE invalide : « supabase » ou « local » attendu.");
}

/**
 * Durée d'une session locale, glissante : 400 jours, plafond des navigateurs pour un cookie. Équivalent des
 * réglages Supabase mesurés le 16/12/2026 (ni durée maximale ni expiration par inactivité). Ici sans
 * dépendance Node : le middleware l'importe.
 */
export const DUREE_SESSION_LOCALE = 400 * 24 * 60 * 60;
