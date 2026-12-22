import { creerStockage } from "@fidwastafid/ingestion/lib/stockageImages.mjs";

/**
 * Lecture des octets bruts d'une image de deal depuis Supabase Storage —
 * partagée par la route proxy (apps/web/src/app/img/deals/[publicId]/route.ts)
 * et par generateMetadata (apps/web/src/app/deal/[slugAndId]/page.tsx, qui a
 * besoin des dimensions réelles pour og:image:width/height, cf. ogImageJpeg.ts).
 * Un seul point qui parle au backend de stockage actuel (même principe que
 * apps/web/src/app/api/v1/_lib/dealImage.ts côté écriture).
 *
 * Nouvelles clés Supabase (sb_secret_...) : header `apikey` uniquement,
 * jamais `Authorization: Bearer` (docs/MIGRATION-CLES-SUPABASE.md).
 *
 * Recette (REC-1) : sans clé, lecture seule par l'URL publique du stockage (aucune clé
 * Supabase n'est jamais présente en recette) ; si l'URL publique n'existe pas, l'image est
 * simplement absente (null), jamais une erreur. Aucun effet en production (clé présente).
 */
export async function fetchDealImageBytes(imageKey: string): Promise<Buffer | null> {
  // DATA-4b : un seul module d'accès (moteur choisi par STOCKAGE_IMAGES) ; comportement Supabase inchangé.
  return creerStockage().lire(imageKey);
}
