/**
 * Opérations de compte du web en mode local (inscription, confirmation, connexion, mot de passe, suppression).
 * Sous-chemin distinct : l'interface figée du module (CONTRAT-V1 §5, index.ts) ne change pas. En mode
 * « supabase », le web appelle Supabase directement et n'entre jamais ici.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { query, getPoolAuth, type PoolClient } from "@fidwastafid/db";
import { serveurAuth, envois } from "./local/serveur.js";
import { cle, courrielLimite, depasse, LIMITES, rendre, reserver, tracer } from "./local/limites.js";
import { DUREE_SESSION_LOCALE } from "./mode.js";
import { VALIDITE_REINITIALISATION } from "./local/modeles.js";

export interface SessionLocale {
  token: string;
  expiresIn: number;
}

export type Connexion = ({ etat: "ok" } & SessionLocale) | { etat: "refus" | "non-confirme" | "limite" };

/** 5 échecs par 15 min, par IP et par adresse ; le cinquième échec annonce la limitation. */
export async function connecter(email: string, password: string, ip: string): Promise<Connexion> {
  const cles = [cle("connexion", "ip", ip), cle("connexion", "adresse", email)];
  // l'essai est compté avant la vérification du mot de passe, puis rendu s'il n'est pas un échec
  const reservees: { nom: string; rang: number }[] = [];
  const rendreTout = async () => {
    for (const { nom } of reservees) await rendre(nom);
  };
  for (const nom of cles) {
    const rang = await reserver(nom, LIMITES.connexion);
    if (rang === null) {
      await rendre(nom);
      await rendreTout();
      await tracer("connexion", nom);
      return { etat: "limite" };
    }
    reservees.push({ nom, rang });
  }
  let token: string;
  try {
    ({ token } = await serveurAuth().api.signInEmail({ body: { email, password } }));
  } catch (err) {
    if (!estRefus(err)) {
      await rendreTout();
      throw err;
    }
    // adresse non confirmée : Better Auth ne le dit qu'après avoir vérifié le mot de passe
    if ((err as { body?: { code?: string } }).body?.code === "EMAIL_NOT_VERIFIED") {
      await rendreTout();
      return { etat: "non-confirme" };
    }
    let limite = false;
    for (const { nom, rang } of reservees) {
      if (rang >= LIMITES.connexion.max) {
        await tracer("connexion", nom);
        limite = true;
      }
    }
    return { etat: limite ? "limite" : "refus" };
  }
  await rendreTout();
  return { etat: "ok", token, expiresIn: DUREE_SESSION_LOCALE };
}

async function compteExistant(email: string): Promise<{ emailVerified: boolean } | undefined> {
  const { rows } = await getPoolAuth().query<{ emailVerified: boolean }>(
    `select "emailVerified" from "user" where email = $1`,
    [email]
  );
  return rows[0];
}

export async function inscrire(
  demande: { email: string; password: string; pseudo: string },
  ip: string
): Promise<"ok" | "refus" | "limite"> {
  const email = demande.email.toLowerCase();
  const pseudo = demande.pseudo.trim();
  if (await depasse("inscription", cle("inscription", "ip", ip), LIMITES.inscription)) return "limite";

  const suivi = { echec: false };
  const resultat = await envois.run(suivi, async () => {
    const compte = await compteExistant(email);
    if (!compte && (await query("select 1 from users where pseudo = $1", [pseudo])).length > 0) return "refus";
    // compté aussi quand rien n'est envoyé (compte confirmé) : la réponse ne révèle pas l'existence du compte
    if (await courrielLimite(email)) return "limite";
    if (compte) {
      // comme Supabase : un compte non confirmé reçoit un nouveau lien ; réponse identique sinon
      if (!compte.emailVerified) await serveurAuth().api.sendVerificationEmail({ body: { email } });
      return "ok";
    }
    try {
      await serveurAuth().api.signUpEmail({ body: { email, password: demande.password, name: pseudo } });
    } catch (err) {
      if (estRefus(err)) return "refus";
      throw err;
    }
    return "ok";
  });
  return suivi.echec ? "refus" : resultat;
}

const signer = (valeur: string) => {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET manquant.");
  return createHmac("sha256", secret).update(`renvoi:${valeur}`).digest("base64url");
};

/** Preuve, pour une heure, que ce navigateur a saisi le bon mot de passe de cette adresse (cookie signé). */
export function jetonRenvoi(email: string): string {
  const valeur = Buffer.from(JSON.stringify({ email: email.toLowerCase(), exp: Date.now() + 3600_000 })).toString("base64url");
  return `${valeur}.${signer(valeur)}`;
}

export function lireJetonRenvoi(jeton: string): string | null {
  const [valeur, signature] = jeton.split(".");
  if (!valeur || !signature) return null;
  const attendue = Buffer.from(signer(valeur));
  const recue = Buffer.from(signature);
  if (attendue.length !== recue.length || !timingSafeEqual(attendue, recue)) return null;
  const { email, exp } = JSON.parse(Buffer.from(valeur, "base64url").toString()) as { email: string; exp: number };
  return exp > Date.now() ? email : null;
}

export async function renvoyerConfirmation(email: string): Promise<"ok" | "limite"> {
  if (await courrielLimite(email)) return "limite";
  const compte = await compteExistant(email.toLowerCase());
  if (compte && !compte.emailVerified) {
    const suivi = { echec: false };
    await envois.run(suivi, () => serveurAuth().api.sendVerificationEmail({ body: { email } }));
    if (suivi.echec) throw new Error("E-mail de confirmation non envoyé.");
  }
  return "ok";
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

/** Réponse identique que l'adresse existe ou non : seules les limitations, comptées avant, la changent. */
export async function demanderReinitialisation(email: string, ip: string): Promise<"ok" | "limite"> {
  if (await depasse("reinitialisation", cle("reinitialisation", "ip", ip), LIMITES.reinitialisationIp)) return "limite";
  if (await courrielLimite(email)) return "limite";
  await serveurAuth().api.requestPasswordReset({ body: { email: email.toLowerCase() } });
  return "ok";
}

export const DUREE_LIEN_REINITIALISATION = VALIDITE_REINITIALISATION;

export async function lienReinitialisationValide(jeton: string): Promise<boolean> {
  const { rows } = await getPoolAuth().query(
    `select 1 from verification where identifier = $1 and "expiresAt" > $2`,
    [`reset-password:${jeton}`, new Date()]
  );
  return rows.length > 0;
}

/** Nouveau mot de passe : lien consommé, toutes les sessions du membre fermées, autres liens annulés. */
export async function reinitialiser(jeton: string, password: string): Promise<boolean> {
  const { rows } = await getPoolAuth().query<{ value: string }>(
    "select value from verification where identifier = $1",
    [`reset-password:${jeton}`]
  );
  try {
    await serveurAuth().api.resetPassword({ body: { newPassword: password, token: jeton } });
  } catch (err) {
    if (estRefus(err)) return false;
    throw err;
  }
  if (rows[0]) {
    await getPoolAuth().query("delete from verification where value = $1 and identifier like 'reset-password:%'", [rows[0].value]);
  }
  return true;
}

/**
 * Efface le compte d'authentification (e-mail, pseudo, sessions, mots de passe, TOTP) dans la transaction du web,
 * après la ligne public.users.
 */
export async function supprimerCompte(client: PoolClient, userId: string): Promise<void> {
  await client.query("delete from auth_app.verification where value = $1", [userId]);
  await client.query(`delete from auth_app."user" where id = $1`, [userId]);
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
