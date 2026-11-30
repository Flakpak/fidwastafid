/**
 * Titres affichés et titres SEO (lot SEO-4a). Affichage uniquement : la base
 * et le slug gardent le titre brut.
 */

const SUFFIXE = " — Fidwastafid";
const LONGUEUR_MAX_TITLE = 60;

/** Ajoute « — Fidwastafid » seulement si le total reste ≤ 60 caractères. */
export function avecSuffixe(title: string): string {
  return title.length + SUFFIXE.length <= LONGUEUR_MAX_TITLE ? title + SUFFIXE : title;
}

const majusculeInitiale = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/** Tout en majuscules → minuscules, sauf mots de 2 à 3 lettres et mots contenant un chiffre. */
function casse(titre: string): string {
  return titre.replace(/\S+/g, (mot) => {
    const lettres = mot.match(/\p{L}/gu)?.length ?? 0;
    return /\p{N}/u.test(mot) || lettres === 2 || lettres === 3 ? mot : mot.toLowerCase();
  });
}

/** Retire le nom (mot entier, insensible à la casse) et les séparateurs devenus orphelins. */
function retirerNom(titre: string, nom: string): string {
  const motif = nom.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const entier = new RegExp(`(?<![\\p{L}\\p{N}])${motif}(?![\\p{L}\\p{N}])`, "giu");
  const retire = titre.replace(entier, " ");
  if (retire === titre) return titre;
  return retire
    .replace(/\s+/g, " ")
    .replace(/ ([-|])(?: [-|])+ /g, " $1 ")
    .replace(/^[\s|-]+|[\s|-]+$/g, "");
}

export function nettoyerTitre(titre: string, nomEnseigne: string | null | undefined): string {
  const toutMajuscules = !/\p{Ll}/u.test(titre);
  const base = toutMajuscules ? casse(titre) : titre;
  const sansNom = nomEnseigne?.trim() ? retirerNom(base, nomEnseigne) : base;
  if (!/[\p{L}\p{N}]/u.test(sansNom)) {
    console.error(`nettoyerTitre : résultat vide pour « ${titre} » (enseigne « ${nomEnseigne ?? ""} »), titre d'origine conservé.`);
    return titre;
  }
  return toutMajuscules ? majusculeInitiale(sansNom) : sansNom;
}
