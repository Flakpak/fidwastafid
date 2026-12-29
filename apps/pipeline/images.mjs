// ============================================================
// FIDWASTAFID — Module image du pipeline (CONTRAT-V1 §6)
//
// Exporte traiterImage(deal, publicId, pool), appelée par insert-deals.mjs
// APRÈS l'insertion réussie de chaque deal ayant un photo_url. Périmètre :
// deals Bringo uniquement — les deals catalogue (extract-catalogue.mjs)
// n'ont pas d'image individuelle extraite (décision actée, cf. audit du
// 2026-07-15 : Claude ne reçoit que l'image de la page entière, aucune
// coordonnée par produit n'est disponible).
//
// Symétrie voulue avec la route proxy du dépôt frère
// (apps/web/src/app/img/deals/[publicId]/route.ts) : même bucket
// (deals-images), même clé (deals/{publicId}.webp), même fetch natif sans
// SDK Supabase — c'est la même paire upload/lecture, juste aux deux
// extrémités du pipeline.
//
// Aucune erreur ici ne doit jamais faire échouer l'insertion d'un deal :
// une image ratée laisse image_key à NULL et le traitement continue. Elle
// n'est jamais muette pour autant (quarante-troisième amendement) : chaque
// refus ou échec est compté par motif (bilanImages) et remonte au résumé
// Discord du run.
//
// Reconnaissance (quarante-troisième amendement, lot BIOU-1) : par les
// premiers octets (JPEG, PNG, WebP, et AVIF depuis le soixante-septième
// amendement), jamais par le Content-Type annoncé —
// Biougnach sert ses images en application/octet-stream. Retenue si son
// format est reconnu et si ses dimensions se lisent ; ni sa taille ni son
// poids ne sont des critères de refus. Les images de moins de 200 px sur
// leur plus petit côté sont seulement comptées (information du résumé).
// ============================================================

import sharp from "sharp";
import { sniffImageMime } from "@fidwastafid/schemas";
import { causeTelechargement } from "./_lib/photosNonLues.mjs";
import { DISPARUE, requeter } from "./robots.mjs";

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 10 * 1024 * 1024; // 10 Mo
const MAX_COTE = 1200; // px, côté le plus long
const WEBP_QUALITE = 80;
/**
 * Plus petit côté sous lequel une image retenue est comptée comme petite.
 * Information seulement, jamais un refus (quarante-troisième amendement).
 */
import { SEUIL_PETITE_PX as SEUIL } from "@fidwastafid/ingestion/lib/rattrapageImage.mjs";
export const SEUIL_PETITE_PX = SEUIL;

/** Refus nommés (quarante-troisième amendement). */
export const REFUS = {
  formatInconnu: "image_format_inconnu",
  illisible: "image_illisible",
};

/** AVIF aux premiers octets : boîte « ftyp » dont une marque est « avif », et aucune marque HEIC. */
function estAvif(octets) {
  const lire = (debut) => octets.subarray(debut, debut + 4).toString("latin1");
  if (octets.length < 16 || lire(4) !== "ftyp") return false;
  const marques = [lire(8)];
  for (let i = 16; i + 4 <= Math.min(octets.readUInt32BE(0), octets.length); i += 4) marques.push(lire(i));
  return marques.includes("avif") && !marques.some((m) => /^he[iv]/.test(m));
}

/**
 * Format d'une photo du pipeline : la fonction partagée avec l'upload admin, plus l'AVIF (soixante-septième
 * amendement). L'AVIF n'est reconnu qu'ici : l'upload admin garde JPEG, PNG et WebP.
 */
export const reconnaitrePhoto = (octets) => sniffImageMime(octets) ?? (estAvif(octets) ? "image/avif" : null);

/**
 * Verdict sur des octets téléchargés, sans réseau ni stockage. Pur (hors
 * décodage sharp) : utilisé par traiterImage et par l'essai à blanc.
 * `petite` : plus petit côté < SEUIL_PETITE_PX (compté, jamais refusé).
 * @returns {Promise<{ ok: true, mime: string, largeur: number, hauteur: number, petite: boolean } | { ok: false, motif: string }>}
 */
export async function examinerImage(octets) {
  const mime = reconnaitrePhoto(octets);
  if (!mime) return { ok: false, motif: REFUS.formatInconnu };
  let meta;
  try {
    meta = await sharp(octets).metadata();
  } catch {
    return { ok: false, motif: REFUS.illisible };
  }
  const { width: largeur, height: hauteur } = meta;
  if (!(largeur > 0 && hauteur > 0)) return { ok: false, motif: REFUS.illisible };
  return { ok: true, mime, largeur, hauteur, petite: Math.min(largeur, hauteur) < SEUIL_PETITE_PX };
}

/** Échecs (hors refus) par étape : comptés, jamais muets. */
const MOTIF_ECHEC = {
  "téléchargement": "image_echec_telechargement",
  "reconnaissance": "image_echec_reconnaissance",
  "traitement sharp": "image_echec_reencodage",
  "upload storage": "image_echec_stockage",
  "mise à jour image_key": "image_echec_ecriture",
};

// Bilan du processus (un processus insert-deals = une source).
const bilan = { traitees: 0, petites: 0, refus: {}, echecs: {} };
/** Causes lisibles des photos non lues (message de fin de collecte, lot SOURCES-2). */
let causes = {};
const LIBELLE_REFUS = { [REFUS.formatInconnu]: "format non reconnu", [REFUS.illisible]: "image illisible" };
const CAUSE_ETAPE = {
  "reconnaissance": "image illisible",
  "traitement sharp": "conversion impossible",
  "upload storage": "dépôt en échec",
  "mise à jour image_key": "écriture en échec",
};
const compter = (table, motif) => (table[motif] = (table[motif] ?? 0) + 1);

/** Copie du bilan : images traitées (dont petites), refus et échecs par motif. */
export function bilanImages() {
  return { traitees: bilan.traitees, petites: bilan.petites, refus: { ...bilan.refus }, echecs: { ...bilan.echecs } };
}

/** Causes des photos non lues de ce processus : { cause: nombre }. */
export const causesImages = () => ({ ...causes });

/** Remise à zéro (tests). */
export function reinitialiserBilanImages() {
  bilan.traitees = 0;
  bilan.petites = 0;
  bilan.refus = {};
  bilan.echecs = {};
  causes = {};
}

/**
 * Retire un segment /cache/<filtre>/ d'une URL Sylius (ex. sylius_medium)
 * pour tenter l'image originale plutôt que le thumbnail de listing —
 * optimisation d'ingestion pure, la valeur photo_url archivée par
 * scraper-bringo.mjs n'est jamais modifiée (cf. audit du 2026-07-15).
 * Motif générique /cache/[^/]+/ uniquement, rien de codé en dur au-delà :
 * si le motif n'apparaît pas, l'URL revient inchangée.
 */
function enleverSegmentCache(url) {
  return url.replace(/\/cache\/[^/]+\//, "/");
}

/**
 * Télécharge photo_url avec garde-fous : délai (delaiMs), taille
 * max vérifiée sur Content-Length ET sur le flux réel (un serveur peut
 * mentir ou omettre l'en-tête). Le Content-Type n'est PAS un critère
 * (quarante-troisième amendement) : le type est reconnu ensuite par les
 * premiers octets (examinerImage). Retourne un Buffer ou lève.
 */
export async function telechargerImage(url, { envoyer = requeter } = {}) {
  const res = await envoyer(url, { delaiMs: TIMEOUT_MS, attendus: DISPARUE });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const contentLength = Number(res.headers.get("content-length") || 0);
  if (contentLength > MAX_BYTES) {
    throw new Error(`taille annoncée ${contentLength} octets > ${MAX_BYTES}`);
  }

  if (!res.body) throw new Error("réponse sans corps");
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error(`flux dépasse ${MAX_BYTES} octets — abandon`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Redimensionne (jamais d'agrandissement) + convertit en WebP qualité 80. */
async function traiterAvecSharp(buffer) {
  return sharp(buffer)
    .resize(MAX_COTE, MAX_COTE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITE })
    .toBuffer();
}

/**
 * Nouvelles clés Supabase (sb_secret_...) : header `apikey` uniquement,
 * jamais `Authorization: Bearer` — ce ne sont pas des JWT (alignement sur
 * la migration du monorepo frère, voir
 * ../fidwastafid/docs/MIGRATION-CLES-SUPABASE.md). Migration terminée
 * (19/07/2026) : plus de fallback vers l'ancienne `service_role`,
 * désactivée côté Dashboard Supabase.
 */
function storageAuthHeaders() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) throw new Error("SUPABASE_SECRET_KEY manquant.");
  return { apikey: secretKey };
}

/**
 * Upload fetch natif — LE point à réécrire le jour d'un changement de
 * backend de stockage (même logique que fetchImageFromStorage côté route
 * proxy du dépôt frère, en sens inverse).
 */
async function uploaderVersStorage(publicId, webpBuffer, envoyer = fetch) {
  // Type du fichier stocké reconnu par ses premiers octets (quarante-troisième
  // amendement), jamais repris du Content-Type d'origine. Le fichier stocké
  // est toujours le WebP ré-encodé par sharp (§6, comme l'upload admin) :
  // image/webp, le type que sert /img/deals/[publicId].
  const type = sniffImageMime(webpBuffer);
  if (type !== "image/webp") throw new Error(`fichier ré-encodé non reconnu comme WebP (${type ?? "inconnu"})`);
  const url = `${process.env.SUPABASE_URL}/storage/v1/object/deals-images/deals/${publicId}.webp`;
  const res = await envoyer(url, {
    method: "POST",
    headers: {
      ...storageAuthHeaders(),
      "Content-Type": type,
      // Une fiche réactivée peut remplacer son image (lot SEO-2i).
      "x-upsert": "true",
    },
    body: webpBuffer,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`upload storage ${res.status} : ${body.slice(0, 200)}`);
  }
}

/**
 * Storage disponible si SUPABASE_URL + SUPABASE_SECRET_KEY — exporté pour
 * que le garde principal d'insert-deals.mjs (avertissement one-shot en
 * début de run) partage exactement la même condition que le garde de
 * dernier recours ci-dessous, sans dupliquer la logique à deux endroits.
 * Migration terminée (19/07/2026) : plus de repli sur SUPABASE_SERVICE_ROLE_KEY.
 */
export function storageDisponible() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
}

/**
 * Chemin unique d'obtention d'une image, celui du pipeline (et de l'essai à
 * blanc BIOU-1) : l'originale d'abord quand l'URL porte un segment de cache
 * Sylius, la vignette en repli si l'originale ne se télécharge pas ou n'est
 * pas une image reconnue ; sinon l'URL d'origine. Lève si le dernier
 * téléchargement échoue.
 * @returns {Promise<{ octets: Buffer, verdict: object, url: string, variante: "originale" | "vignette" | "origine" }>}
 */
export async function obtenirImage(photoUrl, { telecharger = telechargerImage, journal = () => {} } = {}) {
  const urlOriginale = enleverSegmentCache(photoUrl);
  if (urlOriginale !== photoUrl) {
    try {
      const octets = await telecharger(urlOriginale);
      const verdict = await examinerImage(octets);
      if (verdict.ok) {
        journal("source originale utilisée (segment cache retiré)");
        return { octets, verdict, url: urlOriginale, variante: "originale" };
      }
      journal(`originale refusée (${verdict.motif}) — repli sur le thumbnail`);
    } catch (err) {
      journal(`originale indisponible (${err.message}) — repli sur le thumbnail`);
    }
    const octets = await telecharger(photoUrl);
    journal("thumbnail utilisé (fallback)");
    return { octets, verdict: await examinerImage(octets), url: photoUrl, variante: "vignette" };
  }
  const octets = await telecharger(photoUrl);
  journal("URL d'origine utilisée (aucun segment cache détecté)");
  return { octets, verdict: await examinerImage(octets), url: photoUrl, variante: "origine" };
}

/**
 * pool : le client pg déjà ouvert par insert-deals.mjs (pg.Client), passé
 * tel quel — Client et Pool partagent la même interface .query(), donc ce
 * paramètre fonctionne avec l'un ou l'autre sans adaptation.
 *
 * Verdict retourné, et compté dans bilanImages() :
 * - { statut: "ok" } : image stockée, image_key et image_source écrits ;
 * - { statut: "refus", motif } : fichier téléchargé mais refusé (REFUS) ;
 * - { statut: "echec", motif } : téléchargement, ré-encodage, upload ou
 *   écriture en échec ;
 * - { statut: "ignore" } : pas de photo_url, ou stockage non configuré.
 * `options` (tests) : telecharger, envoyerStockage.
 */
/**
 * Première moitié du traitement, commune aux deux modes (lot DATA-3b) : téléchargement (originale d'abord, vignette
 * en repli), reconnaissance par les premiers octets, réduction en WebP. Compte les refus, les petites images et
 * les échecs de ces trois étapes dans le même bilan que traiterImage.
 * @returns {Promise<{ statut: "pret", webp: Buffer } | { statut: "refus" | "echec", motif: string }>}
 */
export async function preparerImage(deal, publicId, { telecharger = telechargerImage } = {}) {
  let etape = "téléchargement";
  try {
    const { octets: original, verdict } = await obtenirImage(deal.photo_url, {
      telecharger,
      journal: (message) => console.log(`  🖼️  [${publicId}] ${message}`),
    });

    etape = "reconnaissance";
    if (!verdict.ok) {
      compter(bilan.refus, verdict.motif);
      compter(causes, LIBELLE_REFUS[verdict.motif] ?? verdict.motif);
      console.log(`  🖼️  ⚠️  [${publicId}] image refusée (${verdict.motif}) : ${deal.photo_url}`);
      return { statut: "refus", motif: verdict.motif };
    }
    if (verdict.petite) bilan.petites++;

    etape = "traitement sharp";
    return { statut: "pret", webp: await traiterAvecSharp(original) };
  } catch (err) {
    const motif = MOTIF_ECHEC[etape] ?? "image_echec";
    compter(bilan.echecs, motif);
    compter(causes, CAUSE_ETAPE[etape] ?? causeTelechargement(err));
    console.log(`  🖼️  ⚠️  [${publicId}] échec image (${etape}) : ${err.message}`);
    return { statut: "echec", motif };
  }
}

/** Seconde moitié côté API (lot DATA-3b) : l'image est déposée sur le serveur ; compte comme traitée ou en échec de stockage. */
export async function conclureImageApi(publicId, webp, deposer) {
  try {
    await deposer(webp);
  } catch (err) {
    compterEchecStockage();
    console.log(`  🖼️  ⚠️  [${publicId}] échec image (upload storage) : ${err.message}`);
    return { statut: "echec", motif: MOTIF_ECHEC["upload storage"], erreur: err };
  }
  bilan.traitees++;
  console.log(`  🖼️  [${publicId}] image traitée (${webp.length} octets webp).`);
  return { statut: "ok" };
}

/** Coupe-circuit (mode « api ») : une image non envoyée, ni même téléchargée, compte comme un échec de stockage. */
export function compterEchecStockage() {
  compter(bilan.echecs, MOTIF_ECHEC["upload storage"]);
  compter(causes, CAUSE_ETAPE["upload storage"]);
}

export async function traiterImage(deal, publicId, pool, { telecharger = telechargerImage, envoyerStockage = fetch } = {}) {
  if (!deal.photo_url) return { statut: "ignore" };

  if (!storageDisponible()) {
    // Garde de dernier recours : le garde principal (avertissement one-shot
    // en début de run) vit dans insert-deals.mjs et évite normalement
    // d'arriver jusqu'ici. On n'insiste pas, on abandonne proprement.
    console.log(`  🖼️  [${publicId}] image ignorée (variables storage manquantes)`);
    return { statut: "ignore" };
  }

  const prete = await preparerImage(deal, publicId, { telecharger });
  if (prete.statut !== "pret") return prete;
  const { webp } = prete;

  let etape = "upload storage";
  try {
    await uploaderVersStorage(publicId, webp, envoyerStockage);

    etape = "mise à jour image_key";
    await pool.query("update deals set image_key = $1, image_source = $2 where public_id = $3", [
      `deals/${publicId}.webp`,
      deal.photo_url,
      publicId,
    ]);

    bilan.traitees++;
    console.log(`  🖼️  [${publicId}] image traitée (${webp.length} octets webp).`);
    return { statut: "ok" };
  } catch (err) {
    // image_key reste NULL — une image ratée ne bloque jamais le deal, qui
    // reste inséré et valide sans image. Comptée, jamais muette.
    const motif = MOTIF_ECHEC[etape] ?? "image_echec";
    compter(bilan.echecs, motif);
    compter(causes, CAUSE_ETAPE[etape]);
    console.log(`  🖼️  ⚠️  [${publicId}] échec image (${etape}) : ${err.message}`);
    return { statut: "echec", motif };
  }
}
