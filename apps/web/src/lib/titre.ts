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

/**
 * Sigles et noms qui restent en capitales. Liste fermée : tout autre mot en
 * capitales prend une majuscule initiale. À compléter ici, nulle part ailleurs.
 */
export const EXCEPTIONS_CAPITALES: ReadonlySet<string> = new Set([
  "HDMI", "OLED", "QLED", "WIFI", "USB", "LED", "LCD", "PVC", "PPR",
  "PC", "TV", "LG", "HP", "LCP", "DS", "SPF", "XL", "XXL", "HD", "SFR", "VLN",
]);

/** Petits mots français, en minuscules sauf en tête du titre. */
const PETITS_MOTS: ReadonlySet<string> = new Set([
  "le", "la", "les", "de", "du", "des", "et", "a", "à", "au", "aux", "en", "un", "une", "pour", "sur", "avec", "sans",
]);

/** Unités, en minuscules quand elles forment un mot isolé. */
const UNITES: ReadonlySet<string> = new Set(["ML", "CL", "L", "G", "KG", "CM", "MM", "W"]);

/** Unité isolée après un nombre, directement ou après « x » ou « * » (« 3 x 250 ML »). */
const UNITE_APRES_NOMBRE = /(?<=\p{N}(?:\s*[x*])?\s+)(?:ML|CL|KG|CM|MM|L|G|W)(?![\p{L}\p{N}'’])/gu;

const enCapitales = (s: string) => !/\p{Ll}/u.test(s);
const aUnChiffre = (s: string) => /\p{N}/u.test(s);

/** Un mot (entre espaces) ; ses segments (« L'OREAL », « ANTI-UV ») sont traités un par un. */
function transformerMot(mot: string, enTete: boolean): string {
  if (aUnChiffre(mot)) return mot;
  const nu = mot.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  if (!enTete && UNITES.has(nu)) return mot.toLowerCase();
  let premier = true;
  return mot.replace(/\p{L}+/gu, (segment) => {
    const tete = enTete && premier;
    premier = false;
    if (EXCEPTIONS_CAPITALES.has(segment)) return segment;
    const bas = segment.toLowerCase();
    if (!tete && PETITS_MOTS.has(bas)) return bas;
    return bas.charAt(0).toUpperCase() + bas.slice(1);
  });
}

/** Mot d'au moins 4 lettres tout en capitales ; ni référence (chiffre), ni exception. */
function estMotCrie(mot: string): boolean {
  if (aUnChiffre(mot) || !enCapitales(mot)) return false;
  const lettres = mot.match(/\p{L}/gu)?.join("") ?? "";
  return lettres.length >= 4 && !EXCEPTIONS_CAPITALES.has(lettres);
}

/**
 * Casse. Titre sans minuscule : tous les mots. Casse mixte avec au moins 2
 * mots criés : seulement les suites de mots sans minuscule qui en contiennent.
 */
function corrigerCasse(titre: string): string {
  // Découpage qui conserve les espaces : mots aux index pairs.
  const morceaux = titre.split(/(\s+)/);
  const mots = morceaux.filter((_, i) => i % 2 === 0);
  const tout = enCapitales(titre);
  if (!tout && mots.filter(estMotCrie).length < 2) return titre;

  const cible = mots.map(() => tout);
  if (!tout) {
    for (let i = 0; i < mots.length; ) {
      let fin = i;
      while (fin < mots.length && enCapitales(mots[fin]!)) fin++;
      if (mots.slice(i, fin).some(estMotCrie)) cible.fill(true, i, fin);
      i = Math.max(fin, i + 1);
    }
  }
  const tete = mots.findIndex((m) => /\p{L}/u.test(m));
  return morceaux
    .map((m, i) => (i % 2 === 0 && cible[i / 2] ? transformerMot(m, i / 2 === tete) : m))
    .join("")
    .replace(UNITE_APRES_NOMBRE, (unite) => unite.toLowerCase());
}

/** Retire le nom de l'enseigne en tout début ou en toute fin, avec son séparateur. Jamais au milieu. */
function retirerNom(titre: string, nom: string): string {
  const motif = nom.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return titre
    .replace(new RegExp(`^\\s*${motif}(?:\\s+[-|]\\s+|\\s+|$)`, "iu"), "")
    .replace(new RegExp(`(?:\\s+[-|]\\s+|\\s+|^)${motif}\\s*$`, "iu"), "");
}

export function nettoyerTitre(titre: string, nomEnseigne: string | null | undefined): string {
  const sansNom = nomEnseigne?.trim() ? retirerNom(titre, nomEnseigne) : titre;
  if (!/[\p{L}\p{N}]/u.test(sansNom)) {
    console.error(`nettoyerTitre : résultat vide pour « ${titre} » (enseigne « ${nomEnseigne ?? ""} »), titre d'origine conservé.`);
    return titre;
  }
  return corrigerCasse(sansNom);
}
