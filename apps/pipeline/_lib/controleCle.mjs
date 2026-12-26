// ============================================================
// FIDWASTAFID — Contrôle de la clé du robot en début de collecte (lot BOT-2, 64ᵉ amendement)
//
// La clé du pipeline doit correspondre à une clé publiée dans le répertoire de fidwastafid.com :
// sinon toutes les signatures seraient refusées. Lecture de NOTRE site seulement, jamais d'une
// enseigne ; sans le User-Agent du robot, puisque cette requête n'est pas signée.
// Fonctions injectables (aucun réseau dans les tests) ; orchestration : controler-cle-robot.mjs.
// ============================================================

import { creerSignataire, empreinteJwk, REPERTOIRE_CLES } from "@fidwastafid/robot/web-bot-auth";

export const REESSAIS_REPERTOIRE = 2;
export const ATTENTE_REPERTOIRE_MS = 10_000;
const DELAI_MS = 10_000;

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Seul envoi de ce module : son adresse est fixe. */
const lireRepertoire = (options) => fetch(REPERTOIRE_CLES, options);

/** Empreintes publiées par le répertoire. Lève s'il est injoignable ou illisible. */
export async function lireEmpreintes(envoyer = lireRepertoire) {
  const res = await envoyer({ redirect: "error", cache: "no-store", signal: AbortSignal.timeout(DELAI_MS) });
  if (res.status !== 200) {
    await res.body?.cancel();
    throw new Error(`HTTP ${res.status}`);
  }
  const { keys } = await res.json();
  if (!Array.isArray(keys)) throw new Error("réponse sans liste de clés");
  return keys.map(empreinteJwk);
}

/**
 * @returns {Promise<{ ok: true, keyid: string } | { ok: false, motif: string }>} ne lève jamais ;
 * le motif ne contient jamais la clé.
 */
export async function controlerCle({ cle, envoyer = lireRepertoire, pause = attendre }) {
  let keyid;
  try {
    ({ keyid } = creerSignataire(cle));
  } catch (err) {
    return { ok: false, motif: err instanceof SyntaxError ? "clé illisible" : err.message };
  }
  for (let essai = 0; ; essai++) {
    try {
      const publiees = await lireEmpreintes(envoyer);
      return publiees.includes(keyid) ? { ok: true, keyid } : { ok: false, motif: "la clé du pipeline n'est pas publiée dans le répertoire de fidwastafid.com" };
    } catch (err) {
      if (essai >= REESSAIS_REPERTOIRE) {
        const cause = err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message);
        return { ok: false, motif: `répertoire de clés injoignable après ${REESSAIS_REPERTOIRE} réessais (${cause})` };
      }
      await pause(ATTENTE_REPERTOIRE_MS);
    }
  }
}
