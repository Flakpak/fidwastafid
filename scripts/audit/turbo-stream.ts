// SRC-HT-0 — Décodage du flux turbo-stream (Remix / Shopify Hydrogen) embarqué
// dans le HTML d'une page (window.__remixContext.streamController.enqueue(...)).
// Lecture seule, aucune requête : prend le HTML déjà lu.

/** Racine des données du loader, réhydratée depuis le tableau à plat. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON non typé servi par des sites tiers (audit ponctuel).
type Json = any;
export function decoderTurbo(html: string): Json {
  const morceaux = [...html.matchAll(/enqueue\(("(?:[^"\\]|\\.)*")\)/g)].map((m) => JSON.parse(m[1])).join("");
  const plat: Json[] = JSON.parse(morceaux.split("\n")[0]);
  const memo = new Map<number, Json>();
  const h = (i: Json): Json => {
    if (typeof i !== "number") return i;
    if (i < 0) return i === -7 ? null : undefined;
    if (memo.has(i)) return memo.get(i);
    const v = plat[i];
    if (Array.isArray(v)) {
      const a: Json[] = [];
      memo.set(i, a);
      for (const x of v) a.push(h(x));
      return a;
    }
    if (v && typeof v === "object") {
      const o: Record<string, Json> = {};
      memo.set(i, o);
      for (const [k, x] of Object.entries(v)) o[plat[Number(k.slice(1))]] = h(x);
      return o;
    }
    return v;
  };
  return h(0);
}

/** Objets produit Shopify (handle + title + prix) trouvés dans les données. */
export function produitsShopify(racine: Json): Json[] {
  const out: Json[] = [];
  const vus = new Set<string>();
  const parcourus = new Set<Json>();
  const visiter = (o: Json) => {
    if (!o || typeof o !== "object" || parcourus.has(o)) return;
    parcourus.add(o);
    if (Array.isArray(o)) return o.forEach(visiter);
    if (typeof o.handle === "string" && o.title && (o.variants || o.selectedOrFirstAvailableVariant || o.priceRange) && !vus.has(o.handle)) {
      vus.add(o.handle);
      out.push(o);
    }
    for (const v of Object.values(o)) visiter(v);
  };
  visiter(racine);
  return out;
}

/** Clé de pagination de la collection (curseur suivant), ou null. */
export function curseurSuivant(racine: Json): string | null {
  let trouve: string | null = null;
  const parcourus = new Set<Json>();
  const visiter = (o: Json) => {
    if (trouve || !o || typeof o !== "object" || parcourus.has(o)) return;
    parcourus.add(o);
    if (o.hasNextPage === true && typeof o.endCursor === "string") trouve = o.endCursor;
    for (const v of Object.values(o)) visiter(v);
  };
  visiter(racine);
  return trouve;
}
