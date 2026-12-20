// Parité DATA-3b — serveur local qui joue les enseignes, le stockage et le webhook Discord. Aucune requête réelle :
// le préchargement (preload.mjs) envoie tout ce qui était destiné à une enseigne vers ce serveur, sous
// /h/<hôte>/<chemin>. Réponses DÉTERMINISTES (fonction de l'URL seulement) : A, B et C reçoivent les mêmes.
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const h32 = (texte) => createHash("md5").update(texte).digest().readUInt32BE(0);
const centimes = (n) => String(Math.round(Number(n) * 100));
const mad = (n) => {
  const [e, d] = Number(n).toFixed(2).split(".");
  return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${d} MAD`;
};
const echapper = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Archives du jeu d'essai : lien → deal, jetons de chemin → deal (pour les API qui cherchent par identifiant). */
function indexer(racine) {
  const parLien = new Map();
  const parJeton = new Map();
  const photos = new Set();
  for (const jour of readdirSync(racine).filter((d) => /^j\d+$/.test(d))) {
    const sous = readdirSync(path.join(racine, jour)).find((d) => d.startsWith("extractions-"));
    for (const f of readdirSync(path.join(racine, jour, sous)).filter((x) => x.endsWith(".json") && !x.endsWith(".trace.json"))) {
      const a = JSON.parse(readFileSync(path.join(racine, jour, sous, f), "utf8"));
      for (const d of Array.isArray(a) ? a : (a.deals ?? [])) {
        if (d.photo_url) {
          const u = new URL(d.photo_url);
          photos.add(`${u.hostname}${u.pathname}${u.search}`);
        }
        if (!d.lien) continue;
        parLien.set(d.lien, d);
        try {
          const u = new URL(d.lien);
          for (const s of u.pathname.split("/").filter(Boolean)) {
            const j = decodeURIComponent(s).toLowerCase();
            if (!parJeton.has(j)) parJeton.set(j, d);
          }
          for (const v of u.searchParams.values()) if (!parJeton.has(v.toLowerCase())) parJeton.set(v.toLowerCase(), d);
        } catch {
          /* lien illisible : ignoré */
        }
      }
    }
  }
  return { parLien, parJeton, photos };
}

async function images() {
  const faire = (l, h, couleur) => sharp({ create: { width: l, height: h, channels: 3, background: couleur } }).png().toBuffer();
  const grandes = [];
  const petites = [];
  for (let i = 0; i < 16; i++) {
    const c = `hsl(${i * 22}, 55%, 45%)`;
    const rgb = { r: (i * 37) % 256, g: (i * 91) % 256, b: (i * 53) % 256 };
    void c;
    grandes.push(await faire(400 + (i % 4) * 40, 300, rgb));
    petites.push(await faire(100, 100, rgb));
  }
  return { grandes, petites };
}

/** Scénario d'une page ou d'une API : fonction du seul identifiant. */
const scenario = (id) => {
  const n = h32(id) % 100;
  return n < 14 ? "absent" : n < 22 ? "epuise" : n < 30 ? "prix_change" : "normal";
};

export async function demarrerEnseignes({ archives, port = 0, journalDemandes = null }) {
  const idx = indexer(archives);
  const im = await images();
  const serveur = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://local");
    const m = /^\/h\/([^/]+)(\/.*)?$/.exec(u.pathname);
    if (!m) return void ((res.statusCode = 404), res.end());
    const hote = m[1].toLowerCase();
    const chemin = (m[2] ?? "/") + u.search;
    const cheminSeul = m[2] ?? "/";
    journalDemandes?.push({ t: Date.now(), hote, chemin });
    const rep = (code, type, corps, entetes = {}) => {
      res.writeHead(code, { "content-type": type, ...entetes });
      res.end(corps);
    };
    const html = (code, corps, entetes) => rep(code, "text/html; charset=utf-8", `<html><body>${corps}</body></html>`, entetes);
    const json = (code, o) => rep(code, "application/json", JSON.stringify(o));
    const lien = `https://${hote}${chemin}`;

    if (cheminSeul === "/robots.txt") return rep(200, "text/plain", "User-agent: *\nAllow: /\n");

    // ----- images
    if (idx.photos.has(`${hote}${chemin}`)) {
      const h = h32(`${hote}${chemin}`);
      const n = h % 100;
      if (n < 80 || n >= 96) return rep(200, "image/png", h % 11 === 0 ? im.petites[h % 16] : im.grandes[h % 16]);
      if (n < 86) return rep(404, "text/plain", "not found");
      if (n < 90) return rep(200, "image/png", "<html>pas une image</html>");
      if (n < 94) return rep(200, "image/png", im.grandes[h % 16].subarray(0, 40));
      return rep(500, "text/plain", "erreur");
    }

    // ----- API par identifiant (Woo, Shopify .js, Carrefour, Biougnach)
    const woo = /^\/wp-json\/wc\/store\/v1\/products$/.exec(cheminSeul) && u.searchParams.get("slug");
    const shopify = /^\/products\/([^/]+)\.js$/.exec(cheminSeul)?.[1];
    const carrefour = /^\/api\/products\/slug\/([^/]+)$/.exec(cheminSeul)?.[1];
    const biougnach = /ProductItem\/?$/.test(cheminSeul) ? u.searchParams.get("ProductCode") : null;
    const ident = woo ?? shopify ?? carrefour ?? biougnach;
    if (ident !== null && ident !== undefined) {
      const deal = idx.parJeton.get(decodeURIComponent(ident).toLowerCase());
      const sc = deal ? scenario(ident) : "absent";
      const prix = deal ? Number(deal.prix_promo) * (sc === "prix_change" ? 1.1 : 1) : 0;
      if (woo) return json(200, sc === "absent" ? [] : [{ prices: { price: centimes(prix), regular_price: centimes(prix), currency_minor_unit: 2 }, is_in_stock: sc !== "epuise", on_sale: false }]);
      if (shopify) return sc === "absent" ? json(404, {}) : json(200, { price: Number(centimes(prix)), variants: [{ available: sc !== "epuise", price: Number(centimes(prix)), compare_at_price: null }] });
      if (carrefour) return sc === "absent" ? json(200, {}) : json(200, { slug: decodeURIComponent(carrefour), status: sc === "epuise" ? "out_of_stock" : "in_stock", isActive: true, price: prix, crossedPrice: null });
      return json(200, { item: sc === "absent" ? null : { isActiveItem: true, availableStock: sc === "epuise" ? 0 : 5, price: prix, isDiscount: false } });
    }

    // ----- pages produit : on retrouve le deal par son lien
    const deal = idx.parLien.get(lien) ?? idx.parLien.get(`https://${hote}${cheminSeul}`) ?? null;
    if (deal && /(^|\.)bringo\.ma$/.test(hote)) {
      const n = h32(lien) % 100;
      if (n < 15) return html(404, "disparu");
      if (n < 19) return html(410, "disparu");
      if (n < 31 && n >= 27) return html(302, "", { location: "https://www.bringo.ma/" });
      const details = n >= 24 && n < 27 ? "" : `<ul><li><a id="details-tab" class="nav-link" aria-controls="det-${n}">Détails</a></li></ul><div id="det-${n}"><p>Description du produit ${n}.</p><p>Composition ${n % 7}.</p><div class="product-details-disclaimer">Les informations affichées peuvent être incomplètes ou obsolètes.</div></div>`;
      const bloc = n >= 19 && n < 24 ? `<div><h1 id="sylius-product-name">${echapper(deal.titre)}</h1><div id="sylius-product-out-of-stock">Rupture</div></div>` : `<div><h1 id="sylius-product-name">${echapper(deal.titre)}</h1><span class="product-price">${mad(deal.prix_promo)}</span></div>`;
      return html(200, bloc + details);
    }
    if (deal && /universparadiscount\.ma$/.test(hote)) {
      const id = String(deal.titre).slice(0, 12);
      const sc = scenario(id);
      if (sc === "absent") return html(404, "disparu");
      const prix = Number(deal.prix_promo) * (sc === "prix_change" ? 1.1 : 1);
      const produit = { availability: sc === "epuise" ? "unavailable" : "available", available_for_order: sc === "epuise" ? 0 : 1, quantity: sc === "epuise" ? 0 : 3, price_amount: prix, has_discount: false, ean13: "", reference: "" };
      return html(200, `<div data-product="${echapper(JSON.stringify(produit))}"></div>`);
    }
    // autres pages : 12 % disparues, le reste répond sans contenu exploitable
    if (h32(lien) % 100 < 12) return html(404, "disparu");
    return html(200, "page");
  });
  await new Promise((ok) => serveur.listen(port, "127.0.0.1", ok));
  return { serveur, port: serveur.address().port };
}

/** Stockage simulé (Supabase Storage) : un objet = sa clé et l'empreinte de ses octets ; 2 % des contenus refusés (403, fonction des octets : les clés portent un public_id aléatoire). */
export async function demarrerStockage() {
  const objets = new Map();
  const serveur = createServer(async (req, res) => {
    const morceaux = [];
    for await (const c of req) morceaux.push(c);
    const corps = Buffer.concat(morceaux);
    const cle = decodeURIComponent(new URL(req.url ?? "/", "http://local").pathname);
    const reponse = (code, o) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(o));
    };
    if (req.method === "POST" || req.method === "PUT") {
      if (h32(createHash("sha256").update(corps).digest("hex")) % 50 === 0) return reponse(403, { error: "Forbidden", message: "refus simulé" });
      objets.set(cle, createHash("sha256").update(corps).digest("hex"));
      return reponse(200, { Key: cle });
    }
    if (req.method === "DELETE") {
      objets.delete(cle);
      return reponse(200, {});
    }
    return reponse(objets.has(cle) ? 200 : 404, {});
  });
  await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
  return { serveur, port: serveur.address().port, objets };
}

/** Webhook Discord simulé : garde chaque message (corps JSON) par chemin. */
export async function demarrerDiscord() {
  const messages = new Map();
  const serveur = createServer(async (req, res) => {
    const morceaux = [];
    for await (const c of req) morceaux.push(c);
    const corps = Buffer.concat(morceaux).toString("utf8");
    const cle = req.url ?? "/";
    messages.set(cle, [...(messages.get(cle) ?? []), corps]);
    res.writeHead(204);
    res.end();
  });
  await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
  return { serveur, port: serveur.address().port, messages };
}
