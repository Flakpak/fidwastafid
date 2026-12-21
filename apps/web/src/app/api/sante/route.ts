import { NextResponse } from "next/server";
import { query } from "@fidwastafid/db";
import { modeAuth } from "@fidwastafid/auth/mode";
import { ingestionActive, ingestionConfigOk } from "../v1/_lib/ingestion/config.js";
import { baseUtilisee, stockageUtilise } from "../../../lib/etatSante.js";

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
  // API d'ingestion (amendement 57) : « off » par défaut ; « on » sans INGESTION_DATABASE_URL ou sans clé de
  // signature = configuration absente, signalée ici (les routes répondent 503).
  const ingestion: "off" | "ok" | "config_absente" = !ingestionActive() ? "off" : ingestionConfigOk() ? "ok" : "config_absente";
  const sain = base === "ok" && ingestion !== "config_absente";
  return NextResponse.json(
    {
      ok: sain,
      version: process.env.APP_VERSION ?? "inconnue",
      commit: process.env.APP_COMMIT ?? "inconnu",
      node: process.version,
      base,
      auth_mode: modeAuth(),
      // DATA-4b : configuration réellement utilisée (jamais d'adresse ni de secret)
      base_utilisee: baseUtilisee(process.env.DATABASE_URL),
      stockage_images: stockageUtilise(),
      ingestion,
    },
    { status: sain ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
