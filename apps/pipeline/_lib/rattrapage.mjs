// ============================================================
// FIDWASTAFID — Rattrapage d'une source muette (lot RATTRAPAGE-1, 77ᵉ amendement)
//
// Muette : son robots.txt n'a pas répondu aux DEUX tentatives de la collecte. Elle est relue une fois, le même jour, depuis
// une machine d'un autre fournisseur. Un refus, un défi ou toute autre réponse du site n'y donne jamais droit.
//
// L'API n'accepte qu'un résultat par source et par run : l'échec d'une source muette est donc mis de côté pendant la
// collecte (enregistrer-echec-scraping.mjs), puis enregistré par le rattrapage si elle reste muette, ou par la clôture
// (cloturer-rattrapage.mjs) si le rattrapage n'a pas abouti. Interrupteur : variable de dépôt RATTRAPAGE=off, tout redevient
// comme avant, l'échec est enregistré aussitôt.
// ============================================================
import { completerFichierRun, lireFichierRun } from "./fichierRun.mjs";
import { HOTES_SOURCES } from "./messageFinRun.mjs";

const MUETTES = "fidwastafid-muettes.json";
const RESULTATS = "fidwastafid-rattrapage.json";
export const FICHIER_MACHINE = "fidwastafid-machine.json";
export const INCONNU = "inconnu";

const hote = (detail) => String(detail).match(/https?:\/\/([^/\s)]+)/)?.[1].toLowerCase() ?? "";
const estDe = (source, h) => {
  const f = HOTES_SOURCES[source];
  return Boolean(f) && (h === f || h.endsWith(`.${f}`));
};
/** Incidents du robot sur les sites d'une source. */
export const incidentsDe = (source, incidents) => incidents.filter((i) => estDe(source, hote(i.constat?.adresse ?? i.detail)));

/** Muette aux deux tentatives, sans aucun refus ni autre réponse du site pendant ce job. */
export function muetteDeuxFois(source, incidents) {
  const siens = incidentsDe(source, incidents);
  return siens.some((i) => i.type === "injoignable" && /injoignable deux fois/.test(i.detail)) && !siens.some((i) => ["refus", "blocage", "cause", "seconde_tentative"].includes(i.type));
}

export const lireMachineDuJob = (dossier) => ({ fournisseur: INCONNU, region: INCONNU, ...lireFichierRun(FICHIER_MACHINE, dossier) });

/** Rattrapage prévu après ce job : job de collecte du workflow quotidien, interrupteur non coupé. */
export const rattrapagePrevu = (env = process.env) => env.RATTRAPAGE_DIFFERE === "oui" && String(env.RATTRAPAGE ?? "").trim().toLowerCase() !== "off";

export function noterMuette(source, dossier) {
  const { fournisseur, region } = lireMachineDuJob(dossier);
  completerFichierRun(MUETTES, { [source]: { fournisseur, region } }, dossier);
}
export const lireMuettes = (dossier) => Object.entries(lireFichierRun(MUETTES, dossier)).map(([source, m]) => ({ source, ...m }));

/** Résultats du rattrapage d'un job : { source: { etat, fournisseur, region } }. */
export const noterResultat = (source, resultat, dossier) => completerFichierRun(RESULTATS, { [source]: resultat }, dossier);
export const lireResultats = (dossier) => lireFichierRun(RESULTATS, dossier);

const machine = ({ fournisseur, region } = {}) => (region && region !== INCONNU ? `${fournisseur} ${region}` : (fournisseur ?? INCONNU));

/**
 * Ce que le message dit de chaque source muette de la collecte.
 * @param {{ muettes: { source: string, fournisseur: string, region: string }[], resultats: Record<string, { etat: string, fournisseur: string, region: string }> }} entree
 * @returns {Map<string, { rattrapee: boolean, texte: string }>}
 */
export function bilanRattrapage({ muettes, resultats }) {
  const sortie = new Map();
  for (const m of muettes) {
    const r = resultats[m.source];
    const trajet = r && `${machine(m)} puis ${machine(r)}`;
    const texte = !r
      ? "toujours muette, rattrapage non abouti"
      : {
          rattrapee: `rattrapée depuis une autre machine (${trajet})`,
          muette: `toujours muette depuis une autre machine (${trajet})`,
          refus: `muette, puis refus du site depuis une autre machine (${trajet})`,
          echec: `muette, puis lecture en échec depuis une autre machine (${trajet})`,
          insertion: `rattrapée depuis une autre machine (${trajet}), insertion en échec`,
          temps: "toujours muette, non relue : temps du rattrapage épuisé",
          meme_fournisseur:
            r.fournisseur === INCONNU || m.fournisseur === INCONNU
              ? "toujours muette, non relue : fournisseur de la machine inconnu"
              : `toujours muette, non relue : deux machines de rattrapage chez le même fournisseur (${r.fournisseur})`,
        }[r.etat] ?? `rattrapage : ${r.etat}`;
    sortie.set(m.source, { rattrapee: ["rattrapee", "insertion"].includes(r?.etat), texte });
  }
  return sortie;
}
