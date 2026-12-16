/**
 * Modèles d'e-mail du mode local, validés mot pour mot par Kamel le 16/12/2026 : HTML sobre sans image et
 * version texte identique. Seules variables : {pseudo} et le lien. Tout changement de texte est à revalider.
 */
export interface Courriel {
  objet: string;
  html: string;
  texte: string;
}

/** Durées de validité des liens, en secondes : elles doivent rester d'accord avec le texte des modèles. */
export const VALIDITE_CONFIRMATION = 24 * 60 * 60;
export const VALIDITE_REINITIALISATION = 60 * 60;

interface Modele {
  objet: string;
  avant: string[];
  bouton: string;
  apres: string[];
}

export const CONFIRMATION: Modele = {
  objet: "Confirme ton adresse e-mail",
  avant: ["Bonjour {pseudo},", "Pour activer ton compte Fidwastafid, confirme ton adresse e-mail :"],
  bouton: "Confirmer mon adresse",
  apres: ["Ce lien est valable 24 heures. Si tu n'as pas créé de compte, ignore ce message.", "Fidwastafid"],
};

/** Mot de passe oublié. */
export const REINITIALISATION: Modele = {
  objet: "Réinitialise ton mot de passe",
  avant: ["Bonjour,", "Tu as demandé à réinitialiser ton mot de passe Fidwastafid. Choisis-en un nouveau :"],
  bouton: "Choisir un nouveau mot de passe",
  apres: [
    "Ce lien est valable 1 heure. Si tu n'as rien demandé, ignore ce message : ton mot de passe ne change pas.",
    "Fidwastafid",
  ],
};

const echapper = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function composer(modele: Modele, lien: string, pseudo = ""): Courriel {
  const nom = pseudo.replace(/\s+/g, " ").trim();
  const remplir = (ligne: string) => ligne.replace("{pseudo}", () => nom);
  const paragraphe = (ligne: string) => `<p>${echapper(remplir(ligne))}</p>`;
  const bouton = `<p><a href="${echapper(lien)}" style="display:inline-block;padding:12px 20px;border-radius:6px;background:#111111;color:#ffffff;text-decoration:none">${echapper(modele.bouton)}</a></p>`;
  return {
    objet: modele.objet,
    html: [
      '<!doctype html><html lang="fr"><body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111111">',
      ...modele.avant.map(paragraphe),
      bouton,
      ...modele.apres.map(paragraphe),
      "</body></html>",
    ].join("\n"),
    texte: [...modele.avant.map(remplir), `${modele.bouton} : ${lien}`, ...modele.apres.map(remplir)].join("\n\n"),
  };
}
