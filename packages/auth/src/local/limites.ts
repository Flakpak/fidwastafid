/**
 * Limitations du mode local (DATA-2b), dans la table rate_limits existante, par adresse IP et par adresse e-mail.
 * Fenêtres fixes ouvertes au premier compte. Les adresses ne sont jamais écrites en clair (empreinte). Chaque
 * dépassement est tracé dans journal_audit (action « limitation »). L'heure vient de l'application (testable).
 */
import { createHash } from "node:crypto";
import { query } from "@fidwastafid/db";

export const LIMITES = {
  /** échecs de connexion ou de code TOTP */
  connexion: { max: 5, secondes: 15 * 60 },
  inscription: { max: 3, secondes: 60 * 60 },
  courrielMinute: { max: 1, secondes: 60 },
  courrielJour: { max: 5, secondes: 24 * 60 * 60 },
  /** demandes de réinitialisation par IP : la limite déjà en place avant DATA-2b */
  reinitialisationIp: { max: 3, secondes: 60 * 60 },
} as const;

type Regle = { max: number; secondes: number };

export const empreinte = (valeur: string): string =>
  createHash("sha256").update(valeur.trim().toLowerCase()).digest("hex").slice(0, 32);

export const cle = (action: string, portee: "ip" | "adresse" | "compte", valeur: string): string =>
  `local:${action}:${portee}:${empreinte(valeur)}`;

/** Ajoute un au compteur de la fenêtre courante et renvoie le total. */
export async function compter(nom: string, regle: Regle): Promise<number> {
  const rows = await query<{ compte: number }>(
    `insert into rate_limits (cle, compte, fenetre_debut) values ($1, 1, $2)
     on conflict (cle) do update set
       compte = case when rate_limits.fenetre_debut <= $3 then 1 else rate_limits.compte + 1 end,
       fenetre_debut = case when rate_limits.fenetre_debut <= $3 then $2 else rate_limits.fenetre_debut end
     returning compte`,
    [nom, new Date(), new Date(Date.now() - regle.secondes * 1000)]
  );
  return rows[0]?.compte ?? 0;
}

/** Vrai si le maximum est déjà atteint, sans rien compter. */
export async function atteinte(nom: string, regle: Regle): Promise<boolean> {
  const rows = await query<{ compte: number }>(
    "select compte from rate_limits where cle = $1 and fenetre_debut > $2",
    [nom, new Date(Date.now() - regle.secondes * 1000)]
  );
  return (rows[0]?.compte ?? 0) >= regle.max;
}

export async function remettreAZero(nom: string): Promise<void> {
  await query("delete from rate_limits where cle = $1", [nom]);
}

export async function tracer(action: string, nom: string): Promise<void> {
  const [, , portee, cible] = nom.split(":");
  await query(
    "insert into journal_audit (action, cible_type, cible_id, details) values ('limitation', $1, $2, $3)",
    [action, cible, JSON.stringify({ portee })]
  );
}

/** Compte l'essai, puis refuse (et trace) au-delà du maximum. */
export async function depasse(action: string, nom: string, regle: Regle): Promise<boolean> {
  if ((await compter(nom, regle)) <= regle.max) return false;
  await tracer(action, nom);
  return true;
}

/** Envoi d'e-mail (confirmation, réinitialisation) : 1 par minute et 5 par jour par adresse. */
export async function courrielLimite(adresse: string): Promise<boolean> {
  // la minute d'abord : un envoi refusé parce que trop rapproché ne consomme pas le quota du jour
  if (await depasse("envoi_courriel", cle("courriel_minute", "adresse", adresse), LIMITES.courrielMinute)) return true;
  return depasse("envoi_courriel", cle("courriel_jour", "adresse", adresse), LIMITES.courrielJour);
}
