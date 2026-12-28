// ============================================================
// FIDWASTAFID — Offres non publiées faute de photo, dans le message de fin de collecte (lot SOURCES-2)
//
// Nombre : motif image_absente de la publication automatique (publier-auto.mjs). Cause : ce que la lecture des
// photos de la même collecte a rencontré (insert-deals.mjs). Une photo d'un brouillon que la collecte n'a pas
// relue n'a pas de cause ce jour-là : c'est dit, jamais tu.
// ============================================================
import { completerFichierRun, lireFichierRun } from "./fichierRun.mjs";

const CAUSES = "fidwastafid-photos-causes.json";
const NOMBRES = "fidwastafid-photos-nombres.json";
export const CAUSE_NON_RELEVEE = "non relue pendant cette collecte";

/** Cause lisible d'un téléchargement en échec, sans adresse. */
export function causeTelechargement(err) {
  const brut = err?.raison ?? (err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message)) ?? "erreur inconnue";
  return String(brut).replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 100) || "erreur inconnue";
}

/** @param {string} source @param {Record<string, number>} causes */
export function noterCausesPhotos(source, causes, dossier) {
  if (Object.keys(causes).length > 0) completerFichierRun(CAUSES, { [source]: causes }, dossier);
}

/** @param {{ source: string, motifs: Record<string, number> }[]} resume résumé de la publication automatique */
export function noterNonPubliees(resume, dossier) {
  completerFichierRun(NOMBRES, Object.fromEntries(resume.map((l) => [l.source, l.motifs?.image_absente ?? 0])), dossier);
}

/** Photos non lues d'un job à part (SRC-8) : la publication ne les a pas comptées, leur nombre vient de la lecture elle-même. */
export function photosHorsPublication(dossier) {
  return Object.entries(lireFichierRun(CAUSES, dossier))
    .map(([source, causes]) => ({ source, n: Object.values(causes).reduce((a, b) => a + b, 0), causes: Object.entries(causes).sort(([, x], [, y]) => y - x).map(([c]) => c) }))
    .filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n || (a.source < b.source ? -1 : 1))
    .map(({ source, n, causes }) => `${source} : ${n} photo(s) non lue(s) (${causes.slice(0, 3).join(", ")})`);
}

/** Une ligne par source concernée, la plus touchée d'abord. */
export function lignesPhotosNonLues(dossier) {
  const causes = lireFichierRun(CAUSES, dossier);
  return Object.entries(lireFichierRun(NOMBRES, dossier))
    .filter(([, n]) => n > 0)
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .map(([source, n]) => {
      const vues = Object.entries(causes[source] ?? {}).sort(([, x], [, y]) => y - x).map(([c]) => c);
      return `${source} : ${n} offre(s) non publiée(s), photo non lue (${vues.slice(0, 3).join(", ") || CAUSE_NON_RELEVEE})`;
    });
}
