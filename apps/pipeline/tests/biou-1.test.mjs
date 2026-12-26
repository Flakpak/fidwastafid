import sharp from "sharp";
import { sniffImageMime } from "@fidwastafid/schemas";
import {
  bilanImages,
  examinerImage,
  obtenirImage,
  preparerImage,
  reconnaitrePhoto,
  REFUS,
  reinitialiserBilanImages,
  SEUIL_PETITE_PX,
  telechargerImage,
  traiterImage,
} from "../images.mjs";
import { ligneARattraper, ligneResumeImages, rattraperImage } from "../_lib/rattrapageImage.mjs";

/**
 * Lot BIOU-1 — quarante-troisième amendement. Offline : aucun réseau, aucune
 * base, aucun stockage (job CI "quality"). Le passage du brouillon rattrapé
 * par la publication automatique est vérifié contre un Postgres réel dans
 * apps/web/tests/integration.ts.
 */

let pass = 0;
let fail = 0;
function check(label, condition) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

const image = (format, cote, options = {}) => {
  const toile = sharp({ create: { width: cote, height: cote, channels: 3, background: { r: 200, g: 40, b: 40 } } });
  return toile[format](options).toBuffer();
};
const reponse = (octets, type) => new Response(octets, { status: 200, headers: { "content-type": type } });

console.log("reconnaissance par les premiers octets (fonction partagée avec l'admin)");
const jpeg = await image("jpeg", 1000);
const png = await image("png", 1000);
const webp = await image("webp", 1000);
check("JPEG → image/jpeg", sniffImageMime(jpeg) === "image/jpeg");
check("PNG → image/png", sniffImageMime(png) === "image/png");
check("WebP → image/webp", sniffImageMime(webp) === "image/webp");

console.log("téléchargement : le Content-Type annoncé n'est plus un critère");
for (const [nom, octets] of [["JPEG", jpeg], ["PNG", png], ["WebP", webp]]) {
  const recu = await telechargerImage("https://exemple.test/x", { envoyer: async () => reponse(octets, "application/octet-stream") });
  const verdict = await examinerImage(recu);
  check(`${nom} servi en application/octet-stream → accepté`, verdict.ok && verdict.mime === sniffImageMime(octets));
}

console.log("refus nommés");
const html = Buffer.from("<!DOCTYPE html><html><body>Not found</body></html>");
const recuHtml = await telechargerImage("https://exemple.test/x", { envoyer: async () => reponse(html, "image/jpeg") });
check("page HTML annoncée image/jpeg → image_format_inconnu", (await examinerImage(recuHtml)).motif === REFUS.formatInconnu);
const tronque = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
check("signature JPEG sans image décodable → image_illisible", (await examinerImage(tronque)).motif === REFUS.illisible);
check("plus de refus image_trop_petite", !Object.values(REFUS).includes("image_trop_petite") && Object.keys(REFUS).length === 2);
const v150 = await examinerImage(await image("png", 150));
check("150 px → acceptée et comptée comme petite (information, pas un refus)", v150.ok && v150.petite === true);
const v200 = await examinerImage(await image("png", SEUIL_PETITE_PX));
check(`${SEUIL_PETITE_PX} px pile → acceptée, pas petite`, v200.ok && v200.petite === false);
const large = await sharp({ create: { width: 1000, height: 150, channels: 3, background: "#fff" } }).png().toBuffer();
const vLarge = await examinerImage(large);
check("1000 × 150 → acceptée, petite (plus petit côté)", vLarge.ok && vLarge.petite === true);
const leger = await image("webp", 1000, { quality: 80 });
check(`WebP 1000 px de ${(leger.length / 1024).toFixed(1)} Ko (< 4,6 Ko) → accepté, le poids n'est pas un critère`, leger.length < 4710 && (await examinerImage(leger)).ok);

console.log("AVIF (soixante-septième amendement) : pipeline seulement");
const bruit = Buffer.from(Array.from({ length: 300 * 200 * 3 }, (_, i) => (i * 7919 + Math.floor(i / 997) * 31) % 256));
const avif = await sharp(bruit, { raw: { width: 300, height: 200, channels: 3 } }).avif().toBuffer();
const lirePhoto = (octets) => preparerImage({ photo_url: "https://exemple.test/p.avif" }, "avif", { telecharger: async () => octets });
const marquer = (marques) => {
  const entete = Buffer.alloc(16 + 4 * (marques.length - 1));
  entete.writeUInt32BE(entete.length, 0);
  entete.write("ftyp" + marques[0], 4, "latin1");
  marques.slice(1).forEach((m, i) => entete.write(m, 16 + 4 * i, "latin1"));
  return Buffer.concat([entete, avif.subarray(avif.readUInt32BE(0))]);
};
const vAvif = await examinerImage(avif);
check("AVIF valide → accepté, dimensions lues", vAvif.ok && vAvif.mime === "image/avif" && vAvif.largeur === 300 && vAvif.hauteur === 200);
const lu = await lirePhoto(avif);
const luMeta = lu.webp && (await sharp(lu.webp).metadata());
check("AVIF valide → converti en WebP, mêmes dimensions", lu.statut === "pret" && sniffImageMime(lu.webp) === "image/webp" && luMeta.width === 300 && luMeta.height === 200);
check("AVIF à marque principale mif1 → accepté", (await examinerImage(marquer(["mif1", "avif", "miaf"]))).ok);
check("AVIF tronqué dans l'en-tête → image_illisible", (await examinerImage(avif.subarray(0, 60))).motif === REFUS.illisible);
for (const part of [0.1, 0.5, 0.99]) {
  reinitialiserBilanImages();
  const r = await lirePhoto(avif.subarray(0, Math.floor(avif.length * part)));
  const b = bilanImages();
  check(`AVIF tronqué à ${part * 100} % → refusé et compté, aucun WebP`, r.statut !== "pret" && !r.webp && Object.values({ ...b.refus, ...b.echecs }).join() === "1");
}
for (const marques of [["heic", "mif1", "heic"], ["mif1", "heic"], ["heix", "avif"], ["mif1", "miaf"]]) {
  check(`HEIC ou autre HEIF (${marques.join(", ")}) → image_format_inconnu`, (await examinerImage(marquer(marques))).motif === REFUS.formatInconnu);
}
check("fonction partagée avec l'admin : AVIF toujours inconnu", sniffImageMime(avif) === null && reconnaitrePhoto(avif) === "image/avif");
check("JPEG, PNG, WebP : même réponse que la fonction partagée", [jpeg, png, webp, html].every((o) => reconnaitrePhoto(o) === sniffImageMime(o)));

console.log("traiterImage : type stocké, refus comptés, rien de muet");
process.env.SUPABASE_URL = "https://stockage.test";
process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
reinitialiserBilanImages();
const requetes = [];
const pool = { query: async (sql, params) => requetes.push({ sql, params }) };
let envoi = null;
const envoyerStockage = async (url, init) => {
  envoi = { url, type: init.headers["Content-Type"], octets: init.body };
  return new Response("{}", { status: 200 });
};
const ok = await traiterImage({ photo_url: "https://exemple.test/p.WEBP" }, "pubid00001", pool, {
  telecharger: async () => jpeg,
  envoyerStockage,
});
check("JPEG reçu → traité", ok.statut === "ok");
check("type stocké = type reconnu des octets stockés (WebP ré-encodé), jamais celui d'origine", envoi?.type === "image/webp" && sniffImageMime(envoi.octets) === "image/webp");
check("image_key et image_source écrits", requetes.length === 1 && requetes[0].params[0] === "deals/pubid00001.webp" && requetes[0].params[1] === "https://exemple.test/p.WEBP");
envoi = null;
const refus = await traiterImage({ photo_url: "https://exemple.test/p" }, "pubid00002", pool, { telecharger: async () => html, envoyerStockage });
check("HTML → refus image_format_inconnu, rien stocké ni écrit", refus.statut === "refus" && refus.motif === REFUS.formatInconnu && envoi === null && requetes.length === 1);
const echec = await traiterImage({ photo_url: "https://exemple.test/p" }, "pubid00003", pool, {
  telecharger: async () => {
    throw new Error("HTTP 404");
  },
  envoyerStockage,
});
check("téléchargement en échec → compté (image_echec_telechargement)", echec.statut === "echec" && echec.motif === "image_echec_telechargement");
const petite = await traiterImage({ photo_url: "https://exemple.test/vignette.jpg" }, "pubid00004", pool, {
  telecharger: async () => image("jpeg", 150),
  envoyerStockage,
});
check("vignette de 150 px → stockée (aucun refus de taille)", petite.statut === "ok" && requetes.length === 2);
const bilan = bilanImages();
check(
  "bilan : 2 traitées dont 1 petite, 1 refus, 1 échec",
  bilan.traitees === 2 && bilan.petites === 1 && bilan.refus[REFUS.formatInconnu] === 1 && bilan.echecs.image_echec_telechargement === 1
);

console.log("chemin d'obtention (celui du pipeline et de l'essai) : originale, puis vignette");
const sylius = "https://img.test/web/cache/sylius_medium/ab/cd/x.jpg";
const original = "https://img.test/web/ab/cd/x.jpg";
const vus = [];
const o1 = await obtenirImage(sylius, { telecharger: async (u) => (vus.push(u), u === original ? jpeg : await image("jpeg", 150)) });
check("Sylius : l'originale d'abord", o1.variante === "originale" && vus[0] === original && vus.length === 1);
const o2 = await obtenirImage(sylius, {
  telecharger: async (u) => {
    if (u === original) throw new Error("HTTP 404");
    return image("jpeg", 150);
  },
});
check("originale indisponible → vignette, retenue même petite", o2.variante === "vignette" && o2.verdict.ok && o2.verdict.petite);
const o3 = await obtenirImage(sylius, { telecharger: async (u) => (u === original ? html : jpeg) });
check("originale non reconnue → vignette", o3.variante === "vignette" && o3.verdict.ok);
const o4 = await obtenirImage("https://exemple.test/p.WEBP", { telecharger: async () => webp });
check("sans segment de cache → URL d'origine", o4.variante === "origine" && o4.verdict.ok);

console.log("rattrapage d'un brouillon image_absente");
const brouillon = { public_id: "brouil0001", statut: "auto_draft", soumis: false, image_key: null, image_purgee_le: null, motifs_publication_auto: ["image_absente"] };
check("brouillon au seul motif image_absente → rattrapé", ligneARattraper([brouillon]) === brouillon);
check("autre motif en plus → non rattrapé", ligneARattraper([{ ...brouillon, motifs_publication_auto: ["image_absente", "categorie_autre"] }]) === null);
check("soumission communautaire → non rattrapée", ligneARattraper([{ ...brouillon, soumis: true }]) === null);
check("deal programmé → non rattrapé", ligneARattraper([{ ...brouillon, statut: "programme" }]) === null);
const illustre = { ...brouillon, public_id: "illust0001", image_key: "deals/illust0001.webp" };
check("deal déjà illustré → jamais touché", ligneARattraper([illustre]) === null);
check("image purgée → rattrapable", ligneARattraper([{ ...brouillon, image_key: "deals/x.webp", image_purgee_le: "2026-12-01" }]) !== null);
const appels = [];
const ligne = { ...brouillon };
const v = await rattraperImage(pool, ligne, "https://exemple.test/b.WEBP", {
  traiter: async (deal, publicId) => (appels.push([deal.photo_url, publicId]), { statut: "ok" }),
});
check("rattrapage : même traitement (traiterImage) sur le public_id du brouillon", v.statut === "ok" && appels.length === 1 && appels[0][1] === "brouil0001");
check("rattrapage : ligne en mémoire illustrée (pas de second téléchargement)", ligne.image_key === "deals/brouil0001.webp" && ligneARattraper([ligne]) === null);

console.log("résumé Discord du run");
check("rien à signaler → aucune ligne", ligneResumeImages("biougnach", 0, { traitees: 0, refus: {}, echecs: {} }) === null);
check(
  "rattrapées, refus et échecs par motif, petites en information",
  ligneResumeImages("biougnach", 70, { traitees: 75, petites: 3, refus: { image_illisible: 2 }, echecs: { image_echec_telechargement: 1 } }) ===
    "🖼️ biougnach : images rattrapées : 70, refus : 2 (image_illisible 2), échecs : 1 (image_echec_telechargement 1), petites (< 200 px, retenues) : 3"
);
check("petites seules → une ligne d'information", ligneResumeImages("bringo-casablanca", 0, { traitees: 4, petites: 4, refus: {}, echecs: {} }) === "🖼️ bringo-casablanca : images rattrapées : 0, refus : 0, petites (< 200 px, retenues) : 4");

console.log(`\n${pass} ok, ${fail} échec(s)`);
if (fail > 0) process.exit(1);
