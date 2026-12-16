/**
 * Modèles d'e-mail repris à l'identique de Supabase (Authentication, Emails, Templates) ; seules les variables
 * de lien sont remplacées. Aucun texte n'est écrit ici : tant qu'un modèle n'est pas repris, l'envoi échoue.
 */
export interface Courriel {
  objet: string;
  html: string;
}

export const CONFIRMATION: Courriel | null = null;

export function remplir(modele: Courriel | null, lien: string, site: string): Courriel {
  if (!modele) throw new Error("Modèle d'e-mail absent : envoi impossible.");
  const variables: Record<string, string> = { ConfirmationURL: lien, SiteURL: site, RedirectTo: lien };
  const substituer = (texte: string) =>
    texte.replace(/\{\{\s*\.(\w+)\s*\}\}/g, (_, nom: string) => {
      const valeur = variables[nom];
      if (valeur === undefined) throw new Error(`Variable de modèle d'e-mail non prise en charge : ${nom}.`);
      return valeur;
    });
  return { objet: substituer(modele.objet), html: substituer(modele.html) };
}
