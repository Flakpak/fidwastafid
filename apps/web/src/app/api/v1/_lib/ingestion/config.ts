import { Pool } from "pg";

/**
 * Configuration de l'API d'ingestion (amendement 57). Tout est lu à l'appel, jamais à l'import :
 * l'interrupteur doit pouvoir être relu par les essais, et le build n'a besoin d'aucun secret.
 */

/** Interrupteur : « off » par défaut. Seule la valeur « on » ouvre les routes ; le reste → 404 partout. */
export const ingestionActive = (): boolean => process.env.INGESTION_ACTIVE === "on";

/** Pool dédié, rôle fws_ingestion (INGESTION_DATABASE_URL), séparé du pool du site. */
export const ingestionConfigOk = (): boolean => Boolean(process.env.INGESTION_DATABASE_URL && cleSignature());

/** Clé HMAC de signature (génération et rotation sur le serveur, jamais dans le dépôt). */
export function cleSignature(): string | null {
  return process.env.INGESTION_CLE_SIGNATURE || null;
}
/** Clé précédente, acceptée pendant une rotation de clé. */
export function cleSignaturePrecedente(): string | null {
  return process.env.INGESTION_CLE_SIGNATURE_PRECEDENTE || null;
}

// Limites de taille (phase 1.2 : plus gros dépôt observé 1,98 Mo = archive + trace de Biougnach ; limite = le double).
export const LIMITES = {
  depot: 4 * 1024 * 1024,
  image: 2 * 1024 * 1024,
  description: 16 * 1024,
  json: 2 * 1024 * 1024,
  petit: 64 * 1024,
} as const;

/** Nombre maximal d'éléments : le double du maximum observé sur les runs des 15, 16 et 17/12 (1 619 deals, 3 783 relevés). */
export const MAX_ELEMENTS = { archive: 3238, releves: 7566 } as const;

/** 1 200 requêtes par 10 minutes et par jeton : jusqu'à 100 images par source, plus les lectures d'état. */
export const REQUETES_PAR_FENETRE = 1200;
export const FENETRE_MINUTES = 10;
/** Au-delà de cette part d'une limite (éléments, octets), une ligne du résumé le signale avant que la limite ne soit atteinte. */
export const SEUIL_ALERTE_LIMITE = 0.8;
/** Attente du verrou de traitement d'un dépôt : au-delà, le dépôt échoue (motif nommé) et se rejoue. */
export const ATTENTE_VERROU_MS = 5 * 60 * 1000;
/** Dépôt « recu » ou « en_cours » depuis plus de 15 minutes : considéré interrompu. */
export const DELAI_INTERROMPU_MINUTES = 15;

let pool: Pool | null = null;
export function poolIngestion(): Pool {
  if (!pool) {
    const url = process.env.INGESTION_DATABASE_URL;
    if (!url) throw new Error("INGESTION_DATABASE_URL absent");
    pool = new Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
  }
  return pool;
}
export async function fermerPoolIngestion(): Promise<void> {
  if (pool) await pool.end();
  pool = null;
}
