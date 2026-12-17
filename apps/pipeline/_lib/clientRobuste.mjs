// ============================================================
// FIDWASTAFID — Client signé robuste de l'API d'ingestion (lot DATA-3b)
//
// Couche de reprise au-dessus du client signé de packages/ingestion (creerClientIngestion). Aucune variable
// d'environnement ici, aucun accès réseau direct : l'émetteur (fetch) est injecté par acces.mjs.
//
//   - Chaque tentative a son nonce et son horodatage (creerClientIngestion les tire à chaque appel).
//   - Coupure réseau, délai dépassé, 502, 503 et 504 : 3 tentatives au plus, attente croissante.
//   - 429 : Retry-After respecté, 10 minutes d'attente cumulée au plus (puis erreur nommée).
//   - 400, 401, 403, 404, 409, 413 et toute autre réponse hors 2xx : aucun nouvel essai, erreur nommée
//     avec le code et le message de l'API.
//   - Appel « non rejouable » (options.rejouable === false, ex. POST /verifications, dont le traitement n'est pas
//     idempotent) : après un délai dépassé, une coupure, un 502 ou un 504 la requête a pu être traitée, donc AUCUN nouvel
//     essai et une ErreurResultatInconnu. Un 503 ou un 429, émis avant tout traitement, reste rejouable.
//   - Un appel rejouable qui a réussi après une coupure, un délai ou un 502/504 porte rejoue: true (son bilan peut être
//     celui d'un second passage, donc afficher 0) ; l'appelant le signale.
//   - Aucun repli silencieux : tout échec final lève une ErreurApi, une ErreurReseau ou une ErreurResultatInconnu.
// ============================================================

import { creerClientIngestion } from "@fidwastafid/ingestion/lib/clientIngestion.mjs";

export const TENTATIVES_MAX = 3;
export const ATTENTES_REPRISE_MS = [2_000, 6_000];
export const ATTENTE_429_CUMULEE_MAX_MS = 10 * 60 * 1000;
export const ATTENTE_429_DEFAUT_MS = 60_000;
export const DELAI_REQUETE_MS = 60_000;
const STATUTS_REPRISE = new Set([502, 503, 504]);

/** Réponse d'erreur de l'API (jamais de reprise sauf 429, 502, 503 et 504). */
export class ErreurApi extends Error {
  constructor(status, code, message, requete) {
    super(`API d'ingestion — ${requete} : HTTP ${status} ${code} — ${message}`);
    this.name = "ErreurApi";
    this.status = status;
    this.code = code;
    this.detail = message;
  }
}

/** Coupure réseau, délai dépassé ou 502/503/504 persistant après les tentatives permises. */
export class ErreurReseau extends Error {
  constructor(message, requete) {
    super(`API d'ingestion — ${requete} : ${message}`);
    this.name = "ErreurReseau";
  }
}

/** Appel non rejouable interrompu après l'envoi : le serveur a pu le traiter ; ne jamais le renvoyer sans contrôle. */
export class ErreurResultatInconnu extends ErreurReseau {
  constructor(cause, requete) {
    super(`résultat inconnu (${cause}) : la requête a pu être traitée, elle n'est pas renvoyée automatiquement`, requete);
    this.name = "ErreurResultatInconnu";
  }
}

/** Retry-After en secondes entières ou en date HTTP → millisecondes (défaut si absent ou illisible). */
export function delaiRetryAfter(valeur, maintenant = Date.now()) {
  if (valeur === null || valeur === undefined || valeur === "") return ATTENTE_429_DEFAUT_MS;
  if (/^\d+$/.test(String(valeur).trim())) return Math.max(1, Number(valeur)) * 1000;
  const date = Date.parse(valeur);
  return Number.isNaN(date) ? ATTENTE_429_DEFAUT_MS : Math.max(1_000, date - maintenant);
}

const sansParametres = (chemin) => chemin.split("?")[0];

/**
 * @param {{ base: string, jeton: string, cle: string, envoyer: typeof fetch,
 *           pause?: (ms: number) => Promise<void>, attentes?: number[], attente429Max?: number }} config
 */
export function creerClientRobuste({ base, jeton, cle, envoyer, pause = (ms) => new Promise((r) => setTimeout(r, ms)), attentes = ATTENTES_REPRISE_MS, attente429Max = ATTENTE_429_CUMULEE_MAX_MS, journal = () => {} }) {
  const signe = creerClientIngestion({ base, jeton, cle, fetch: envoyer });

  /**
   * @returns {Promise<{ status: number, json: any, texte: string }>} réponse 2xx
   * @throws {ErreurApi | ErreurReseau}
   */
  async function appeler(methode, chemin, corps = null, { rejouable = true, ...options } = {}) {
    const requete = `${methode} ${sansParametres(chemin)}`;
    let essais = 0;
    let attente429 = 0;
    let rejoue = false;
    for (;;) {
      let reponse;
      try {
        reponse = await signe.appeler(methode, chemin, corps, options);
      } catch (err) {
        const cause = err?.name === "TimeoutError" || err?.name === "AbortError" ? "délai dépassé" : `coupure réseau (${err?.cause?.code ?? err?.code ?? err?.message ?? "inconnue"})`;
        if (!rejouable) throw new ErreurResultatInconnu(cause, requete);
        essais++;
        rejoue = true;
        if (essais >= TENTATIVES_MAX) throw new ErreurReseau(`${cause}, ${TENTATIVES_MAX} tentatives sans réponse`, requete);
        journal(`⏳ ${requete} : ${cause}, nouvel essai (${essais}/${TENTATIVES_MAX - 1})`);
        await pause(attentes[Math.min(essais - 1, attentes.length - 1)]);
        continue;
      }
      const { status, json, texte } = reponse;
      if (status >= 200 && status < 300) return rejoue ? { ...reponse, rejoue: true } : reponse;
      if (status === 429) {
        const attente = delaiRetryAfter(reponse.retryAfter);
        if (attente429 + attente > attente429Max) {
          throw new ErreurApi(429, json?.error?.code ?? "RATE_LIMITED", `limite de requêtes : attente cumulée de ${Math.round(attente429Max / 60000)} minutes dépassée`, requete);
        }
        journal(`⏳ ${requete} : 429, attente de ${Math.round(attente / 1000)} s (Retry-After)`);
        await pause(attente);
        attente429 += attente;
        continue;
      }
      if (STATUTS_REPRISE.has(status)) {
        if (!rejouable && status !== 503) throw new ErreurResultatInconnu(`HTTP ${status}`, requete);
        if (status !== 503) rejoue = true;
        essais++;
        if (essais >= TENTATIVES_MAX) throw new ErreurReseau(`HTTP ${status} après ${TENTATIVES_MAX} tentatives`, requete);
        journal(`⏳ ${requete} : HTTP ${status}, nouvel essai (${essais}/${TENTATIVES_MAX - 1})`);
        await pause(attentes[Math.min(essais - 1, attentes.length - 1)]);
        continue;
      }
      throw new ErreurApi(status, json?.error?.code ?? "INCONNU", json?.error?.message ?? (texte || "").slice(0, 200), requete);
    }
  }

  return {
    appeler,
    get: (chemin) => appeler("GET", chemin),
    post: (chemin, corps, options) => appeler("POST", chemin, corps, options),
    put: (chemin, corps, options) => appeler("PUT", chemin, corps, options),
  };
}
