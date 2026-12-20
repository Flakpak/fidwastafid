import { LIMITES } from "../../../_lib/ingestion/config.js";
import { runsJour } from "../../../_lib/ingestion/handlers.js";
import { routeIngestionSimple } from "../../../_lib/ingestion/routeur.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeIngestionSimple(LIMITES.petit, runsJour);
