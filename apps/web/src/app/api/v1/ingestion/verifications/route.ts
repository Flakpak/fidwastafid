import { LIMITES } from "../../_lib/ingestion/config.js";
import { candidatsVerification, appliquerDecisions } from "../../_lib/ingestion/handlers.js";
import { routeIngestion } from "../../_lib/ingestion/routeur.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeIngestion(LIMITES.petit, candidatsVerification);
export const POST = routeIngestion(LIMITES.json, appliquerDecisions);
