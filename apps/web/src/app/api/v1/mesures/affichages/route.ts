import { affichagesSchema, enregistrerAffichages, routeMesure } from "../../_lib/mesures.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/v1/mesures/affichages — offres affichées, en envoi groupé : totaux par jour seulement (amendement 70). */
export const POST = routeMesure("affichages", affichagesSchema, ({ vues }) => enregistrerAffichages(vues));
