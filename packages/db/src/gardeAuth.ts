/**
 * Garde des migrations d'authentification (DATA-2a) : le schéma auth_app ne s'applique qu'à une base locale
 * (recette, puis serveur à la BASCULE), jamais à Supabase. Deux contrôles : l'adresse de connexion avant toute
 * connexion, puis les marqueurs de la base elle-même. Le SQL porte en plus sa propre garde.
 */
export function refuserUrlSupabase(url: string): void {
  let hote: string;
  try {
    hote = new URL(url).hostname.toLowerCase();
  } catch {
    throw new Error("Migrations auth refusées : adresse de base illisible.");
  }
  // le paramètre « host » d'une chaîne de connexion l'emporte sur l'hôte de l'URL (bibliothèque pg)
  const parametre = new URL(url).searchParams.get("host")?.toLowerCase() ?? "";
  if ([hote, parametre].some((h) => /(^|\.)supabase\.(co|com|net|in)\.?$/.test(h))) {
    throw new Error("Migrations auth refusées : la base visée est chez Supabase.");
  }
}

export const SQL_MARQUEURS_SUPABASE = `
  select exists (select 1 from pg_roles where rolname = 'supabase_admin') or to_regclass('auth.users') is not null
    as supabase
`;
