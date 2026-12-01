/** Joint les fragments non vides avec " · " — utilisé pour les lignes méta
 *  (enseigne/ville/catégorie) qui doivent s'afficher proprement quand un
 *  champ optionnel (ex. enseigneSlug) est absent, sans "· " orphelin. */
export function joinMeta(...parts: (string | null | undefined)[]): string {
  return parts.filter((p): p is string => Boolean(p)).join(" · ");
}

/**
 * Formateur unique des prix affichés au public (lot SEO-4a) : milliers séparés
 * par une espace insécable fine (U+202F), virgule, 2 décimales sauf prix entier.
 */
export function formatPrix(prix: number): string {
  const [entier, decimales] = prix.toFixed(2).split(".");
  const milliers = entier!.replace(/\B(?=(\d{3})+$)/g, "\u202f");
  return decimales === "00" ? milliers : `${milliers},${decimales}`;
}

/** Date relative courte ("il y a Xmin/h/j") — porté tel quel depuis le
 *  DealCard de v1 (index.html racine). */
export function relativeDate(iso: string): string {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 60) return `il y a ${diffMin}min`;
  if (diffMin < 1440) return `il y a ${Math.floor(diffMin / 60)}h`;
  return `il y a ${Math.floor(diffMin / 1440)}j`;
}

/** Âge affiché sur les cartes des pages événement, depuis `vu_le` (lot EV-0). */
export function ageVuLe(iso: string, maintenant: number = Date.now()): string {
  const heures = Math.floor((maintenant - new Date(iso).getTime()) / 3600000);
  if (heures < 1) return "vu chez l'enseigne il y a moins d'une heure";
  if (heures < 24) return `vu chez l'enseigne il y a ${heures} h`;
  return `vu chez l'enseigne il y a ${Math.floor(heures / 24)} j`;
}

/** Date fin courte ("12 juil.") — porté tel quel depuis le DealCard v1. */
export function shortDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

/** Mapping catégorie → emoji, porté tel quel depuis CAT_ICONS (index.html
 *  racine, v1). Fallback 🛍️ identique à v1 (dc-img-placeholder).
 *  +4 entrées le 21/07/2026 (taxonomie v2) — même registre emoji que
 *  l'existant, aucun doublon avec les 8 icônes v1. */
export const CAT_ICONS: Record<string, string> = {
  Alimentaire: "🛒",
  Électroménager: "🏠",
  "High-Tech": "📱",
  Mode: "👗",
  Maison: "🛋️",
  Beauté: "💄",
  Sport: "⚽",
  Autre: "✨",
  "Téléphonie & Internet": "📶",
  Gaming: "🎮",
  "Bricolage & Jardin": "🛠️",
  Voyages: "✈️",
  "Fournitures scolaires": "✏️",
  "Enfants & Jouets": "🧸",
};
export function categorieIcon(categorie: string): string {
  return CAT_ICONS[categorie] ?? "🛍️";
}

/** Badge type deal — v1 ne gérait que physique/en_ligne (index.html deal-detail-content) ;
 *  "les_deux" est une extension v2 du schéma, absente de v1. */
export function dealTypeLabel(type: "physique" | "en_ligne" | "les_deux"): string {
  if (type === "physique") return "🏪 Physique";
  if (type === "en_ligne") return "🌐 En ligne";
  return "🏪 🌐 Physique et en ligne";
}
