import { NextResponse } from "next/server";
import { query } from "@fidwastafid/db";
import { requireAdmin } from "@fidwastafid/auth";
import { apiError, withAuthErrors } from "../../../../_lib/errors.js";
import { apresEcritureDeals } from "../../../../../../../lib/cacheDonnees.js";
import { DEAL_ADMIN_SELECT, DEAL_FROM, toDealAdmin, type DealAdminRow } from "../../../../_lib/deals.js";
import { logAudit } from "../../../../_lib/audit.js";
import { clientRobot } from "../../../../_lib/robot.js";
import { recupererImageDepuisLien } from "../../../../_lib/imageDepuisLien.js";
import { processAndStoreDealImage, InvalidImageError, ImageProcessingError } from "../../../../_lib/dealImage.js";

export const runtime = "nodejs";

type Context = { params: Promise<{ publicId: string }> };

/**
 * POST /api/v1/admin/deals/:publicId/image-depuis-lien — requireAdmin
 * (CONTRAT-V1 §4, troisième amendement conscient du 19/07/2026) : récupère
 * l'image produit depuis le `lien` existant du deal, pour rattraper les
 * deals collectés sans photo (pipeline auto_draft, ou deals déjà publiés
 * sans image — aucun filtre de statut ici, volontaire).
 *
 * Aucune transaction Postgres ouverte pendant le fetch/traitement externe
 * (page + image + sharp peuvent prendre plusieurs secondes) — le pool est
 * dimensionné à 2 connexions pour du serverless (packages/db/src/client.ts),
 * un verrou tenu tout ce temps affamerait le reste du service. Lecture puis
 * écriture séparées, pas de FOR UPDATE.
 *
 * Requêtes vers le site du lien : client du robot (lot BOT-1b, voir
 * _lib/robot.ts et _lib/imageDepuisLien.ts) — User-Agent du robot, robots.txt,
 * une seconde par site, arrêt au premier refus. Signées avec la clé du site
 * (BOT-2) ; sans clé, rien n'est envoyé.
 */
export const POST = withAuthErrors<Context>(async (request, { params }) => {
  const admin = await requireAdmin(request);
  const { publicId } = await params;

  const rows = await query<{ id: string; lien: string | null; image_key: string | null }>(
    "select id, lien, image_key from deals where public_id = $1",
    [publicId]
  );
  const deal = rows[0];
  if (!deal) return apiError("NOT_FOUND", "Deal introuvable.");
  if (!deal.lien) return apiError("VALIDATION_ERROR", "Ce deal n'a pas de lien.");

  const recuperation = await recupererImageDepuisLien(deal.lien, clientRobot());
  if (!recuperation.ok) return apiError("VALIDATION_ERROR", recuperation.message);
  const imageBuffer = recuperation.image;

  let imageKey: string;
  try {
    imageKey = await processAndStoreDealImage(publicId, imageBuffer);
  } catch (err) {
    if (err instanceof InvalidImageError) return apiError("VALIDATION_ERROR", "Image introuvable ou invalide.");
    if (err instanceof ImageProcessingError) return apiError("VALIDATION_ERROR", "Traitement de l'image impossible.");
    throw err;
  }

  await query("update deals set image_key = $1, updated_at = now() where id = $2", [imageKey, deal.id]);

  await logAudit({
    adminId: admin.id,
    action: "update_image_depuis_lien",
    cibleType: "deal",
    cibleId: publicId,
    details: { avant: deal.image_key, apres: imageKey, lien: deal.lien },
  });

  const updated = await query<DealAdminRow>(`select ${DEAL_ADMIN_SELECT} ${DEAL_FROM} where d.id = $1`, [deal.id]);
  const result = updated[0];
  if (!result) throw new Error("Deal introuvable juste après mise à jour — ne devrait pas arriver.");

  return apresEcritureDeals(NextResponse.json(toDealAdmin(result)), [publicId]);
});
