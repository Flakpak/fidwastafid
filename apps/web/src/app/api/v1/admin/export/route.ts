import { NextResponse } from "next/server";
import { requireAdmin } from "@fidwastafid/auth";
import { withAuthErrors } from "../../_lib/errors.js";
import { exporterCsv, lireParametres } from "../../_lib/export.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/admin/export?vue=…&filtres… — requireAdmin. Trente-huitième
 * amendement (lot DATA-1) : export CSV de la couche analytique, réservé à
 * l'administrateur, tracé dans journal_audit (compte, vue, filtres, lignes).
 * Sous /api/v1 comme toute route qui appelle packages/auth (CONTRAT-V1 §5).
 */
export const GET = withAuthErrors(async (request: Request): Promise<NextResponse> => {
  const admin = await requireAdmin(request);
  const parametres = lireParametres(new URL(request.url));
  if ("erreur" in parametres) return parametres.erreur;
  return exporterCsv({ ...parametres, adminId: admin.id });
});
