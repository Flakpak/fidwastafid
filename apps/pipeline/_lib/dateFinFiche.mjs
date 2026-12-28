// ============================================================
// FIDWASTAFID — Date de fin d'une promotion, lue sur la fiche produit (SRC-6, SRC-8)
//
// Rend le DERNIER JOUR valable (AAAA-MM-JJ, heure du Maroc), comme `date_fin` partout ailleurs.
//   - une date         : la promotion finit ce jour-là, compris ;
//   - null             : la fiche dit qu'il n'y a pas de fin (0000-00-00) ;
//   - undefined        : la fiche ne dit rien (champ absent ou illisible) — jamais une date devinée.
// ============================================================

import { jourMaroc } from "@fidwastafid/schemas";

const JOUR_MS = 86_400_000;
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

/** Jour AAAA-MM-JJ d'une date qui existe, sinon null (31 février refusé). */
function jourReel(annee, mois, jour) {
  const d = new Date(Date.UTC(annee, mois - 1, jour));
  return d.getUTCFullYear() === annee && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour ? d.toISOString().slice(0, 10) : null;
}

/** Champ `to` de PrestaShop, heure du site : « 2026-12-31 23:59:59 » → 2026-12-31. */
export function dateFinPrestashop(to) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}:\d{2}))?$/.exec(typeof to === "string" ? to.trim() : "");
  if (!m) return undefined;
  if (m[1] === "0000") return null;
  const jour = jourReel(Number(m[1]), Number(m[2]), Number(m[3]));
  if (!jour) return undefined;
  // Fin à 00:00:00 : la veille est le dernier jour valable.
  return m[4] === "00:00:00" ? new Date(Date.parse(jour) - JOUR_MS).toISOString().slice(0, 10) : jour;
}

/** « Jusqu'au 31 décembre à minuit » → prochain 31 décembre à partir d'`aujourdhui` ; texte sans date → null. */
export function dateAffichee(texte, aujourdhui = jourMaroc()) {
  const t = String(texte ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const m = /jusqu\s*['’]?\s*au\s+(\d{1,2})(?:er)?\s+([a-z]+)(?:\s+(\d{4}))?/.exec(t);
  const mois = m ? MOIS.indexOf(m[2]) + 1 : 0;
  if (!mois) return null;
  if (m[3]) return jourReel(Number(m[3]), mois, Number(m[1]));
  const annee = Number(aujourdhui.slice(0, 4));
  const jour = jourReel(annee, mois, Number(m[1]));
  return jour && jour < aujourdhui ? jourReel(annee + 1, mois, Number(m[1])) : jour;
}

/**
 * Champ et texte de la même fiche. Sans champ daté, le texte seul ne décide rien. S'ils se contredisent, la date la plus
 * proche est gardée et `ecart` le dit (journal). Un texte sans année est comparé au jour et au mois : le lendemain de la
 * fin, « 31 décembre » désigne toujours le même jour que le champ.
 */
export function rapprocherDates(champ, texte, aujourdhui = jourMaroc()) {
  if (!champ) return { dateFin: champ };
  const affichee = dateAffichee(texte, aujourdhui);
  if (!affichee || affichee.slice(5) === champ.slice(5)) return { dateFin: champ };
  return { dateFin: affichee < champ ? affichee : champ, ecart: `champ ${champ}, texte ${affichee}` };
}

/**
 * WooCommerce : fin de promotion d'un produit simple (`iso`, instant exact), sinon jour `priceValidUntil` des données
 * structurées. Sans fin de promotion, WooCommerce y écrit le 31 décembre de l'année suivante : valeur automatique, ignorée.
 */
export function dateFinWoo({ iso, jusquAu }, aujourdhui = jourMaroc()) {
  const instant = iso ? new Date(iso) : null;
  if (instant && !Number.isNaN(instant.getTime())) return jourMaroc(instant);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jusquAu ?? "");
  if (!m || jusquAu === `${Number(aujourdhui.slice(0, 4)) + 1}-12-31`) return undefined;
  return jourReel(Number(m[1]), Number(m[2]), Number(m[3])) ?? undefined;
}
