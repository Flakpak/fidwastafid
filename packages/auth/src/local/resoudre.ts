import { query } from "@fidwastafid/db";
import { authUserSchema, type AuthUser } from "@fidwastafid/schemas";
import { serveurAuth } from "./serveur.js";
import { creerProfil, type LigneProfil } from "./profil.js";

/** Mode local : jeton de session (cookie fid_session ou Bearer) vérifié par Better Auth, profil lu en base. */
export async function resoudreLocal(token: string, sql: string): Promise<AuthUser | null> {
  const session = await serveurAuth().api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
  if (!session) return null;
  const { id, name } = session.user;
  const rows = await query<LigneProfil & { is_admin: boolean }>(sql, [id]);
  const row = rows[0] ?? { ...(await creerProfil(query, id, name)), is_admin: false };
  return authUserSchema.parse({ id, publicId: row.public_id, pseudo: row.pseudo, isAdmin: row.is_admin });
}
