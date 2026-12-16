import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins/bearer";
import { getPoolAuth, query } from "@fidwastafid/db";
import { envoyerCourriel } from "./courriel.js";
import { CONFIRMATION, REINITIALISATION, composer, VALIDITE_CONFIRMATION, VALIDITE_REINITIALISATION } from "./modeles.js";
import { DUREE_SESSION_LOCALE } from "../mode.js";
import { creerProfil } from "./profil.js";

/** Échec d'envoi relevé pendant une inscription : Better Auth l'avale, l'appelant doit le connaître. */
export const envois = new AsyncLocalStorage<{ echec: boolean }>();

export function site(): string {
  return process.env.NEXT_PUBLIC_SITE_URL || "https://fidwastafid.com";
}

export function options() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET manquant ou trop court.");
  return {
    appName: "Fidwastafid",
    baseURL: site(),
    secret,
    database: getPoolAuth(),
    telemetry: { enabled: false },
    advanced: { database: { generateId: () => randomUUID() } },
    // glissante : repoussée à chaque usage, au plus une écriture par jour
    session: { expiresIn: DUREE_SESSION_LOCALE, updateAge: 24 * 60 * 60 },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      resetPasswordTokenExpiresIn: VALIDITE_REINITIALISATION,
      revokeSessionsOnPasswordReset: true,
      async sendResetPassword({ user, token }: { user: { email: string }; token: string }) {
        const lien = `${new URL("/auth/reset", site())}?token_hash=${encodeURIComponent(token)}&type=recovery`;
        try {
          await envoyerCourriel(user.email, composer(REINITIALISATION, lien));
        } catch (err) {
          // non remonté à l'appelant : la réponse doit être la même que pour une adresse inconnue
          console.error(`[auth] e-mail de réinitialisation non envoyé. ${err instanceof Error ? err.message : String(err)}`);
        }
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: VALIDITE_CONFIRMATION,
      async sendVerificationEmail({ user, token }: { user: { email: string; name: string }; token: string }) {
        const lien = `${new URL("/auth/confirm", site())}?token_hash=${encodeURIComponent(token)}&type=signup`;
        try {
          await envoyerCourriel(user.email, composer(CONFIRMATION, lien, user.name));
        } catch (err) {
          const suivi = envois.getStore();
          if (suivi) suivi.echec = true;
          console.error(`[auth] e-mail de confirmation non envoyé. ${err instanceof Error ? err.message : String(err)}`);
          throw err;
        }
      },
    },
    databaseHooks: {
      user: {
        create: {
          // aujourd'hui fait à la première requête authentifiée ; en mode local, dès l'inscription
          async after(user: { id: string; name: string }) {
            await creerProfil(query, user.id, user.name);
          },
        },
      },
    },
    plugins: [bearer()],
  };
}

function creer() {
  return betterAuth(options());
}

let instance: ReturnType<typeof creer> | null = null;

export function serveurAuth(): ReturnType<typeof creer> {
  return (instance ??= creer());
}
