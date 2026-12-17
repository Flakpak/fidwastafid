import { LIMITES } from "../../../../_lib/ingestion/config.js";
import { bilanRun } from "../../../../_lib/ingestion/handlers.js";
import { routeIngestion } from "../../../../_lib/ingestion/routeur.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeIngestion<{ run: string }>(LIMITES.petit, bilanRun);
