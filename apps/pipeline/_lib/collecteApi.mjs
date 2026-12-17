// ============================================================
// FIDWASTAFID — Collecte en mode « api » (lot DATA-3b, amendement 57)
//
// Ce que font, en mode « api », les scripts du pipeline : appels aux routes d'ingestion par le client signé
// robuste (acces.mjs). Aucune variable d'environnement lue ici (l'identifiant du run est passé par l'appelant),
// aucune connexion à la base. Les effets chez l'enseigne (images, fiches produit) restent ceux de la collecte :
// même téléchargement, mêmes refus, mêmes compteurs que le mode « base » (images.mjs, fiche-produit.mjs).
// ============================================================

import { ligneResumeImages } from "@fidwastafid/ingestion/lib/rattrapageImage.mjs";
import { bilanImages, conclureImageApi, preparerImage } from "../images.mjs";
import { ErreurApi } from "./clientRobuste.mjs";

export const RACINE = "/api/v1/ingestion";
export const SONDAGE_MS = 3_000;
export const ATTENTE_DEPOT_MAX_MS = 10 * 60 * 1000;
export const THROTTLE_FICHE_MS = 500;

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Identifiant du run exigé par l'API (entier positif) : GITHUB_RUN_ID. */
export function runDepuis(valeur) {
  const n = Number(valeur);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error("mode « api » : identifiant de run (GITHUB_RUN_ID) absent ou invalide.");
  return n;
}

/** Message du 409 : même run, même source, archive différente (workflow relancé après un premier passage). */
export const message409 = (source, run) =>
  `dépôt refusé (409) : un dépôt DIFFÉRENT existe déjà pour la source « ${source} » dans le run ${run}. ` +
  `Cela arrive quand un workflow est relancé (« Re-run ») : même identifiant de run, mais archive refaite. ` +
  `Rien n'a été modifié. Lancer un nouveau run (workflow_dispatch) plutôt que de relancer celui-ci.`;

/**
 * Dépose une source entière puis attend la fin du traitement (état lu toutes les `sondageMs`, 10 minutes au plus).
 * Un dépôt « echoue » est redéposé UNE fois avec le même corps ; un second échec fait échouer la source avec le motif d'origine.
 * @returns {Promise<object>} l'état du dépôt (« termine »)
 */
export async function deposerSource(api, { run, source, archive, trace, imagesActives, sondageMs = SONDAGE_MS, attenteMax = ATTENTE_DEPOT_MAX_MS, pause = attendre, maintenant = Date.now, journal = () => {} }) {
  const corps = { source, archive, trace, images_actives: imagesActives };
  const poster = async () => {
    try {
      return (await api.post(`${RACINE}/runs/${run}/depots`, corps)).json;
    } catch (err) {
      if (err instanceof ErreurApi && err.status === 409) throw new Error(message409(source, run));
      throw err;
    }
  };
  const accueil = await poster();
  const id = accueil.id;
  journal(`📮 Dépôt ${source} : ${accueil.statut ?? "reçu"} (${id}).`);
  const debut = maintenant();
  let motifOrigine = null;
  for (;;) {
    const { json: etat } = await api.get(`${RACINE}/depots/${id}`);
    if (etat.etat === "termine") return etat;
    if (etat.etat === "echoue") {
      if (motifOrigine === null) {
        motifOrigine = etat.motif ?? "motif inconnu";
        journal(`⚠️  Dépôt ${source} en échec (${motifOrigine}) : un nouvel essai avec le même corps.`);
        await poster();
        continue;
      }
      throw new Error(`dépôt ${source} en échec : ${motifOrigine}${etat.motif && etat.motif !== motifOrigine ? ` (nouvel essai : ${etat.motif})` : ""}`);
    }
    if (maintenant() - debut > attenteMax) {
      throw new Error(`dépôt ${source} non terminé après ${Math.round(attenteMax / 60000)} minutes (état « ${etat.etat} »)`);
    }
    await pause(sondageMs);
  }
}

/**
 * Descriptions attendues : fiche produit chez l'enseigne (throttle de 500 ms comme en mode « base »), puis dépôt.
 * Jamais bloquant : une fiche sans description reste sans description. Un refus de l'API est compté et signalé.
 * @returns {Promise<{ obtenues: number, echouees: number, refusees: number }>}
 */
export async function traiterDescriptions(api, etat, { run, extraire, pause = attendre, maintenant = Date.now, journal = () => {} }) {
  const bilan = { obtenues: 0, echouees: 0, refusees: 0 };
  let dernier = 0;
  for (const { public_id: publicId, lien } of etat.descriptions_attendues ?? []) {
    const attente = THROTTLE_FICHE_MS - (maintenant() - dernier);
    if (attente > 0) await pause(attente);
    dernier = maintenant();
    const texte = await extraire(lien);
    if (!texte) {
      bilan.echouees++;
      continue;
    }
    try {
      await api.put(`${RACINE}/deals/${publicId}/description?run=${run}`, { description: texte });
      bilan.obtenues++;
    } catch (err) {
      bilan.refusees++;
      journal(`  📄 ⚠️  [${publicId}] description refusée par l'API : ${err.message}`);
    }
  }
  return bilan;
}

/**
 * Images attendues : téléchargement, reconnaissance et réduction par le robot (images.mjs, comme en mode « base »),
 * puis dépôt du WebP. L'échec d'une image n'arrête pas les autres : il est compté (bilanImages).
 * @returns {Promise<{ rattrapees: number }>}
 */
export async function traiterImages(api, etat, { run, telecharger, journal = () => {} }) {
  let rattrapees = 0;
  for (const e of etat.images_attendues ?? []) {
    const prete = await preparerImage({ photo_url: e.photo_url }, e.public_id, telecharger ? { telecharger } : {});
    if (prete.statut !== "pret") continue;
    const verdict = await conclureImageApi(e.public_id, prete.webp, (webp) =>
      api.put(`${RACINE}/deals/${e.public_id}/image?run=${run}`, webp, { contentType: "image/webp" })
    );
    if (verdict.statut === "ok" && e.rattrapee) rattrapees++;
  }
  journal(`🖼️  ${(etat.images_attendues ?? []).length} image(s) attendue(s) traitée(s).`);
  return { rattrapees };
}

/**
 * Résumé du dépôt, identique au mode « base » : RESUME_JSON avec les compteurs d'images de la collecte,
 * lignes du résumé Discord dans l'ordre d'émission, ligne des images recalculée avec les vrais résultats.
 * @returns {{ resumeJson: string, bilan: object }}
 */
export function resumerDepot(etat, { source, rattrapees, images = bilanImages(), noter, journal = () => {}, descriptions = null }) {
  // resume_json : la chaîne écrite par le serveur (l'ordre des clés d'un JSONB n'est pas celui du mode « base »).
  const bilan = JSON.parse(etat.resume_json ?? JSON.stringify(etat.bilan));
  bilan.imagesRattrapees = rattrapees;
  bilan.imagesPetites = images.petites;
  bilan.imagesRefus = images.refus;
  bilan.imagesEchecs = images.echecs;
  journal(`🖼️  Images : ${images.traitees} traitée(s) dont ${rattrapees} rattrapée(s), ${images.petites} petite(s) | refus ${JSON.stringify(images.refus)} | échecs ${JSON.stringify(images.echecs)}`);
  const ligneImages = ligneResumeImages(source, rattrapees, images);
  for (const [cle, texte] of etat.lignes_resume_ordre ?? []) {
    const t = cle === `images-${source}` ? ligneImages : texte;
    if (t) noter({ [cle]: t });
  }
  const resumeJson = JSON.stringify(bilan);
  journal(`RESUME_JSON=${resumeJson}`);
  if (descriptions && descriptions.obtenues + descriptions.echouees > 0) {
    journal(`📄 Fiches produit : ${descriptions.obtenues} description(s) extraite(s) | ${descriptions.echouees} échec(s) (description restée null)`);
  }
  if (descriptions && descriptions.refusees > 0) {
    noter({ [`descriptions-${source}`]: `⚠️ ${source} : ${descriptions.refusees} description(s) refusée(s) par l'API (voir le journal du run).` });
  }
  return { resumeJson, bilan };
}

/**
 * Verrou quotidien, étapes de base, échecs, sources retirées, séries, « Autre », bilan du run :
 * lectures et écritures simples, une route chacune. Les réponses sont rendues telles quelles par l'API.
 */
export const lireLignesDuJour = async (api) => (await api.get(`${RACINE}/runs/jour`)).json.lignes;
export const lireBilanRun = async (api, run) => (await api.get(`${RACINE}/runs/${run}/bilan`)).json.lignes;
export const lireAutres = async (api) => (await api.get(`${RACINE}/autres`)).json.lignes;
export const lireEtatSourceRetiree = async (api, source) => (await api.get(`${RACINE}/sources-retirees/${encodeURIComponent(source)}`)).json.etat;
export const ecrireEtatSourceRetiree = async (api, source, etat) => void (await api.put(`${RACINE}/sources-retirees/${encodeURIComponent(source)}`, { accessible: etat.accessible, detail: etat.detail ?? null }));
export const enregistrerEchec = async (api, run, source, cause) => (await api.post(`${RACINE}/runs/${run}/echecs`, { source, cause })).json;
export const lancerEtape = async (api, run, etape, corps = {}) => (await api.post(`${RACINE}/runs/${run}/etapes/${etape}`, corps)).json;
export async function lireSeries(api, limite) {
  const { sources, runs } = (await api.get(`${RACINE}/series?limite=${limite}`)).json;
  return { sources, runs };
}

/** Vérification des disparus : candidats rendus en objets par l'API, reconstruits en Map comme chargerCandidats. */
export async function lireCandidats(api) {
  const j = (await api.get(`${RACINE}/verifications`)).json;
  return { candidats: j.candidats, totalCandidats: j.total_candidats, actifs: new Map(Object.entries(j.actifs ?? {})), temoins: new Map(Object.entries(j.temoins ?? {})) };
}

/** Le texte des pages visitées ne part jamais : seul ce dont l'API a besoin pour appliquer et tracer. */
export function allegerVerifications(verifications) {
  return verifications.map(({ deal, reponse, offre, decision, verifieLe }) => ({
    deal,
    reponse: { code: reponse.code ?? null, urlFinale: reponse.urlFinale ?? null, erreur: reponse.erreur ?? null },
    offre: offre ?? null,
    decision,
    ...(verifieLe ? { verifieLe } : {}),
  }));
}
export const appliquerVerifications = async (api, verifications) => (await api.post(`${RACINE}/verifications`, { verifications: allegerVerifications(verifications) })).json;
