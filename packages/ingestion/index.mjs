// @fidwastafid/ingestion — règles d'insertion partagées entre le pipeline (mode direct) et l'API d'ingestion.
// Aucune dépendance à playwright, cheerio ni packages/robot (réseau chez les enseignes : côté collecte).
export { traiterDepot, creerEffetsApi, generatePublicId, normaliser } from "./lib/traiterDepot.mjs";
export { creerBudget, compterActifs, PLAFOND_ENSEIGNE, DISJONCTEUR, SEUIL_INFORMATION, SEUIL_ANOMALIE } from "./lib/plafondInsertion.mjs";
export { etapeExpirerPublies, etapePublierAuto, etapeExpirerAutoDraft } from "./lib/etapes.mjs";
export {
  lireLignesDuJour,
  lireBilanRun,
  lireSources,
  lireDerniersRuns,
  lireAutres,
  lireEtatSourceRetiree,
  ecrireEtatSourceRetiree,
} from "./lib/lectures.mjs";
export { chargerCandidats, chargerEnLigne, appliquer as appliquerVerifications, relevesVerification, HOTES_VERIFIABLES, MOTIFS as MOTIFS_VERIFICATION } from "./lib/verificationsBase.mjs";
export { enregistrerRun, classifierCause, sourceCanonique } from "./lib/pipelineRuns.mjs";
export { enregistrerReleves } from "./lib/produits.mjs";
export { creerClientIngestion } from "./lib/clientIngestion.mjs";
export { signer, sha256Hex, empreinteJeton, TOLERANCE_HORLOGE_S } from "./lib/signature.mjs";
