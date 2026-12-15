/**
 * MESURE-1 : mesure d'audience sans cookie par Cloudflare Web Analytics.
 * Le jeton du site est une valeur publique (présente dans le HTML servi) : variable
 * `NEXT_PUBLIC_CF_ANALYTICS_TOKEN`, fixée à la construction de l'image. Jeton vide : aucune balise
 * (recette, développement, désactivation de la mesure).
 * L'injection automatique de Cloudflare reste désactivée : une seule balise, posée ici, avec le nonce.
 */
export const SCRIPT_MESURE = "https://static.cloudflareinsights.com/beacon.min.js";

export interface BaliseMesure {
  src: string;
  "data-cf-beacon": string;
  nonce: string | undefined;
}

export function baliseMesure(jeton: string | undefined, nonce: string | undefined): BaliseMesure | null {
  const j = (jeton ?? "").trim();
  if (!j) return null;
  return { src: SCRIPT_MESURE, "data-cf-beacon": JSON.stringify({ token: j }), nonce };
}
