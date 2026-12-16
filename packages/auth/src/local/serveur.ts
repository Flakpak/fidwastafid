import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins/bearer";
import { getPoolAuth, query } from "@fidwastafid/db";
import { envoyerCourriel } from "./courriel.js";
import { CONFIRMATION, remplir, type Courriel } from "./modeles.js";
import { creerProfil } from "./profil.js";

/** Durée d'une session : celle du jeton Supabase actuel (1 h), sans prolongation. */
export const DUREE_SESSION = 60 * 60;

/** Échec d'envoi relevé pendant une inscription : Better Auth l'avale, l'appelant doit le connaître. */
export const envois = new AsyncLocalStorage<{ echec: boolean }>();

let modeleConfirmation: Courriel | null = CONFIRMATION;
/** Réservé aux tests (les textes réels sont dans modeles.ts). */
export function definirModelePourTests(modele: Courriel | null): void {
  modeleConfirmation = modele;
}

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
    session: { expiresIn: DUREE_SESSION, disableSessionRefresh: true },
    emailAndPassword: { enabled: true, requireEmailVerification: true, autoSignIn: false },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      async sendVerificationEmail({ user, token }: { user: { email: string }; token: string }) {
        const lien = `${new URL("/auth/confirm", site())}?token_hash=${encodeURIComponent(token)}&type=signup`;
        try {
          await envoyerCourriel(user.email, remplir(modeleConfirmation, lien, site()));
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
