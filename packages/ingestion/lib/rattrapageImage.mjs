// ============================================================
// FIDWASTAFID — Rattrapage d'image d'un brouillon (lot BIOU-1, CONTRAT-V1 §3,
// quarante-troisième amendement)
//
// Un deal en brouillon dont le SEUL motif est image_absente, et qui est revu
// dans l'extraction, reçoit son image au run suivant ; la publication
// automatique (publier-auto.mjs, même fonction qu'à l'insertion) le reprend
// ensuite comme n'importe quel brouillon. Aucun chemin parallèle : l'image
// passe par traiterImage (images.mjs), qui écrit image_key et image_source.
// Toutes sources. Un deal déjà illustré n'est jamais touché.
// ============================================================

/**
 * Plus petit côté sous lequel une image retenue est comptée comme petite.
 * Information seulement, jamais un refus (quarante-troisième amendement).
 */
export const SEUIL_PETITE_PX = 200;

export const MOTIF_IMAGE_ABSENTE = "image_absente";

const imageAbsente = (l) => !l.image_key || Boolean(l.image_purgee_le);
const seulMotifImage = (l) =>
  Array.isArray(l.motifs_publication_auto) &&
  l.motifs_publication_auto.length === 1 &&
  l.motifs_publication_auto[0] === MOTIF_IMAGE_ABSENTE;

/**
 * Ligne de la fiche à rattraper : brouillon scrapé (pas une soumission),
 * sans image, écarté pour le seul motif image_absente. Pur.
 * @param {object[]} lignes lignes de la fiche (chargerFiches)
 * @returns {object | null}
 */
export function ligneARattraper(lignes) {
  return lignes.find((l) => l.statut === "auto_draft" && !l.soumis && imageAbsente(l) && seulMotifImage(l)) ?? null;
}

/**
 * Pose l'image d'une ligne à rattraper. `traiter` : traiterImage (injectable
 * pour les tests). Met à jour la ligne en mémoire si l'image est posée.
 * @returns {Promise<{ statut: string, motif?: string }>}
 */
export async function rattraperImage(client, ligne, photoUrl, { traiter } = {}) {
  if (typeof traiter !== "function") throw new Error("rattraperImage : effet « traiter » absent");
  const verdict = await traiter({ photo_url: photoUrl }, ligne.public_id, client);
  if (verdict?.statut === "ok") {
    ligne.image_key = `deals/${ligne.public_id}.webp`;
    ligne.image_source = photoUrl;
    ligne.image_purgee_le = null;
  }
  return verdict ?? { statut: "ignore" };
}

/** Ligne du résumé Discord, ou null si rien à signaler. */
export function ligneResumeImages(source, rattrapees, bilan) {
  const somme = (t) => Object.values(t).reduce((a, b) => a + b, 0);
  const detail = (t) => Object.entries(t).map(([m, n]) => `${m} ${n}`).join(", ");
  const refus = somme(bilan.refus);
  const echecs = somme(bilan.echecs);
  const petites = bilan.petites ?? 0;
  if (rattrapees + refus + echecs + petites === 0) return null;
  let texte = `🖼️ ${source} : images rattrapées : ${rattrapees}, refus : ${refus}`;
  if (refus > 0) texte += ` (${detail(bilan.refus)})`;
  if (echecs > 0) texte += `, échecs : ${echecs} (${detail(bilan.echecs)})`;
  // Information seulement (quarante-troisième amendement) : jamais un refus.
  if (petites > 0) texte += `, petites (< ${SEUIL_PETITE_PX} px, retenues) : ${petites}`;
  return texte;
}
