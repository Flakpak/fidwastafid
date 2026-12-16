"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME } from "@fidwastafid/auth";
import { modeAuth } from "@fidwastafid/auth/mode";
import { getAuthClient, updateUserPassword } from "./supabaseAuthClient.js";
import { setSessionCookie } from "./sessionCookie.js";
import { SITE_URL } from "./siteUrl.js";
import { safeNextPath } from "./nextPath.js";
import { getClientIp, isRateLimitedByEmail } from "../app/api/v1/_lib/rateLimit.js";
import { verifierTurnstile } from "../app/api/v1/_lib/turnstile.js";
import { COOKIE_REINITIALISATION, COOKIE_RENVOI } from "./cookiesLocaux.js";

/** Contrôle anti-robot d'un formulaire qui déclenche un e-mail : fermé en cas de refus comme de panne. */
async function turnstileValide(formData: FormData, ip: string, contexte: string): Promise<boolean> {
  const jeton = formData.get("cf-turnstile-response");
  try {
    return (await verifierTurnstile(jeton ? String(jeton) : null, ip)).verdict === "valide";
  } catch (err) {
    console.error(
      `[auth] ${contexte} bloquée — vérification anti-robot impossible. ${err instanceof Error ? err.message : String(err)}`
    );
    return false;
  }
}

async function ipClient(): Promise<string> {
  return getClientIp(new Request("http://localhost/", { headers: await headers() }));
}

async function poserCookieCourt(nom: string, valeur: string): Promise<void> {
  (await cookies()).set(nom, valeur, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 3600 });
}

export async function connexionAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(formData.get("next"));

  if (modeAuth() === "local") {
    const { connecter } = await import("@fidwastafid/auth/comptes");
    const resultat = await connecter(email, password, await ipClient());
    if (resultat.etat === "non-confirme") {
      const { jetonRenvoi } = await import("@fidwastafid/auth/comptes");
      await poserCookieCourt(COOKIE_RENVOI, jetonRenvoi(email));
    }
    if (resultat.etat !== "ok") {
      const erreur = resultat.etat === "refus" ? "1" : resultat.etat;
      redirect(`/connexion?erreur=${erreur}&next=${encodeURIComponent(next)}`);
    }
    await setSessionCookie(resultat.token, resultat.expiresIn);
    redirect(next);
  }

  const { data, error } = await getAuthClient().auth.signInWithPassword({ email, password });

  if (error || !data.session) {
    redirect(`/connexion?erreur=1&next=${encodeURIComponent(next)}`);
  }

  await setSessionCookie(data.session.access_token, data.session.expires_in);
  redirect(next);
}

/**
 * L'inscription elle-même passe par l'API Supabase Auth directement, pas
 * par /api/v1 (CONTRAT-V1 §4 : liste fermée) — le pseudo fourni ici atterrit
 * dans user_metadata, lu par le provisioning paresseux de packages/auth au
 * premier appel authentifié.
 */
export async function inscriptionAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const pseudo = String(formData.get("pseudo") ?? "").trim();
  const next = safeNextPath(formData.get("next"));

  if (modeAuth() === "local") {
    const { inscrire } = await import("@fidwastafid/auth/comptes");
    const ip = await ipClient();
    if (!(await turnstileValide(formData, ip, "inscription"))) {
      redirect(`/inscription?erreur=turnstile&next=${encodeURIComponent(next)}`);
    }
    const resultat = await inscrire({ email, password, pseudo }, ip);
    if (resultat !== "ok") {
      redirect(`/inscription?erreur=${resultat === "limite" ? "limite" : "1"}&next=${encodeURIComponent(next)}`);
    }
    redirect("/inscription?etape=verification");
  }

  const { data, error } = await getAuthClient().auth.signUp({
    email,
    password,
    options: {
      data: pseudo ? { pseudo } : undefined,
      // Dérivé de SITE_URL (par déploiement) plutôt que de compter
      // uniquement sur la "Site URL" unique du dashboard Supabase — le lien
      // de confirmation retombe correctement sur la préversion ET,
      // plus tard, sur fidwastafid.com, à condition que les deux soient
      // dans la liste blanche "Additional Redirect URLs" côté Supabase.
      emailRedirectTo: new URL("/auth/confirm", SITE_URL).toString(),
    },
  });

  if (error) {
    redirect(`/inscription?erreur=1&next=${encodeURIComponent(next)}`);
  }

  if (data.session) {
    await setSessionCookie(data.session.access_token, data.session.expires_in);
    redirect(next);
  }

  // Pas de session immédiate : le projet Supabase exige une confirmation
  // par email avant la première connexion. `next` n'est pas propagé au-delà
  // de ce point (emailRedirectTo pointe sur /auth/confirm, sans le relayer)
  // — limite connue, hors périmètre de cette action.
  redirect("/inscription?etape=verification");
}

export async function deconnexionAction(): Promise<void> {
  const store = await cookies();
  if (modeAuth() === "local") {
    const jeton = store.get(SESSION_COOKIE_NAME)?.value;
    if (jeton) {
      const { deconnecter } = await import("@fidwastafid/auth/comptes");
      await deconnecter(jeton);
    }
  }
  store.delete(SESSION_COOKIE_NAME);
  redirect("/");
}

/** Mode local : « Renvoyer l'e-mail de confirmation », après un mot de passe juste sur une adresse non confirmée. */
export async function renvoyerConfirmationAction(): Promise<void> {
  if (modeAuth() !== "local") redirect("/connexion");
  const { lireJetonRenvoi, renvoyerConfirmation } = await import("@fidwastafid/auth/comptes");
  const email = lireJetonRenvoi((await cookies()).get(COOKIE_RENVOI)?.value ?? "");
  if (!email) redirect("/connexion");
  if ((await renvoyerConfirmation(email)) === "limite") redirect("/connexion?erreur=limite");
  redirect("/inscription?etape=verification");
}

/**
 * Demande de réinitialisation — même protection anti-robot que /soumettre
 * (cette route déclenche un envoi d'email, donc un coût réel par requête,
 * contrairement à connexion/inscription). Réponse TOUJOURS identique que
 * l'email existe ou non : jamais de branchement observable côté client sur
 * le résultat de `resetPasswordForEmail` (l'API Supabase elle-même ne
 * révèle rien — c'est nous qui devons rester silencieux tout du long).
 */
export async function motDePasseOublieAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim();
  const turnstileToken = formData.get("cf-turnstile-response");

  const request = new Request("http://localhost/", { headers: await headers() });
  const ip = getClientIp(request);

  // Contrairement à la soumission de deal, ce flux n'a AUCUN filet humain en
  // aval : il déclenche directement un envoi d'e-mail. La dégradation
  // « accepter en marquant non vérifié » n'a donc pas d'équivalent ici — une
  // panne Turnstile ne peut pas ouvrir un canal d'envoi non protégé. On reste
  // fail-closed dans les trois cas non valides, mais la panne est désormais
  // journalisée en erreur au lieu de disparaître dans un `false`.
  let verdictTurnstile: Awaited<ReturnType<typeof verifierTurnstile>> | null = null;
  try {
    verdictTurnstile = await verifierTurnstile(turnstileToken ? String(turnstileToken) : null, ip);
  } catch (err) {
    console.error(
      `[auth] réinitialisation bloquée — vérification anti-robot impossible. ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    redirect("/mot-de-passe-oublie?erreur=turnstile");
  }
  if (verdictTurnstile.verdict !== "valide") {
    redirect("/mot-de-passe-oublie?erreur=turnstile");
  }

  if (email && modeAuth() === "local") {
    const { demanderReinitialisation } = await import("@fidwastafid/auth/comptes");
    if ((await demanderReinitialisation(email, ip)) === "limite") {
      redirect("/mot-de-passe-oublie?erreur=limite");
    }
  } else if (email) {
    if (await isRateLimitedByEmail("reinitialisation", request, email)) {
      redirect("/mot-de-passe-oublie?erreur=limite");
    }

    await getAuthClient().auth.resetPasswordForEmail(email, {
      redirectTo: new URL("/reinitialiser-mot-de-passe", SITE_URL).toString(),
    });
  }

  redirect("/mot-de-passe-oublie?etape=envoye");
}

/**
 * Pose le nouveau mot de passe — appelée depuis le formulaire de
 * /reinitialiser-mot-de-passe, qui n'est jamais atteint sans une session de
 * récupération valide déjà posée en cookie (verifyOtp côté page, cf.
 * app/reinitialiser-mot-de-passe/page.tsx). Pas de re-vérification du
 * token ici : le cookie de session EST la preuve que le lien a déjà été
 * validé une fois — updateUserPassword échoue proprement si la session a
 * entre-temps expiré.
 */
export async function reinitialiserMotDePasseAction(formData: FormData): Promise<void> {
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("passwordConfirmation") ?? "");

  if (password !== confirmation) {
    redirect("/reinitialiser-mot-de-passe?erreur=confirmation");
  }

  const store = await cookies();

  if (modeAuth() === "local") {
    const jeton = store.get(COOKIE_REINITIALISATION)?.value;
    if (!jeton) redirect("/mot-de-passe-oublie");
    const { reinitialiser, lienReinitialisationValide } = await import("@fidwastafid/auth/comptes");
    if (!(await reinitialiser(jeton, password))) {
      redirect(`/reinitialiser-mot-de-passe?erreur=${(await lienReinitialisationValide(jeton)) ? "echec" : "invalide"}`);
    }
    // toutes les sessions viennent d'être fermées : le cookie de ce navigateur ne vaut plus rien
    store.delete(COOKIE_REINITIALISATION);
    store.delete(SESSION_COOKIE_NAME);
    redirect("/?motdepasse=reinitialise");
  }

  const accessToken = store.get(SESSION_COOKIE_NAME)?.value;
  if (!accessToken) {
    redirect("/mot-de-passe-oublie");
  }

  const ok = await updateUserPassword(accessToken, password);
  if (!ok) {
    redirect("/reinitialiser-mot-de-passe?erreur=echec");
  }

  redirect("/?motdepasse=reinitialise");
}
