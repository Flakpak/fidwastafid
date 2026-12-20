import { LIMITES } from "../../../../../_lib/ingestion/config.js";
import { lancerEtape } from "../../../../../_lib/ingestion/handlers.js";
import { routeIngestion } from "../../../../../_lib/ingestion/routeur.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = routeIngestion<{ run: string; etape: string }>(LIMITES.petit, lancerEtape);
