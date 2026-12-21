import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "../errors.js";
import { authentifier, Refus, type Appelant } from "./auth.js";
import { ingestionActive, ingestionConfigOk } from "./config.js";

export type Contexte<P> = { params: Promise<P> };

export type Appel<P> = {
  request: Request;
  params: P;
  appelant: Appelant;
  corps: Buffer;
};

/**
 * Enveloppe commune des routes d'ingestion :
 *  1. interrupteur « off » (défaut) → 404 partout, sans rien lire ni authentifier ;
 *  2. configuration absente alors que l'interrupteur est « on » → 503 ;
 *  3. authentification (jeton, horodatage, nonce, signature, limitation) ;
 *  4. erreurs non prévues → 500 générique, détail au journal du serveur.
 */
export function routeIngestion<P = Record<string, never>>(
  max: number,
  handler: (appel: Appel<P>) => Promise<NextResponse>
) {
  return async (request: Request, contexte: Contexte<P>): Promise<NextResponse> => {
    if (!ingestionActive()) return apiError("NOT_FOUND", "Introuvable.");
    if (!ingestionConfigOk()) {
      console.error("[ingestion] INGESTION_DATABASE_URL ou INGESTION_CLE_SIGNATURE absent alors que INGESTION_ACTIVE vaut « on »");
      return NextResponse.json({ error: { code: "UNAVAILABLE", message: "Service indisponible." } }, { status: 503 });
    }
    try {
      const { appelant, corps } = await authentifier(request, max);
      const params = await contexte.params;
      return await handler({ request, params, appelant, corps });
    } catch (err) {
      if (err instanceof Refus) return err.reponse;
      console.error("[ingestion] erreur :", err instanceof Error ? err.message : err);
      return NextResponse.json({ error: { code: "INTERNAL", message: "Erreur interne." } }, { status: 500 });
    }
  };
}

/**
 * Route sans paramètre de chemin : Next exige alors un gestionnaire à un seul argument (RouteContext absent du type).
 */
export function routeIngestionSimple(max: number, handler: (appel: Appel<Record<string, never>>) => Promise<NextResponse>) {
  const route = routeIngestion<Record<string, never>>(max, handler);
  const aucun: Contexte<Record<string, never>> = { params: Promise.resolve({}) };
  return async (request: Request): Promise<NextResponse> => route(request, aucun);
}

/** Chemin d'un champ en cause : verifications[12].offre.prix. */
export function cheminChamp(chemin: (string | number)[]): string {
  if (chemin.length === 0) return "_";
  return chemin.reduce<string>((acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${p}` : p), "");
}

/** Motif du refus sans la valeur reçue : les messages de zod (« received 'x' ») la citent parfois. */
function motifSansValeur(i: z.ZodIssue): string {
  switch (i.code) {
    case "invalid_type":
      return `type invalide (attendu : ${i.expected})`;
    case "too_big":
    case "too_small":
      return "valeur ou longueur hors limites";
    case "invalid_enum_value":
    case "invalid_literal":
      return "valeur non admise";
    case "invalid_string":
      return "format invalide";
    case "unrecognized_keys":
      return "clé non admise";
    default:
      return "valeur invalide";
  }
}

/** Corps JSON validé par zod : 400 VALIDATION_ERROR avec le détail par champ. */
export function lireJson<T extends z.ZodTypeAny>(corps: Buffer, schema: T): { ok: true; data: z.infer<T> } | { ok: false; reponse: NextResponse } {
  let brut: unknown;
  try {
    brut = JSON.parse(corps.toString("utf8"));
  } catch {
    return { ok: false, reponse: apiError("VALIDATION_ERROR", "Corps JSON invalide.") };
  }
  const r = schema.safeParse(brut);
  if (r.success) return { ok: true, data: r.data };
  const fields: Record<string, string> = {};
  for (const i of r.error.issues.slice(0, 20)) fields[cheminChamp(i.path)] = motifSansValeur(i);
  // Le journal du pipeline n'affiche que le message : les chemins (jamais les valeurs) y figurent.
  const chemins = Object.keys(fields);
  const message = `Corps invalide : ${chemins.slice(0, 5).join(", ")}${chemins.length > 5 ? `, … (${chemins.length} champs)` : ""}.`;
  return { ok: false, reponse: apiError("VALIDATION_ERROR", message, fields) };
}

export const runDepuisChemin = (valeur: string): number | null => (/^[1-9]\d{0,17}$/.test(valeur) ? Number(valeur) : null);
