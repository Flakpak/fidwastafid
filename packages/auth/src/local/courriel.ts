import type { Courriel } from "./modeles.js";

/** Envoi par l'API Resend (mode local). Hors production, seuls les destinataires de la liste fermée reçoivent. */
export const EXPEDITEUR = "Fidwastafid <noreply@fidwastafid.com>";

export function destinataireAutorise(adresse: string): boolean {
  if (process.env.APP_ENV === "production") return true;
  const cible = adresse.trim().toLowerCase();
  const liste = (process.env.AUTH_EMAILS_AUTORISES ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  // « @resend.dev » (commençant par @) autorise un domaine entier ; sinon adresse exacte
  return liste.some((e) => (e.startsWith("@") ? cible.endsWith(e) : cible === e));
}

/** Adresse masquée pour les journaux. */
function masquer(adresse: string): string {
  const [local = "", domaine = ""] = adresse.split("@");
  return `${local.slice(0, 2)}***@${domaine}`;
}

export async function envoyerCourriel(destinataire: string, courriel: Courriel): Promise<void> {
  if (!destinataireAutorise(destinataire)) {
    throw new Error(`Envoi refusé : destinataire hors de la liste autorisée (${masquer(destinataire)}).`);
  }
  const cle = process.env.RESEND_API_KEY;
  if (!cle) throw new Error("RESEND_API_KEY manquant.");
  const reponse = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EXPEDITEUR, to: [destinataire], subject: courriel.objet, html: courriel.html, text: courriel.texte }),
  });
  if (!reponse.ok) throw new Error(`Resend a refusé l'envoi à ${masquer(destinataire)} (statut ${reponse.status}).`);
}
