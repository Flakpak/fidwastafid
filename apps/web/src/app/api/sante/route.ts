import { NextResponse } from "next/server";
import { query } from "@fidwastafid/db";
import { modeAuth } from "@fidwastafid/auth/mode";

/**
 * GET /api/sante — contrôle de santé (SITE-1), hors /api/v1 (route d'infrastructure,
 * comme /api/revalidate). Appelé par le déploiement du serveur et par la surveillance
 * externe. Aucune donnée sensible : version, commit de construction, version de Node, base joignable ou non, fournisseur d'authentification.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  let base: "ok" | "ko" = "ok";
  try {
    await query("select 1");
  } catch {
    base = "ko";
  }
  return NextResponse.json(
    {
      ok: base === "ok",
      version: process.env.APP_VERSION ?? "inconnue",
      commit: process.env.APP_COMMIT ?? "inconnu",
      node: process.version,
      base,
      auth_mode: modeAuth(),
    },
    { status: base === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
