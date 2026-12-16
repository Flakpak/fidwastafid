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
 * Durée d'une session locale de membre, glissante : 30 jours, repoussée à la visite, au plus une fois par jour
 * (décision de Kamel du 16/12/2026 ; la session admin de 8 h avec TOTP est prévue en DATA-2b). Ici sans
 * dépendance Node : le middleware l'importe.
 */
export const DUREE_SESSION_LOCALE = 30 * 24 * 60 * 60;
