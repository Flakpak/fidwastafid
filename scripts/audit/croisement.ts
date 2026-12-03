// SRC-HT-0 — Prix barrés gonflés : un même modèle (EAN, SKU ou référence fabricant
// écrite entre parenthèses dans le titre) chez deux enseignes auditées ; signalé
// quand le prix barré d'une enseigne dépasse 2 × le prix le plus bas constaté ailleurs.
// Lit le cache de l'audit uniquement (aucune requête nouvelle si le cache est plein).
// Usage : AUDIT_ETAT=<dossier> tsx scripts/audit/croisement.ts

import { SOURCES, type Brut } from "./src-ht-0.ts";

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
/**
 * Références candidates : EAN, SKU, référence fabricant entre parenthèses dans le titre
 * (« (SM-A065FLBDMWD) »). Les jetons libres du titre (« AC1200 », « DDR5-5600 »,
 * « i7-13700 ») appariaient des produits différents : ils ne sont pas retenus.
 */
function cles(b: Brut): string[] {
  const out = new Set<string>();
  if (b.ean) out.add(b.ean);
  if (b.sku && norm(b.sku).length >= 6 && /\d/.test(b.sku) && /[A-Z]/i.test(b.sku)) out.add(norm(b.sku));
  if (b.sku && /^\d{12,13}$/.test(b.sku)) out.add(b.sku);
  for (const m of b.titre.matchAll(/\(([^()]{5,40})\)/g)) {
    const n = norm(m[1].trim().split(/\s+/)[0]);
    if (n.length >= 7 && /\d/.test(n) && /[A-Z]/.test(n)) out.add(n);
    if (/^\d{13}$/.test(n)) out.add(n);
  }
  return [...out];
}

const index = new Map<string, { site: string; b: Brut }[]>();
for (const s of SOURCES) {
  for (const b of await s.lire()) for (const k of cles(b)) {
    const l = index.get(k) ?? [];
    if (!l.some((x) => x.site === s.site && x.b.url === b.url)) l.push({ site: s.site, b });
    index.set(k, l);
  }
}
let paires = 0;
const gonfles: string[] = [];
const vus = new Set<string>();
for (const [k, l] of index) {
  const sites = new Set(l.map((x) => x.site));
  if (sites.size < 2) continue;
  paires++;
  for (const x of l) {
    if (!x.b.prix_origine || !x.b.prix) continue;
    const ailleurs = l.filter((y) => y.site !== x.site && y.b.prix).map((y) => y.b.prix!);
    const min = Math.min(...ailleurs);
    const cle = `${x.site} ${x.b.url}`;
    const ligne = `${k} | ${x.site} : ${x.b.prix} (barré ${x.b.prix_origine}) | min ailleurs ${min} | ${l.filter((y) => y.site !== x.site).map((y) => `${y.site} ${y.b.prix}`).join(", ")} | ${x.b.titre.slice(0, 60)}`;
    if (!vus.has(cle)) {
      vus.add(cle);
      console.log((x.b.prix_origine > 2 * min ? "GONFLÉ " : "ok     ") + ligne);
      if (x.b.prix_origine > 2 * min) gonfles.push(ligne);
    }
  }
}
console.log(`\nréférences communes à ≥ 2 sites : ${paires} ; prix barrés > 2 × le plus bas ailleurs : ${gonfles.length}`);
