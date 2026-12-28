/**
 * SEC-AUTO-2 : toute liste reçue par le site ou par l'ingestion a une taille maximale, administration comprise.
 * Motif : faille grave de zod (GHSA-mrhx-c7xc-m3w5), exploitable par une liste ou un objet sans limite. Reste vrai après zod 4.
 *
 * Lit les sources : chaque z.array / z.record / z.map / z.set / z.unknown / z.any doit porter .max(…) (ou .length(…)) dans sa propre
 * chaîne, ou figurer ci-dessous avec sa raison. Une exception devenue inutile fait échouer l'essai.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = fileURLToPath(new URL("../../..", import.meta.url));
const EXCEPTIONS: Record<string, string> = {
  "packages/schemas/src/common.ts|z.record(z.string(), z.string())": "réponse d'erreur, jamais reçue",
  "packages/schemas/src/common.ts|z.array(itemSchema)": "réponse paginée",
  "packages/schemas/src/deal.ts|z.array(z.string())": "réponse réservée à l'administration (motifsPublicationAuto)",
  "packages/schemas/src/me.ts|z.array(meDealSchema)": "réponse (mesDeals)",
  "packages/schemas/src/vote.ts|z.record(publicIdSchema, voteSensSchema)": "réponse (mes votes)",
  "apps/web/src/app/api/v1/_lib/ingestion/schemas.ts|z.record(z.unknown())": "un deal archivé : signé, corps plafonné, puis relu champ par champ par validateDeal",
  "apps/web/src/app/api/v1/_lib/ingestion/schemas.ts|z.unknown()": "événements : signés, corps plafonné, puis relus par validerEvenements",
};
/** Seuls fichiers autorisés à lire un corps de requête : tout le reste passe par eux, donc par un schéma. */
const LECTEURS = ["apps/web/src/app/api/v1/_lib/validation.ts", "apps/web/src/app/api/v1/_lib/ingestion/auth.ts", "apps/web/src/app/api/v1/admin/deals/[publicId]/image/route.ts", "apps/web/src/app/api/v1/deals/route.ts"];

let echecs = 0;
const check = (nom: string, ok: boolean) => { console.log(`${ok ? "  ok  -" : "FAIL  -"} ${nom}`); if (!ok) echecs++; };

/** Position qui suit la parenthèse fermante de celle ouverte en `i` (chaînes et expressions régulières simples ignorées). */
function finParenthese(t: string, i: number): number {
  let n = 0;
  for (let k = i; k < t.length; k++) {
    const c = t[k];
    if (c === '"' || c === "'" || c === "`") { for (k++; k < t.length && t[k] !== c; k++) if (t[k] === "\\") k++; continue; }
    if (c === "/" && /[(,]\s*$/.test(t.slice(Math.max(0, k - 3), k))) { let classe = false; for (k++; k < t.length && (classe || t[k] !== "/"); k++) { if (t[k] === "\\") k++; else if (t[k] === "[") classe = true; else if (t[k] === "]") classe = false; } continue; }
    if (c === "(") n++;
    else if (c === ")" && --n === 0) return k + 1;
  }
  return t.length;
}
export function listesSansLimite(source: string): string[] {
  const t = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
  const trouvees: string[] = [];
  for (const m of t.matchAll(/\bz\s*\.\s*(array|record|map|set|unknown|any)\s*\(|\.array\s*\(\s*\)/g)) {
    const debut = m.index;
    let k = finParenthese(t, t.indexOf("(", debut));
    const expression = t.slice(debut, k).replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");
    let bornee = false;
    // suite de la chaîne : .min(1).max(100).optional()…
    for (let s; (s = /^\s*\.\s*(\w+)\s*\(/.exec(t.slice(k))); k = finParenthese(t, k + s[0].length - 1)) if (["max", "length"].includes(s[1]!)) bornee = true;
    if (!bornee) trouvees.push(expression);
  }
  // z.unknown() à l'intérieur d'une liste déjà signalée : compté une fois
  return trouvees.filter((e, i) => !(e === "z.unknown()" && i > 0 && trouvees[i - 1]!.includes(e) && trouvees[i - 1] !== e));
}

// le contrôle lui-même
check("liste sans limite : vue", listesSansLimite("const a = z.object({ ids: z.array(z.string().max(5)) })").length === 1);
check("limite dans la chaîne, sur plusieurs lignes : admise", listesSansLimite('z\n  .array(z.object({ a: z.string().regex(/^[)(]$/, "x)") }))\n  .min(1)\n  .max(300)').length === 0);
check("limite de l'élément, pas de la liste : vue", listesSansLimite("z.array(z.string()).optional()").length === 1 && listesSansLimite("z.string().max(3).array()").length === 1);
check("commentaire ignoré, dictionnaire vu", listesSansLimite("// z.array(x)\n/* z.array(y) */ z.record(z.string())").length === 1);

function* fichiers(d: string): Generator<string> {
  for (const e of readdirSync(join(racine, d), { withFileTypes: true })) {
    if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "dist") yield* fichiers(`${d}/${e.name}`); }
    else if (/\.(ts|tsx|mts|mjs|js)$/.test(e.name) && !e.name.endsWith(".d.ts")) yield `${d}/${e.name}`;
  }
}
const servies = new Set<string>();
let lus = 0;
for (const f of [...fichiers("apps/web/src"), ...["auth", "db", "ingestion", "robot", "schemas"].flatMap((p) => [...fichiers(`packages/${p}`)])]) {
  const t = readFileSync(join(racine, f), "utf8");
  lus++;
  if (/from\s+["']zod["']/.test(t)) for (const e of listesSansLimite(t)) {
    const cle = `${f}|${e}`;
    if (cle in EXCEPTIONS) servies.add(cle);
    else check(`${f} : ${e.slice(0, 80)} n'a pas de taille maximale`, false);
  }
  if (f.startsWith("apps/web/src/") && /\b(request|req)\s*\.\s*(json|text|formData|arrayBuffer|blob|body)\b/.test(t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")) && !LECTEURS.includes(f)) check(`${f} lit un corps de requête hors des lecteurs contrôlés`, false);
}
check(`fichiers lus : ${lus}`, lus > 100);
for (const c of Object.keys(EXCEPTIONS)) check(`exception utile : ${c}`, servies.has(c));
if (echecs) { console.error(`${echecs} échec(s)`); process.exit(1); }
console.log("listes reçues : toutes ont une taille maximale");
