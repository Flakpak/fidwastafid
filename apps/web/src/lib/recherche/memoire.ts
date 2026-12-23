import type { Corpus } from "./corpus.js";
import type { Morceau } from "./plan.js";

/**
 * Comparaison en mémoire : mêmes plans et mêmes règles que le SQL de
 * `sql.ts` (mots entiers, expressions côte à côte, début de mot, rayons).
 * Une offre correspond à un plan si elle correspond à TOUS ses morceaux ; à
 * la recherche si elle correspond à un plan au moins.
 */

function marquer(masque: Uint8Array, positions: readonly number[] | undefined): void {
  if (!positions) return;
  for (let i = 0; i < positions.length; i++) masque[positions[i] as number] = 1;
}

function masqueMorceau(c: Corpus, m: Morceau): Uint8Array {
  const masque = new Uint8Array(c.n);
  for (const phrase of m.phrases) {
    if (m.prefixe) {
      // Début de mot : tout mot du corpus qui commence par la saisie.
      for (const [mot, positions] of c.mots) if (mot.startsWith(phrase)) marquer(masque, positions);
    } else if (!phrase.includes(" ")) {
      marquer(masque, c.mots.get(phrase));
    } else {
      // Expression : mots côte à côte, bornés par des espaces.
      const premier = phrase.slice(0, phrase.indexOf(" "));
      const candidats = c.mots.get(premier);
      if (!candidats) continue;
      const motif = ` ${phrase} `;
      for (let i = 0; i < candidats.length; i++) {
        const p = candidats[i] as number;
        if ((c.h[p] as string).includes(motif)) masque[p] = 1;
      }
    }
  }
  for (const r of m.rayons) marquer(masque, c.rayons.get(r));
  return masque;
}

/** Identifiants des offres du corpus qui correspondent à l'un des plans. */
export function trouverIds(c: Corpus, plans: readonly (readonly Morceau[])[]): string[] {
  const total = new Uint8Array(c.n);
  for (const plan of plans) {
    if (plan.length === 0) continue;
    let masque: Uint8Array | null = null;
    for (const m of plan) {
      const mm = masqueMorceau(c, m);
      if (masque === null) masque = mm;
      else for (let i = 0; i < c.n; i++) masque[i] = (masque[i] as number) & (mm[i] as number);
    }
    if (masque) for (let i = 0; i < c.n; i++) if (masque[i]) total[i] = 1;
  }
  const ids: string[] = [];
  for (let i = 0; i < c.n; i++) if (total[i]) ids.push(c.ids[i] as string);
  return ids;
}

/** Nombre d'offres trouvées (sans construire la liste). */
export function compterIds(c: Corpus, plans: readonly (readonly Morceau[])[]): number {
  return trouverIds(c, plans).length;
}
