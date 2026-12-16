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
