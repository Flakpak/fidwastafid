/**
 * Stockage Supabase simulé en mémoire (DATA-3a, phase 5).
 *
 * Tout appel vers `${SUPABASE_URL}/storage/v1/…` est servi ici : aucun objet n'est écrit dans le bucket
 * `deals-images` du projet réel (avant ce lot, la CI y réécrivait chaque nuit un objet de test). Un appel de
 * stockage que la simulation ne sait pas servir fait ÉCHOUER l'essai (jamais de repli vers le réseau).
 * Les appels d'authentification (`/auth/v1/…`) ne sont pas touchés : la connexion du compte de test reste réelle.
 */
export type StockageSimule = {
  objets: Map<string, Uint8Array>;
  appels: { methode: string; chemin: string }[];
  /** Appels de stockage que la simulation n'a pas su servir : doit rester vide. */
  nonServis: string[];
  restaurer: () => void;
};

export function installerStockageSimule(supabaseUrl: string): StockageSimule {
  const objets = new Map<string, Uint8Array>();
  const appels: { methode: string; chemin: string }[] = [];
  const nonServis: string[] = [];
  const fetchReel = globalThis.fetch;
  const prefixe = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/`;
  const json = (status: number, corps: unknown) =>
    new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });

  globalThis.fetch = (async (entree: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entree instanceof Request ? entree.url : entree);
    if (!url.startsWith(prefixe)) return fetchReel(entree, init);
    const methode = (init?.method ?? (entree instanceof Request ? entree.method : "GET")).toUpperCase();
    const chemin = url.slice(prefixe.length);
    appels.push({ methode, chemin });
    // object/{bucket}/{clé} (authentifié) ou object/public/{bucket}/{clé}
    const m = /^object\/(?:public\/)?([^/]+)\/(.+)$/.exec(chemin);
    if (!m) {
      nonServis.push(`${methode} ${chemin}`);
      throw new Error(`stockage simulé : appel non pris en charge ${methode} ${chemin}`);
    }
    const cle = `${m[1]}/${m[2]}`;
    if (methode === "POST" || methode === "PUT") {
      const corps = init?.body;
      const octets = corps instanceof Uint8Array ? corps : corps ? new Uint8Array(await new Response(corps as BodyInit).arrayBuffer()) : new Uint8Array();
      const upsert = new Headers(init?.headers).get("x-upsert") === "true";
      if (objets.has(cle) && !upsert) return json(409, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
      objets.set(cle, octets);
      return json(200, { Key: cle });
    }
    if (methode === "GET" || methode === "HEAD") {
      const octets = objets.get(cle);
      if (!octets) return json(404, { statusCode: "404", error: "not_found", message: "Object not found" });
      return new Response(methode === "HEAD" ? null : new Uint8Array(octets), {
        status: 200,
        headers: { "Content-Type": "image/webp", "Content-Length": String(octets.length) },
      });
    }
    if (methode === "DELETE") {
      // Comportement réel observé (05/08/2026, purger-images.mjs) : clé absente → HTTP 400, code NoSuchKey.
      if (!objets.delete(cle)) return json(400, { statusCode: "404", code: "NoSuchKey", error: "not_found", message: "Object not found" });
      return json(200, { message: "Successfully deleted" });
    }
    nonServis.push(`${methode} ${chemin}`);
    throw new Error(`stockage simulé : méthode non prise en charge ${methode} ${chemin}`);
  }) as typeof fetch;

  return { objets, appels, nonServis, restaurer: () => void (globalThis.fetch = fetchReel) };
}
