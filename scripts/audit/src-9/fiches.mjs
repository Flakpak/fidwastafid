// SRC-9 — contrôle hors ligne des fiches tirées (aucun réseau). Critère « fiche juste » : README.md.
import { createRequire } from "node:module";
import { jsonLdProduits, lireLd, parseMontant } from "../src-ht-2/analyse.mjs";
import { variantesWoo } from "../src-7/lecture.mjs";
import { texteProduit } from "../src-ht-3/lecture.mjs";
import { MENTIONS } from "./regles.mjs";
const cheerio = createRequire(new URL("../../../apps/pipeline/package.json", import.meta.url))("cheerio");
const net = (s) => String(s ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const cle = (s) => net(cheerio.load(`<i>${s}</i>`)("i").text()).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "");
const egal = (a, b) => a != null && b != null && Math.abs(a - b) < 0.51;
const fichier = (u) => (u ? decodeURIComponent(new URL(u, "https://x.ma").pathname.split("/").at(-1)).replace(/-\d+x\d+(?=\.\w+$)|-scaled(?=\.\w+$)|\.\w+$/g, "").toLowerCase() : null);

/** Prix, prix barré et stock du produit de la fiche, hors produits liés. */
function lire($, html, d) {
  const vw = variantesWoo(html);
  if (vw?.lisible) {
    const v = vw.liste.find((x) => x.id === d.varianteId) ?? null;
    if (v) return { prix: v.prix, barre: v.barre, stock: v.stock, version: v.attributs };
  }
  const ld = jsonLdProduits(html).map(lireLd)[0];
  const zone = $("div.product .summary, .summary.entry-summary, .product-main, product-info, .product-info-main, .product__info-wrapper, .product-single, .elementor-widget-woocommerce-product-price").first();
  const z = zone.length ? zone : $("h1").first().closest("section, main, body");
  const m = (sel) => parseMontant(net(z.find(sel).first().text()).split(/dhs?|mad|د/i)[0]);
  return { prixLd: ld?.prix ?? [], stockLd: ld?.disponible ?? null, prix: m("ins, .price--highlight, .price-item--sale, .price__sale .price-item--sale"), barre: m("del, s, .price--compare, .price__sale .price-item--regular"), texteZone: net(z.text()).slice(0, 700) };
}
export function controler(page, d) {
  if (page?.statut !== 200) return { titre: d.titre, juste: false, raison: `fiche non lue (${page?.statut ?? page?.erreur})` };
  const html = page.corps;
  const $ = cheerio.load(html);
  const h1 = net($("h1").first().text());
  const l = lire($, html, d);
  // Shopify : la version affichée est écrite dans le JSON du produit de la page.
  const shop = d.varianteId ? new RegExp(`"id":\\s*${d.varianteId}\\b[^{}]*?"available":\\s*(true|false)`).exec(html)?.[1] : null;
  const texte = texteProduit(html);
  const visibles = [...texte.matchAll(/\d{1,3}(?:[ .,\u00a0]\d{3})+(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?/g)].map((x) => parseMontant(x[0]));
  const prix = egal(l.prix, d.prix) || (l.prixLd ?? []).some((x) => egal(x, d.prix));
  const barre = egal(l.barre, d.barre) || (l.barre == null && visibles.some((x) => egal(x, d.barre)));
  const stock = l.stock ?? l.stockLd ?? (shop ? shop === "true" : null);
  const images = new Set($("img, source, a, meta[property='og:image']").map((_, e) => [$(e).attr("src"), $(e).attr("data-src"), $(e).attr("data-large_image"), $(e).attr("href"), $(e).attr("content")]).get().filter((u) => /\.(jpe?g|png|webp|avif)/i.test(u ?? "")).map((u) => { try { return fichier(u); } catch { return null; } }));
  const photo = images.has(fichier(d.image));
  const titre = cle(h1) === cle(d.titre);
  const mentions = [...texte.matchAll(MENTIONS)].map((m) => texte.slice(Math.max(0, m.index - 50), m.index + 50));
  const raison = !titre ? `titre différent : ${h1.slice(0, 80)}` : !prix ? "prix" : !barre ? "prix barré" : stock !== true ? `stock ${stock}` : !photo ? "photo" : null;
  return { titre: d.titre, version: d.version ?? null, prix: d.prix, barre: d.barre, lu: { prix: l.prix ?? l.prixLd?.[0], barre: l.barre, stock }, juste: raison === null, raison, mentions, garantie: [...texte.matchAll(/garanti\p{L}*/giu)].slice(0, 3).map((m) => texte.slice(Math.max(0, m.index - 40), m.index + 50)), zone: raison ? l.texteZone : undefined };
}
