"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME } from "@fidwastafid/auth";
import { modeAuth } from "@fidwastafid/auth/mode";
import { confirmerEnrolement, validerCode } from "@fidwastafid/auth/admin";

export interface EtatVerification {
  codes?: string[];
  erreur?: "refus" | "limite";
}

async function saisie(formData: FormData): Promise<{ jeton: string; code: string }> {
  if (modeAuth() !== "local") redirect("/admin");
  return {
    jeton: (await cookies()).get(SESSION_COOKIE_NAME)?.value ?? "",
    code: String(formData.get("code") ?? ""),
  };
}

/** La session et la table admins sont vérifiées par packages/auth : une action reste un point d'entrée public. */
export async function activerTotpAction(_: EtatVerification, formData: FormData): Promise<EtatVerification> {
  const { jeton, code } = await saisie(formData);
  const resultat = await confirmerEnrolement(jeton, code);
  return typeof resultat === "string" ? { erreur: resultat } : { codes: resultat.codes };
}

export async function verifierCodeAction(_: EtatVerification, formData: FormData): Promise<EtatVerification> {
  const { jeton, code } = await saisie(formData);
  const resultat = await validerCode(jeton, code);
  if (resultat === "ok") redirect("/admin");
  return { erreur: resultat };
}
