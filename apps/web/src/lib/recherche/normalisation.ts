/**
 * Normalisation UNIQUE de la recherche (amendement 61) — la même pour la
 * saisie, la liste, les titres et les enseignes.
 *
 * Deux versions écrites à partir des MÊMES tables : `normaliserTexte`
 * (TypeScript : saisie, équivalents, vocabulaire) et `sqlNormaliser`
 * (expression SQL : titres et enseignes, sans fonction ni migration en base).
 * `tests/recherche.ts` prouve qu'elles donnent le même résultat sur plus de
 * 200 titres.
 *
 * Règles : minuscules sans accents, œ → oe ; arabe : أ إ آ ٱ → ا, ة → ه,
 * ى → ي, signes de vocalisation retirés, « ال » retiré en début de mot s'il
 * reste au moins 2 lettres ; tout autre signe devient une espace ; mots
 * ignorés retirés ; pluriel : s ou x final retiré des mots d'au moins
 * 4 lettres.
 *
 * Écrit sans regex construite avec la saisie : les seules expressions
 * régulières de ce fichier sont des constantes.
 */

/** Mots ignorés (déjà sans accent). */
export const MOTS_IGNORES: readonly string[] = [
  "a", "de", "du", "des", "d", "l", "la", "le", "les", "au", "aux", "et", "en", "un", "une",
];

// ---------------------------------------------------------------------------
// Tables de caractères — source commune du TS et du SQL
// ---------------------------------------------------------------------------

/** Remplacements à plusieurs lettres, appliqués AVANT la table de caractères. */
const LIGATURES: readonly (readonly [string, string])[] = [
  ["œ", "oe"], ["Œ", "oe"], ["æ", "ae"], ["Æ", "ae"], ["ß", "ss"], ["ẞ", "ss"],
];

/** Lettre latine accentuée → lettre de base, pour Latin-1 et Latin étendu A. */
function accentsLatins(): [string, string][] {
  const paires: [string, string][] = [];
  for (let cp = 0xc0; cp <= 0x17f; cp++) {
    const c = String.fromCodePoint(cp);
    const nfd = c.normalize("NFD");
    if (nfd.length < 2) continue;
    const base = nfd[0] as string;
    if (!/^[A-Za-z]$/.test(base)) continue;
    if (!/^\p{M}+$/u.test(nfd.slice(1))) continue;
    paires.push([c, base.toLowerCase()]);
  }
  // Lettres barrées, sans décomposition Unicode.
  paires.push(["ø", "o"], ["Ø", "o"], ["đ", "d"], ["Đ", "d"], ["ł", "l"], ["Ł", "l"], ["ı", "i"]);
  return paires;
}

const MAJUSCULES: [string, string][] = Array.from({ length: 26 }, (_, i) => [
  String.fromCharCode(65 + i),
  String.fromCharCode(97 + i),
]);

const ARABE: [string, string][] = [
  ["أ", "ا"], ["إ", "ا"], ["آ", "ا"], ["ٱ", "ا"], ["ة", "ه"], ["ى", "ي"],
];

/**
 * Signes retirés : voyelles et marques (U+064B à U+065F), alif suscrit
 * (U+0670), tatwil (U+0640).
 */
function signesRetires(): string[] {
  const s: string[] = [];
  for (let cp = 0x64b; cp <= 0x65f; cp++) s.push(String.fromCodePoint(cp));
  s.push("\u0670", "\u0640");
  return s;
}

const PAIRES: [string, string][] = [...MAJUSCULES, ...accentsLatins(), ...ARABE];
const SUPPRIMES = signesRetires();

/** Chaînes `from` / `to` de translate() : les suppressions sont À LA FIN de `from`. */
const TRANSLATE_DE = PAIRES.map((p) => p[0]).join("") + SUPPRIMES.join("");
const TRANSLATE_VERS = PAIRES.map((p) => p[1]).join("");

const TABLE = new Map<string, string>(PAIRES);
const SUPPRIME_SET = new Set(SUPPRIMES);

// Constantes d'expressions régulières (jamais construites avec une saisie).
const HORS_ALPHABET = /[^a-z0-9\u0621-\u064a]+/g;
const ARTICLE_ARABE = / ال(?=[\u0621-\u064a]{2})/g;
const PLURIEL = / ([a-z]{3,})[sx](?= )/g;

/** Motif des mots ignorés : une seule définition, pour le TS et pour le SQL. */
const MOTIF_IGNORES = `(?: (?:${MOTS_IGNORES.join("|")})(?= ))+`;
const MOTIF_IGNORES_RE = new RegExp(MOTIF_IGNORES, "g");

/**
 * Normalise un texte. Résultat : mots séparés par une espace, sans espace en
 * tête ni en queue. `garderIgnores` conserve les mots ignorés (cas d'une
 * saisie qui n'en contient que).
 */
export function normaliserTexte(texte: string, garderIgnores = false): string {
  let s = texte;
  for (const [de, vers] of LIGATURES) s = s.split(de).join(vers);
  let sortie = "";
  for (const c of s) {
    if (SUPPRIME_SET.has(c)) continue;
    sortie += TABLE.get(c) ?? c;
  }
  sortie = sortie.replace(HORS_ALPHABET, " ").trim();
  sortie = ` ${sortie} `;
  sortie = sortie.replace(ARTICLE_ARABE, " ");
  if (!garderIgnores) sortie = sortie.replace(MOTIF_IGNORES_RE, "");
  sortie = sortie.replace(PLURIEL, " $1");
  return sortie.trim();
}

/** Mots d'une saisie : 80 caractères et 8 mots au plus, le surplus est ignoré. */
export const SAISIE_MAX_CARACTERES = 80;
export const SAISIE_MAX_MOTS = 8;

export function motsDeSaisie(saisie: string): string[] {
  const coupee = saisie.slice(0, SAISIE_MAX_CARACTERES);
  let normalise = normaliserTexte(coupee);
  if (normalise === "") normalise = normaliserTexte(coupee, true);
  if (normalise === "") return [];
  return normalise.split(" ").slice(0, SAISIE_MAX_MOTS);
}

// ---------------------------------------------------------------------------
// Version SQL
// ---------------------------------------------------------------------------

/** Littéral SQL d'une constante de ce module (jamais une donnée de requête). */
function litteral(valeur: string): string {
  return `'${valeur.replace(/'/g, "''")}'`;
}

/**
 * Expression SQL équivalente à `normaliserTexte(expr)`. `expr` est une
 * expression SQL CHOISIE PAR NOUS (colonne, alias) — jamais une saisie.
 */
export function sqlNormaliser(expr: string): string {
  let e = `coalesce(${expr}, '')`;
  for (const [de, vers] of LIGATURES) e = `replace(${e}, ${litteral(de)}, ${litteral(vers)})`;
  e = `translate(${e}, ${litteral(TRANSLATE_DE)}, ${litteral(TRANSLATE_VERS)})`;
  e = `(' ' || btrim(regexp_replace(${e}, '[^a-z0-9\u0621-\u064a]+', ' ', 'g')) || ' ')`;
  e = `regexp_replace(${e}, ' ال(?=[\u0621-\u064a]{2})', ' ', 'g')`;
  e = `regexp_replace(${e}, ${litteral(MOTIF_IGNORES)}, '', 'g')`;
  e = `regexp_replace(${e}, ' ([a-z]{3,})[sx](?= )', ' \\1', 'g')`;
  return `btrim(${e})`;
}
