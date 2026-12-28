/**
 * SEC-AUTO-2 (avis Next.js du 15/12/2026 sur /_next/image : TIFF et PNG) : une photo envoyée par un visiteur est enregistrée
 * en WebP ou refusée, jamais gardée telle quelle. Vrai stockage sur disque (moteur du serveur), dans un dossier temporaire.
 */
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { sniffImageMime } from "@fidwastafid/schemas";

const dossier = await mkdtemp(join(tmpdir(), "fws-photo-"));
process.env.STOCKAGE_IMAGES = "disque";
process.env.STOCKAGE_IMAGES_DOSSIER = dossier;
const { creerStockage } = await import("@fidwastafid/ingestion/lib/stockageImages.mjs");
const { processAndStoreDealImage, InvalidImageError } = await import("../src/app/api/v1/_lib/dealImage.js");

const fichiers = async () => (await readdir(dossier, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name).sort();
const uni = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#c04020" } });

try {
  // TIFF, petit-boutiste et gros-boutiste : refusé, rien n'est écrit
  const tiff = await uni(64, 64).tiff().toBuffer();
  const tiffGros = Buffer.concat([Buffer.from([0x4d, 0x4d, 0x00, 0x2a]), tiff.subarray(4)]);
  assert.equal(tiff.subarray(0, 4).toString("hex"), "49492a00", "l'échantillon est bien un TIFF");
  for (const octets of [tiff, tiffGros]) await assert.rejects(processAndStoreDealImage("tiffvisiteur", octets), InvalidImageError);
  assert.deepEqual(await fichiers(), [], "TIFF refusé : aucun fichier enregistré");

  // PNG, ordinaire puis très étiré : enregistré en WebP, 1200 px au plus, octets d'origine absents
  for (const [id, largeur, hauteur] of [["pngordinaire", 1600, 900], ["pngetire", 1, 20000]] as const) {
    const png = await uni(largeur, hauteur).png().toBuffer();
    assert.equal(sniffImageMime(png), "image/png");
    const cle = await processAndStoreDealImage(id, png);
    assert.equal(cle, `deals/${id}.webp`);
    const garde = await creerStockage().lire(cle); // la lecture que fait /img/deals
    assert.ok(garde, `${id} : enregistré`);
    assert.equal(sniffImageMime(garde), "image/webp", `${id} : enregistré en WebP`);
    assert.equal(garde.includes(png.subarray(0, 8)), false, `${id} : aucune signature PNG dans le fichier gardé`);
    const m = await sharp(garde).metadata();
    assert.equal(m.format, "webp");
    assert.ok(m.width <= 1200 && m.height <= 1200, `${id} : ${m.width}x${m.height}`);
  }
  assert.deepEqual(await fichiers(), ["pngetire.webp", "pngordinaire.webp"], "seuls les WebP sont gardés");
} finally {
  await rm(dossier, { recursive: true, force: true });
}
console.log("Photo de visiteur : TIFF refusé, PNG enregistré en WebP, jamais gardés tels quels");
