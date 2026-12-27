import { clicRepete, clicSchema, enregistrerClic, paysDeLaRequete, routeMesure } from "../../_lib/mesures.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/v1/mesures/clics — un clic vers une enseigne (amendement 70). Envoyé par le site lui-même, réponse vide. */
export const POST = routeMesure("clics", clicSchema, async (clic, request) => {
  if (!clicRepete(clic, request)) await enregistrerClic(clic, paysDeLaRequete(request));
});
