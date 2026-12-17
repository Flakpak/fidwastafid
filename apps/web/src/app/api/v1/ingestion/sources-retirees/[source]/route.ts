import { LIMITES } from "../../../_lib/ingestion/config.js";
import { lireSourceRetiree, ecrireSourceRetiree } from "../../../_lib/ingestion/handlers.js";
import { routeIngestion } from "../../../_lib/ingestion/routeur.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeIngestion<{ source: string }>(LIMITES.petit, lireSourceRetiree);
export const PUT = routeIngestion<{ source: string }>(LIMITES.petit, ecrireSourceRetiree);
