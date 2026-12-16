import { generatePublicId } from "@fidwastafid/schemas";
import type { query as Requete } from "@fidwastafid/db";

export interface LigneProfil {
  public_id: string;
  pseudo: string;
}

/** Crée la ligne public.users d'un compte (idempotent). Pseudo vide ou déjà pris : membre-XXXXXX. */
export async function creerProfil(query: typeof Requete, id: string, pseudo: string): Promise<LigneProfil> {
  const publicId = generatePublicId();
  const defaut = `membre-${publicId.slice(0, 6)}`;
  const rows = await query<LigneProfil>(
    `insert into users (id, public_id, pseudo)
     values ($1, $2, case when exists (select 1 from users where pseudo = $3) then $4 else $3 end)
     on conflict (id) do update set id = users.id
     returning public_id, pseudo`,
    [id, publicId, pseudo.trim() || defaut, defaut]
  );
  const row = rows[0];
  if (!row) throw new Error("Provisioning utilisateur échoué sans erreur SQL — ne devrait pas arriver.");
  return row;
}
