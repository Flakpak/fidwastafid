/**
 * Opérations de compte du web (inscription, confirmation, connexion, déconnexion) en mode local. Sous-chemin
 * distinct : l'interface figée du module (CONTRAT-V1 §5, index.ts) ne change pas. En mode « supabase », le web
 * appelle Supabase directement et n'entre jamais ici.
 */
import { query, getPoolAuth } from "@fidwastafid/db";
import { serveurAuth, envois } from "./local/serveur.js";
import { DUREE_SESSION_LOCALE } from "./mode.js";

export interface SessionLocale {
  token: string;
  expiresIn: number;
}

export async function connecter(email: string, password: string): Promise<SessionLocale | null> {
  try {
    const { token } = await serveurAuth().api.signInEmail({ body: { email, password } });
    return { token, expiresIn: DUREE_SESSION_LOCALE };
  } catch (err) {
    if (estRefus(err)) return null;
    throw err;
  }
}

export async function inscrire(demande: { email: string; password: string; pseudo: string }): Promise<boolean> {
  const email = demande.email.toLowerCase();
  const pseudo = demande.pseudo.trim();
  const suivi = { echec: false };
  const reussi = await envois.run(suivi, async () => {
    const existant = await getPoolAuth().query<{ emailVerified: boolean }>(
      `select "emailVerified" from "user" where email = $1`,
      [email]
    );
    const compte = existant.rows[0];
    if (compte) {
      // comme Supabase : un compte non confirmé reçoit un nouveau lien ; réponse identique sinon
      if (!compte.emailVerified) await serveurAuth().api.sendVerificationEmail({ body: { email } });
      return true;
    }
    const pris = await query("select 1 from users where pseudo = $1", [pseudo]);
    if (pris.length > 0) return false;
    try {
      await serveurAuth().api.signUpEmail({ body: { email, password: demande.password, name: pseudo } });
    } catch (err) {
      if (estRefus(err)) return false;
      throw err;
    }
    return true;
  });
  return reussi && !suivi.echec;
}

/** Lien de l'e-mail : confirme l'adresse et ouvre la session. Lien invalide, expiré ou déjà utilisé : null. */
export async function confirmer(jeton: string): Promise<SessionLocale | null> {
  try {
    const { headers } = await serveurAuth().api.verifyEmail({ query: { token: jeton }, returnHeaders: true });
    const token = headers.get("set-auth-token");
    return token ? { token: decodeURIComponent(token), expiresIn: DUREE_SESSION_LOCALE } : null;
  } catch (err) {
    if (estRefus(err)) return null;
    throw err;
  }
}

/** Révoque la session côté serveur (le cookie est supprimé par l'appelant). */
export async function deconnecter(token: string): Promise<void> {
  await serveurAuth().api.signOut({ headers: new Headers({ authorization: `Bearer ${token}` }) });
}

export async function lireEmail(userId: string): Promise<string | null> {
  const { rows } = await getPoolAuth().query<{ email: string }>(`select email from "user" where id = $1`, [userId]);
  return rows[0]?.email ?? null;
}

/** Refus métier de Better Auth (identifiants, adresse non confirmée, jeton invalide), pas une panne. */
function estRefus(err: unknown): boolean {
  const statut = (err as { statusCode?: unknown } | null)?.statusCode;
  return typeof statut === "number" && statut >= 400 && statut < 500;
}
