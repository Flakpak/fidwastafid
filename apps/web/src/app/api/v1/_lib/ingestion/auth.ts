import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { egalTempsConstant, empreinteJeton, horodatageAcceptable, sha256Hex, signer } from "@fidwastafid/ingestion/lib/signature.mjs";
import { apiError } from "../errors.js";
import { cleSignature, cleSignaturePrecedente, FENETRE_MINUTES, poolIngestion, REQUETES_PAR_FENETRE } from "./config.js";

/**
 * Authentification d'un appel d'ingestion : jeton + horodatage + nonce + signature.
 * Tout refus d'authentification renvoie le MÊME 401 (aucune indication à l'appelant) ; la cause exacte
 * va au journal du serveur, sans jamais y mettre ni le jeton ni la signature.
 */
export class Refus extends Error {
  constructor(
    public readonly reponse: NextResponse,
    public readonly cause_: string
  ) {
    super(cause_);
  }
}

function refuser401(cause: string): never {
  console.warn(`[ingestion] refus d'authentification : ${cause}`);
  throw new Refus(apiError("UNAUTHENTICATED", "Authentification requise."), cause);
}

/** Lit le corps jusqu'à `max` octets, et s'arrête dès la limite dépassée (jamais tout le corps en mémoire). */
export async function lireCorpsLimite(request: Request, max: number): Promise<Buffer> {
  const annonce = request.headers.get("content-length");
  if (annonce !== null) {
    if (!/^\d+$/.test(annonce)) throw trop_gros("taille annoncée invalide");
    if (Number(annonce) > max) throw trop_gros(`taille annoncée ${annonce} > ${max}`);
  }
  if (!request.body) return Buffer.alloc(0);
  const lecteur = request.body.getReader();
  const morceaux: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await lecteur.cancel().catch(() => {});
      throw trop_gros(`corps > ${max} octets (lecture arrêtée)`);
    }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux);
}

function trop_gros(cause: string): Refus {
  console.warn(`[ingestion] corps refusé : ${cause}`);
  return new Refus(
    NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "Corps trop volumineux." } }, { status: 413 }),
    cause
  );
}

export type Appelant = { jetonId: string; nom: string };

/**
 * @param max taille maximale du corps de cette route
 * @param maintenantS horloge (secondes UNIX), injectable pour les essais
 */
export async function authentifier(request: Request, max: number, maintenantS = Math.floor(Date.now() / 1000)): Promise<{ appelant: Appelant; corps: Buffer }> {
  const url = new URL(request.url);
  const chemin = url.pathname + url.search;

  // 1. En-têtes et taille annoncée, AVANT de lire le corps.
  const auth = request.headers.get("authorization") ?? "";
  const horodatage = request.headers.get("x-fws-horodatage") ?? "";
  const nonce = request.headers.get("x-fws-nonce") ?? "";
  const signature = request.headers.get("x-fws-signature") ?? "";
  const jeton = /^Bearer ([A-Za-z0-9_\-.~+/=]{20,200})$/.exec(auth)?.[1];
  if (!jeton) refuser401("en-tête Authorization absent ou mal formé");
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) refuser401("nonce absent ou mal formé");
  if (!/^[0-9a-f]{64}$/.test(signature)) refuser401("signature absente ou mal formée");
  if (!horodatageAcceptable(horodatage, maintenantS)) refuser401(`horodatage hors tolérance ou mal formé`);

  // 2. Corps, limité.
  const corps = await lireCorpsLimite(request, max);

  // 3. Signature, en temps constant, avec la clé courante puis, pendant une rotation, la précédente.
  const cles = [cleSignature(), cleSignaturePrecedente()].filter((c): c is string => Boolean(c));
  const params = { methode: request.method, chemin, horodatage, nonce, corps };
  let valide = false;
  for (const cle of cles) valide = egalTempsConstant(signer(cle, params), signature) || valide;
  if (!valide) refuser401("signature invalide (méthode, chemin, horodatage, nonce ou corps modifié)");

  // 4. Jeton : toutes les empreintes actives sont comparées, en temps constant, sans sortie anticipée.
  const pool = poolIngestion();
  const { rows } = await pool.query<{ id: string; nom: string; empreinte: string }>("select id::text, nom, empreinte from ingestion_jetons where actif");
  const attendue = Buffer.from(empreinteJeton(jeton as string));
  let trouve: { id: string; nom: string } | null = null;
  for (const r of rows) {
    const b = Buffer.from(r.empreinte);
    if (b.length === attendue.length && timingSafeEqual(b, attendue)) trouve = { id: r.id, nom: r.nom };
  }
  if (!trouve) refuser401("jeton inconnu ou révoqué");

  // 5. Nonce à usage unique (clé primaire) : un nonce déjà vu est refusé.
  const insere = await pool.query("insert into ingestion_nonces (nonce, jeton_id) values ($1, $2) on conflict (nonce) do nothing", [nonce, trouve.id]);
  if (insere.rowCount === 0) refuser401("nonce déjà utilisé (rejeu)");

  // 6. Limitation : 1 200 requêtes par 10 minutes et par jeton (chaque appel authentifié laisse un nonce).
  const { rows: compte } = await pool.query<{ n: number }>(
    "select count(*)::int as n from ingestion_nonces where jeton_id = $1 and recu_le > now() - make_interval(mins => $2)",
    [trouve.id, FENETRE_MINUTES]
  );
  if ((compte[0]?.n ?? 0) > REQUETES_PAR_FENETRE) {
    console.warn(`[ingestion] jeton ${trouve.nom} : limite de ${REQUETES_PAR_FENETRE} requêtes par ${FENETRE_MINUTES} minutes dépassée`);
    // Retry-After : secondes avant que le plus ancien nonce compté ne sorte de la fenêtre.
    const { rows: ancien } = await pool.query<{ s: number }>(
      "select greatest(1, ceil(extract(epoch from (min(recu_le) + make_interval(mins => $2) - now()))))::int as s from ingestion_nonces where jeton_id = $1 and recu_le > now() - make_interval(mins => $2)",
      [trouve.id, FENETRE_MINUTES]
    );
    const reponse = apiError("RATE_LIMITED", "Trop de requêtes.");
    reponse.headers.set("Retry-After", String(ancien[0]?.s ?? FENETRE_MINUTES * 60));
    throw new Refus(reponse, "limitation");
  }
  await pool.query("update ingestion_jetons set dernier_usage = now() where id = $1", [trouve.id]);

  return { appelant: { jetonId: trouve.id, nom: trouve.nom }, corps };
}

export { sha256Hex };
