import { query } from "@fidwastafid/db";
import { PUBLIC_STATUTS } from "../../../api/v1/_lib/deals.js";

/**
 * Partagé par les deux routes de service d'image de deal
 * ([publicId]/route.ts — WebP visiteurs, [publicId]/[version]/og.jpg/route.ts
 * — JPEG aperçus sociaux) : même résolution public_id -> image_key, une
 * seule fois.
 */
export const PUBLIC_ID_RE = /^[a-z0-9]{10}$/;

/**
 * Retourne la clé d'image d'un deal, ou null si le public_id est invalide,
 * le deal introuvable, ou sans photo. Publiés et expirés seulement (URL vivante
 * à vie, CONTRAT-V1 §1) : l'image d'un deal non publié n'est pas exposée
 * (trente-troisième amendement) ; l'admin passe par
 * /api/v1/admin/deals/:publicId/image.
 *
 * `supprime_le is null` (lot 1) — cette route n'est protégée par aucune
 * auth (URL publique, `/img/deals/[publicId]`) : un deal supprimé n'y garde
 * pas son image accessible par devinette d'URL, comme partout ailleurs.
 *
 * `image_purgee_le is null` (lot 4) — le fichier Storage a pu être effacé
 * pour de bon (`apps/pipeline/purger-images.mjs`) alors qu'`image_key`
 * reste en base comme trace historique ; sans ce filtre, une restauration
 * après purge ferait tenter cette route de servir un fichier qui n'existe
 * plus.
 */
export async function resolveDealImageKey(publicId: string): Promise<string | null> {
  if (!PUBLIC_ID_RE.test(publicId)) return null;
  const rows = await query<{ image_key: string | null }>(
    "select image_key from deals where public_id = $1 and statut = any($2) and supprime_le is null and image_purgee_le is null",
    [publicId, [...PUBLIC_STATUTS]]
  );
  return rows[0]?.image_key ?? null;
}
