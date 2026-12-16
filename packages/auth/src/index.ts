import type { AuthUser } from "@fidwastafid/schemas";
import { extractSessionToken } from "./token.js";
import { resolveAuthUser } from "./resolveUser.js";
import { assertUser, assertAdmin } from "./guards.js";
import { modeAuth } from "./mode.js";
import { AuthError } from "@fidwastafid/schemas";

export type { AuthUser } from "@fidwastafid/schemas";
export { AuthError } from "@fidwastafid/schemas";
/** Nom du cookie de session — pour que le web (connexion/déconnexion) et ce module s'accordent sans dupliquer la chaîne. */
export { SESSION_COOKIE_NAME } from "./token.js";

/**
 * Interface figée — CONTRAT-V1 §5. Rien d'autre ne sort du module (pas de
 * hasVoted(), pas de profil étendu) et il n'est appelé que depuis /api/v1,
 * jamais directement par un composant web ou le pipeline.
 */

export async function getCurrentUser(request: Request): Promise<AuthUser | null> {
  const token = extractSessionToken(request);
  if (!token) return null;
  return resolveAuthUser(token);
}

export async function requireUser(request: Request): Promise<AuthUser> {
  return assertUser(await getCurrentUser(request));
}

/** Mode local : en plus de la table admins, une session admin validée par TOTP (8 h). */
export async function requireAdmin(request: Request): Promise<AuthUser> {
  const user = assertAdmin(await getCurrentUser(request));
  if (modeAuth() === "local") {
    const { sessionAdminOuverte } = await import("./local/admin.js");
    const token = extractSessionToken(request);
    if (!token || !(await sessionAdminOuverte(token))) throw new AuthError("FORBIDDEN");
  }
  return user;
}
