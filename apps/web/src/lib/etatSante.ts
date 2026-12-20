/**
 * Éléments de /api/sante qui décrivent la configuration, sans jamais exposer d'adresse ni de secret (DATA-4b).
 *  - base utilisée : « serveur » (base du serveur, réseau interne fws-data 172.30.21.0/24), « supabase » (production actuelle),
 *    « autre » (tout le reste : CI, développement) ;
 *  - stockage des images : « supabase » ou « disque » (STOCKAGE_IMAGES, « supabase » par défaut).
 */
export function baseUtilisee(url: string | undefined): "serveur" | "supabase" | "autre" {
  if (!url) return "autre";
  let hote: string;
  try {
    hote = new URL(url).hostname;
  } catch {
    return "autre";
  }
  if (hote.endsWith(".supabase.co") || hote.endsWith(".supabase.com")) return "supabase";
  if (/^172\.30\.21\.\d{1,3}$/.test(hote)) return "serveur";
  return "autre";
}

export function stockageUtilise(env: Record<string, string | undefined> = process.env): "supabase" | "disque" {
  return env.STOCKAGE_IMAGES === "disque" ? "disque" : "supabase";
}
