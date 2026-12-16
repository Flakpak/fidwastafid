/**
 * Accès admin du mode local (DATA-2b) : un membre de la table admins n'est admin qu'avec une session admin ouverte
 * par un code TOTP (ou un code de secours). Elle dure 8 h à compter du code, sans renouvellement, et tombe avec la
 * session du membre.
 */
import { randomBytes } from "node:crypto";
import { query, withTransaction } from "@fidwastafid/db";
import { serveurAuth } from "./serveur.js";
import { cle, compter, LIMITES, remettreAZero, tracer } from "./limites.js";
import { base32, chiffrer, codesDeSecours, dechiffrer, empreinteCode, verifierTotp } from "./totp.js";

export const DUREE_SESSION_ADMIN = 8 * 60 * 60;

/** « refus » : pas connecté ou pas membre de la table admins. */
export type EtatAdmin = "refus" | "enrolement" | "code" | "ouvert";
export type ResultatCode = "ok" | "refus" | "limite";

interface Contexte {
  sessionId: string;
  userId: string;
  email: string;
}

function secretServeur(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET manquant.");
  return s;
}

async function contexte(token: string): Promise<Contexte | null> {
  const s = await serveurAuth().api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
  if (!s) return null;
  const admin = await query("select 1 from admins where id = $1", [s.user.id]);
  return admin.length ? { sessionId: s.session.id, userId: s.user.id, email: s.user.email } : null;
}

export async function sessionAdminOuverte(token: string): Promise<boolean> {
  const c = await contexte(token);
  if (!c) return false;
  const rows = await query("select 1 from auth_app.admin_session where session_id = $1 and expire_le > $2", [
    c.sessionId,
    new Date(),
  ]);
  return rows.length > 0;
}

export async function etatAdmin(token: string): Promise<EtatAdmin> {
  const c = await contexte(token);
  if (!c) return "refus";
  if (await sessionAdminOuverte(token)) return "ouvert";
  const totp = await query<{ actif: boolean }>("select actif from auth_app.admin_totp where user_id = $1", [c.userId]);
  return totp[0]?.actif ? "code" : "enrolement";
}

/** Secret en attente (créé une fois, réaffiché tant qu'aucun code juste n'a été saisi). */
export async function preparerEnrolement(token: string): Promise<{ cle: string; uri: string } | null> {
  const c = await contexte(token);
  if (!c) return null;
  await query("insert into auth_app.admin_totp (user_id, secret) values ($1, $2) on conflict (user_id) do nothing", [
    c.userId,
    chiffrer(randomBytes(20), secretServeur()),
  ]);
  const rows = await query<{ secret: string; actif: boolean }>(
    "select secret, actif from auth_app.admin_totp where user_id = $1",
    [c.userId]
  );
  if (!rows[0] || rows[0].actif) return null;
  const secret = base32(dechiffrer(rows[0].secret, secretServeur()));
  const uri = `otpauth://totp/Fidwastafid:${encodeURIComponent(c.email)}?secret=${secret}&issuer=Fidwastafid`;
  return { cle: secret, uri };
}

async function ouvrirSession(sessionId: string): Promise<void> {
  await query(
    `insert into auth_app.admin_session (session_id, expire_le) values ($1, $2)
     on conflict (session_id) do update set expire_le = excluded.expire_le`,
    [sessionId, new Date(Date.now() + DUREE_SESSION_ADMIN * 1000)]
  );
}

const cleEssais = (userId: string) => cle("code_admin", "compte", userId);

/**
 * Réserve un essai AVANT de vérifier le code (compteur atomique) : des requêtes simultanées ne dépassent pas le
 * maximum. Renvoie le rang de l'essai dans la fenêtre, ou null au-delà.
 */
async function reserverEssai(userId: string): Promise<number | null> {
  const rang = await compter(cleEssais(userId), LIMITES.connexion);
  return rang > LIMITES.connexion.max ? null : rang;
}

async function echec(userId: string, rang: number): Promise<"refus" | "limite"> {
  if (rang < LIMITES.connexion.max) return "refus";
  await tracer("code_admin", cleEssais(userId));
  return "limite";
}

/** Premier code juste : TOTP activé, 10 codes de secours renvoyés une seule fois, session admin ouverte. */
export async function confirmerEnrolement(token: string, code: string): Promise<{ codes: string[] } | "refus" | "limite"> {
  const c = await contexte(token);
  if (!c) return "refus";
  const rows = await query<{ secret: string; actif: boolean }>(
    "select secret, actif from auth_app.admin_totp where user_id = $1",
    [c.userId]
  );
  if (!rows[0] || rows[0].actif) return "refus";
  const rang = await reserverEssai(c.userId);
  if (rang === null) return "limite";
  const pas = verifierTotp(dechiffrer(rows[0].secret, secretServeur()), code.replace(/\s/g, ""), null);
  if (pas === null) return echec(c.userId, rang);

  const codes = codesDeSecours();
  const active = await withTransaction(async (client) => {
    const maj = await client.query(
      "update auth_app.admin_totp set actif = true, dernier_pas = $2 where user_id = $1 and not actif",
      [c.userId, pas]
    );
    if (!maj.rowCount) return false;
    await client.query(
      "insert into auth_app.admin_code_secours (user_id, empreinte) select $1, unnest($2::text[])",
      [c.userId, codes.map(empreinteCode)]
    );
    return true;
  });
  if (!active) return "refus";
  await remettreAZero(cleEssais(c.userId));
  await ouvrirSession(c.sessionId);
  return { codes };
}

/** Code à 6 chiffres ou code de secours. */
export async function validerCode(token: string, saisie: string): Promise<ResultatCode> {
  const c = await contexte(token);
  if (!c) return "refus";
  const rows = await query<{ secret: string; dernier_pas: string | null }>(
    "select secret, dernier_pas from auth_app.admin_totp where user_id = $1 and actif",
    [c.userId]
  );
  if (!rows[0]) return "refus";
  const rang = await reserverEssai(c.userId);
  if (rang === null) return "limite";
  const code = saisie.replace(/\s/g, "");
  let juste = false;
  if (/^\d{6}$/.test(code)) {
    const dernier = rows[0].dernier_pas === null ? null : Number(rows[0].dernier_pas);
    const pas = verifierTotp(dechiffrer(rows[0].secret, secretServeur()), code, dernier);
    if (pas !== null) {
      // écriture conditionnelle : deux requêtes simultanées avec le même code n'ouvrent qu'une session
      const maj = await query(
        `update auth_app.admin_totp set dernier_pas = $2
         where user_id = $1 and (dernier_pas is null or dernier_pas < $2) returning 1`,
        [c.userId, pas]
      );
      juste = maj.length > 0;
    }
  } else {
    const maj = await query(
      `update auth_app.admin_code_secours set utilise_le = $3
       where user_id = $1 and empreinte = $2 and utilise_le is null returning 1`,
      [c.userId, empreinteCode(code), new Date()]
    );
    juste = maj.length > 0;
  }
  if (!juste) return echec(c.userId, rang);
  await remettreAZero(cleEssais(c.userId));
  await ouvrirSession(c.sessionId);
  return "ok";
}
