import sharp from "sharp";
import { sniffImageMime } from "@fidwastafid/schemas";
import { creerStockage } from "@fidwastafid/ingestion/lib/stockageImages.mjs";

/**
 * Traitement + stockage d'image de deal — commun aux deux voies
 * d'alimentation (POST .../image-depuis-lien, POST .../image, CONTRAT-V1
 * §4) : ré-encodage sharp (resize ≤1200px, WebP q80) puis upload Supabase
 * Storage sous `deals/{publicId}.webp`. Un seul point d'entrée pour que les
 * deux endpoints produisent exactement le même résultat (même convention de
 * clé, même bucket, mêmes garanties de sécurité sur le fichier stocké).
 */

const MAX_IMAGE_DIMENSION = 1200;
const WEBP_QUALITY = 80;

export class InvalidImageError extends Error {}
export class ImageProcessingError extends Error {}

/**
 * Détection du type réel par les premiers octets (magic bytes) — jamais le
 * Content-Type déclaré (header HTTP pour image-depuis-lien, extension/type
 * MIME du navigateur pour l'upload manuel), arbitrairement falsifiable dans
 * les deux cas. Un exécutable renommé `.jpg` ou envoyé avec
 * `Content-Type: image/jpeg` est rejeté ici, avant tout traitement sharp.
 * Fonction partagée avec le pipeline (packages/schemas, imageMime.ts,
 * quarante-troisième amendement) : une seule définition des signatures.
 */
export { sniffImageMime };

/**
 * Écriture d'une image — DATA-4b : tout passe par le module de stockage (@fidwastafid/ingestion, lib/stockageImages.mjs),
 * moteur choisi par STOCKAGE_IMAGES (« supabase » par défaut, comportement historique inchangé ; « disque » sur le serveur).
 * Remplacer un objet existant est la règle (x-upsert côté Supabase, renommage atomique sur disque).
 */
export async function uploadDealImage(imageKey: string, buffer: Buffer): Promise<void> {
  await creerStockage().ecrire(imageKey, buffer);
}

/**
 * Valide (magic bytes), ré-encode (sharp, métadonnées EXIF supprimées par
 * défaut faute de `keepMetadata`) et stocke une image de deal. Le fichier
 * ORIGINAL n'est jamais conservé — seul le WebP ré-encodé l'est, ce qui
 * neutralise tout contenu malveillant embarqué dans le fichier reçu
 * (payload caché après les données image, exploit visant un lecteur
 * d'image tiers, etc.) : sharp ne fait que relire les pixels décodés et en
 * réémettre un nouveau fichier propre.
 *
 * @throws {InvalidImageError} type de fichier non reconnu (jpeg/png/webp)
 * @throws {ImageProcessingError} sharp échoue à décoder/traiter les octets
 */
export async function processAndStoreDealImage(publicId: string, rawImage: Buffer): Promise<string> {
  if (!sniffImageMime(rawImage)) {
    throw new InvalidImageError("Type de fichier non reconnu (jpeg/png/webp attendu).");
  }

  let processed: Buffer;
  try {
    processed = await sharp(rawImage)
      .rotate() // auto-oriente selon l'EXIF avant que webp() ne l'efface
      .resize({ width: MAX_IMAGE_DIMENSION, height: MAX_IMAGE_DIMENSION, fit: "inside", withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch {
    throw new ImageProcessingError("Traitement de l'image impossible.");
  }

  // `deals/{publicId}.webp` — même clé qu'un remplacement précédent.
  // Limite acceptée (CONTRAT-V1 §6) : la route proxy /img/deals/[publicId]
  // sert avec s-maxage=2592000 (30 jours) — si ce deal avait DÉJÀ une image
  // en cache edge, le remplacement peut tarder à apparaître publiquement
  // jusqu'à 30 jours. Non problématique pour le cas initial (deal sans
  // image : aucun cache préexistant à purger) ; limite acceptée pour le cas
  // remplacement, aucune purge active n'est faite ici.
  const imageKey = `deals/${publicId}.webp`;
  await uploadDealImage(imageKey, processed);
  return imageKey;
}
