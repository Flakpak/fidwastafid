import type { Deal } from "@fidwastafid/schemas";
import { SITE_URL } from "../../../lib/siteUrl.js";
import { avecSuffixe, nettoyerTitre } from "../../../lib/titre.js";
import { urgence } from "../../../lib/urgence.js";

export function discountPct(deal: Pick<Deal, "prixPromo" | "prixNormal">): number | null {
  if (!deal.prixNormal || deal.prixNormal <= deal.prixPromo) return null;
  return Math.round((1 - deal.prixPromo / deal.prixNormal) * 100);
}

/** Description du Product (données structurées). */
export function dealDescription(deal: Deal): string {
  const pct = discountPct(deal);
  const remise = pct !== null ? ` (-${pct}%)` : "";
  const chez = deal.enseigneSlug ? ` chez ${deal.enseigneSlug}` : "";
  const base = `${deal.titre} à ${deal.prixPromo} DH${remise}${chez}.`;
  return deal.description ? `${base} ${deal.description}` : base;
}

/** Nom d'enseigne lisible pour l'affichage (même repli que la carte deal :
 *  enseigne curée d'abord, sinon nom de vendeur en texte libre). */
function enseigneLabel(deal: Pick<Deal, "enseigneNom" | "nomVendeur">): string | undefined {
  return deal.enseigneNom ?? deal.nomVendeur;
}

/**
 * og:description dédiée — incident du 20/07/2026 (capture de partage
 * WhatsApp analysée) : `dealDescription()` (titre + prix + DÉBUT de la
 * description produit brute, tronqué par WhatsApp) faisait doublon avec
 * og:title (déjà le titre) et donnait un aperçu illisible. Toujours une
 * seule ligne, jamais le titre, jamais la description produit — seulement
 * le prix (obligatoire, cf. dealSchema) et, quand ils existent, la remise
 * et l'enseigne.
 *
 * `discountPct` ne peut être non-null que si `prixNormal` existe (dérivé de
 * lui) : "remise sans prix barré" n'est pas un cas atteignable avec le
 * schéma actuel. Remise > 80 % ou pas de prix d'origine : repli
 * "Bon plan chez {enseigne}, {prix} DH" (lot SEO-4a) ; le dernier repli ("{prix} DH" seul, ni remise ni
 * enseigne) est un ajout pour ne jamais renvoyer une chaîne vide.
 */
export function dealOgDescription(deal: Pick<Deal, "prixPromo" | "prixNormal" | "enseigneNom" | "nomVendeur">): string {
  const pct = discountPct(deal);
  const enseigne = enseigneLabel(deal);

  if (pct !== null && remiseCredible(deal)) {
    const base = `${deal.prixPromo} DH au lieu de ${deal.prixNormal} DH (-${pct}%)`;
    return enseigne ? `${base} · ${enseigne}` : base;
  }

  if (enseigne) return `Bon plan chez ${enseigne}, ${deal.prixPromo} DH`;

  return `${deal.prixPromo} DH`;
}

type DealTitre = Pick<Deal, "titre" | "prixPromo" | "prixNormal" | "enseigneNom" | "nomVendeur">;

/** Titre affiché (H1, title, description, données structurées) — lot SEO-4a. */
export function titreAffiche(deal: Pick<Deal, "titre" | "enseigneNom">): string {
  return nettoyerTitre(deal.titre, deal.enseigneNom);
}

/** Remise présente et ≤ 80 % ; comparaison en centimes, sans erreur d'arrondi. */
function remiseCredible(deal: Pick<Deal, "prixPromo" | "prixNormal">): boolean {
  if (discountPct(deal) === null) return false;
  return Math.round(deal.prixPromo * 100) * 5 >= Math.round(deal.prixNormal! * 100);
}

function suffixeEnseigne(deal: DealTitre): string {
  const nom = enseigneLabel(deal);
  return nom ? ` chez ${nom}` : "";
}

/** og:title : même texte que le title, sans « — Fidwastafid ». */
export function dealOgTitle(deal: DealTitre): string {
  return `${titreAffiche(deal)} à ${deal.prixPromo} DH${suffixeEnseigne(deal)}`;
}

export function dealTitle(deal: DealTitre): string {
  return avecSuffixe(dealOgTitle(deal));
}

export function dealMetaDescription(deal: DealTitre): string {
  if (!remiseCredible(deal)) return `${dealOgTitle(deal)}.`;
  return `${titreAffiche(deal)} à ${deal.prixPromo} DH au lieu de ${deal.prixNormal} DH (-${discountPct(deal)} %)${suffixeEnseigne(deal)}.`;
}

/** Deal expiré ou promo terminée : pas de Product dans la page (lot SEO-4a). */
export function offreTerminee(deal: Pick<Deal, "statut" | "dateFin">): boolean {
  return deal.statut === "expire" || urgence(deal)?.mode === "expiree";
}

/**
 * Product + Offer (schema.org) — CONTRAT-V1 §1 : un deal expiré reste 200
 * et affiché (jamais 404), donc les données structurées doivent rester
 * honnêtes avec ce que la page montre réellement, pas prétendre que
 * l'offre est encore active.
 *
 * Lot GEO du 21/07/2026 (constat par curl sur 3 deals prod réels,
 * `Bodyboard`/`iPhone 16`/`Cafetière Evora`) — deux défauts confirmés :
 * - `image` pointait toujours sur le PNG générique du site, même pour un
 *   deal ayant une vraie photo (`imageKey` posé, `<img src="/img/deals/...">`
 *   déjà rendu dans la page) — jamais lu ici. Corrigé : URL absolue vers la
 *   photo réelle du deal quand `imageKey` existe (jamais une URL Supabase,
 *   toujours via la route proxy, CONTRAT-V1 §6), repli sur le générique sinon.
 * - Aucun `seller` malgré une enseigne renseignée et déjà visible ailleurs
 *   sur la page (`dealDescription()` affichait "chez carrefour" pour le
 *   deal Cafetière sans que le JSON-LD n'en dise rien). `seller` (pas
 *   `brand` : l'enseigne est le POINT DE VENTE, pas le fabricant du
 *   produit) ajouté sur l'Offer quand `enseigneNom` existe — jamais
 *   `nomVendeur` (texte libre non curé, mauvaise source pour un nom
 *   d'organisation structuré).
 *
 * Lot SEO-4a : un deal expiré ou une promo terminée n'émet plus de Product
 * (`offreTerminee`) — l'offre émise est donc toujours InStock.
 * `priceValidUntil` est inclus dès que `dateFin` existe.
 */
export function dealJsonLd(deal: Deal, canonicalPath: string) {
  const url = new URL(canonicalPath, SITE_URL).toString();
  const image = deal.imageKey
    ? new URL(`/img/deals/${deal.publicId}`, SITE_URL).toString()
    : new URL("/opengraph-image", SITE_URL).toString();

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: titreAffiche(deal),
    description: dealDescription(deal),
    image,
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "MAD",
      price: deal.prixPromo,
      availability: "https://schema.org/InStock",
      ...(deal.dateFin ? { priceValidUntil: deal.dateFin } : {}),
      ...(deal.enseigneNom ? { seller: { "@type": "Organization", name: deal.enseigneNom } } : {}),
    },
  };
}
