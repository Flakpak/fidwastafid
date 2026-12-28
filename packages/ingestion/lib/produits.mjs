// ============================================================
// FIDWASTAFID — Produits et relevés de prix (lot SEO-5a, 02/12/2026,
// CONTRAT-V1 §3, trente-septième amendement)
//
// SOURCE UNIQUE : `enregistrerReleves` est la seule écriture dans `produits`
// et `releves_prix` (scraping, vérification SEO-2f, reprise). Aucune requête
// vers une enseigne ici : on n'enregistre que ce qui a déjà été lu.
// Aucune donnée d'un site concurrent, jamais.
// ============================================================

import { jourMaroc, termeExclu } from "@fidwastafid/schemas";
import { lienCarrefour, slugCarrefour } from "./lienCarrefour.mjs";

/**
 * Lien canonique par source. Règle commune : https, domaine en minuscules sans
 * « www. », sans paramètres ni ancre (suivi, variante, tri), sans slash final ;
 * le chemin est gardé tel quel. Exception : carrefour.ma, dont le produit est
 * le paramètre `?produit=` (ancien format /produits/<slug> ramené au nouveau).
 */
export const LIENS_CANONIQUES = {
  carrefour: (u) => {
    const slug = slugCarrefour(u.href);
    return slug ? lienCarrefour(slug) : null;
  },
};

export function lienCanonique(source, lien) {
  if (!lien) return null;
  let u;
  try {
    u = new URL(lien);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const propre = LIENS_CANONIQUES[source];
  if (propre) return propre(u);
  const hote = u.hostname.toLowerCase().replace(/^www\./, "");
  const chemin = u.pathname.replace(/\/+$/, "");
  return `https://${hote}${chemin}`;
}

/**
 * Identifiants lus par source, dans la réponse déjà lue (aucune requête de plus) :
 * - universparadiscount : EAN (`ean13`) et référence (SKU) de la fiche lue par la
 *   vérification SEO-2f ; rien sur les cartes de l'accueil ;
 * - kiabi : EAN (`barcode` de la variante, si l'API le donne), SKU de la
 *   variante, marque (`vendor`) ;
 * - ab-maroc, aswakassalam : SKU et marque (`brands`) de l'API Store WooCommerce ;
 * - carrefour.ma : SKU, EAN et marque si l'API produit les donne ;
 * - biougnach : référence fabricant (productCode, en SKU) et marque ;
 * - bringo-casablanca, inwi, decathlon, bestmark : aucun.
 */
export const IDENTIFIANTS_PAR_SOURCE = {
  universparadiscount: ["ean", "sku"],
  kiabi: ["ean", "sku", "marque"],
  "ab-maroc": ["sku", "marque"],
  aswakassalam: ["sku", "marque"],
  carrefour: ["sku", "ean", "marque"],
  biougnach: ["sku", "marque"],
  // Lot SRC-5 : Shopify (EAN, SKU, marque), WooCommerce (SKU, marque), Yves Rocher (SKU) ; PrestaShop : aucun sur les cartes.
  guzelhome: ["ean", "sku", "marque"],
  monjouet: ["ean", "sku", "marque"],
  vincicosmetique: ["ean", "sku", "marque"],
  mobilia: ["ean", "sku", "marque"],
  "ambiance-design": ["sku", "marque"],
  lematelas: ["sku", "marque"],
  "yves-rocher": ["sku"],
  // Lot SRC-6 : Shopify (EAN, SKU, marque) ; Decathlon (marque de la carte) ; Playstore et Le Mobilier : aucun sur les cartes.
  istyle: ["ean", "sku", "marque"],
  mojaa: ["ean", "sku", "marque"],
  decathlon: ["marque"],
  // Lot SRC-8 : Shopify, Store API ; listes HTML : référence du bouton d'achat (Skechers, King Jouet), marque (Puma).
  delonghi: ["ean", "sku", "marque"],
  puma: ["marque"],
  dolidol: ["sku", "marque"],
  "king-jouet": ["sku"],
  gobebe: ["sku", "marque"],
  skechers: ["sku"],
};

/** EAN-8, UPC-A (12) ou EAN-13 à somme de contrôle juste, sinon null. */
export function eanValide(code) {
  if (code === null || code === undefined) return null;
  const c = String(code).trim();
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(c)) return null;
  const chiffres = [...c].map(Number);
  const controle = chiffres.pop();
  // Poids 3 puis 1 en partant de la droite (hors chiffre de contrôle).
  const somme = chiffres.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (somme % 10)) % 10 === controle ? c : null;
}

/** SKU propre à l'enseigne : texte non vide, espaces réduits, 64 caractères au plus. */
export function nettoyerSku(sku) {
  const s = String(sku ?? "").replace(/\s+/g, " ").trim();
  return s && s.length <= 64 ? s : null;
}

/** Marque : espaces réduits, casse normalisée (« LA ROCHE-POSAY » → « La Roche-Posay »). */
export function normaliserMarque(marque) {
  const m = String(marque ?? "")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (!m) return null;
  return m.toLowerCase().replace(/(^|[\s\-'’&.(])(\p{L})/gu, (_, sep, l) => sep + l.toUpperCase());
}

/** Catégorie du produit : celle des règles CLS-1 (calculée par le scraper), ou « exclu ». */
export function categorieProduit({ titre, origine, categorie }) {
  if (termeExclu(titre, origine, categorie)) return "exclu";
  return categorie ?? null;
}

export const FACTEUR_SUSPECT = 5;
export const VARIATION_MEDIANE_MAX = 0.5;

const nombre = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

/**
 * Qualité d'un relevé. `precedent` : dernier prix non suspect du produit, avant ce jour.
 * Prix barré inférieur au prix (ancien prix plus bas, hausse de l'enseigne) : le
 * relevé garde le prix, sans prix barré, et `barreIncoherent` le signale.
 * @returns {{ etat: "rejete", motif: string } | { etat: "suspect" | "ok", prix: number, prixBarre: number | null, barreIncoherent: boolean }}
 */
export function qualiteReleve({ prix, prixBarre }, precedent = null) {
  const p = nombre(prix);
  if (p === null || Number.isNaN(p) || p <= 0) return { etat: "rejete", motif: "prix" };
  let b = nombre(prixBarre);
  if (Number.isNaN(b)) return { etat: "rejete", motif: "prix_barre" };
  if (b !== null && b <= 0) b = null;
  const barreIncoherent = b !== null && b < p;
  if (barreIncoherent) b = null;
  const suspect = precedent > 0 && (p / precedent > FACTEUR_SUSPECT || precedent / p > FACTEUR_SUSPECT);
  return { etat: suspect ? "suspect" : "ok", prix: p, prixBarre: b, barreIncoherent };
}

export function mediane(valeurs) {
  if (valeurs.length === 0) return null;
  const v = [...valeurs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return Math.round((v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) * 100) / 100;
}

/** Message d'alerte si la médiane varie de plus de 50 % par rapport au run précédent, sinon null. */
export function alerteMediane(source, actuelle, precedente) {
  if (!(actuelle > 0) || !(precedente > 0)) return null;
  const variation = Math.abs(actuelle - precedente) / precedente;
  if (variation <= VARIATION_MEDIANE_MAX) return null;
  return `⚠️ Relevés de prix ${source} : médiane ${actuelle} MAD contre ${precedente} au run précédent (${Math.round(variation * 100)} %), scraper probablement cassé.`;
}

/**
 * Prépare un lot : identité, produit et relevé de chaque élément lu. Pure.
 * Un élément `principal: false` (variante secondaire) est ignoré. Le dernier
 * relevé d'un même produit et d'un même jour l'emporte.
 */
export function preparerLot(source, releves, { jour = jourMaroc(), maintenant = new Date() } = {}) {
  const produits = new Map();
  const lot = new Map();
  const liens = [];
  const bilan = { lus: 0, sansIdentite: 0 };
  for (const r of releves) {
    if (r?.principal === false) continue;
    bilan.lus++;
    const lien = lienCanonique(source, r.lien);
    const sku = nettoyerSku(r.sku);
    if (!lien && !sku) {
      bilan.sansIdentite++;
      continue;
    }
    const cle = lien ?? `sku:${sku}`;
    const vuLe = r.releveLe ? new Date(r.releveLe) : maintenant;
    const avant = produits.get(cle);
    const origine = r.origine ?? null;
    produits.set(cle, {
      cle,
      lien,
      sku: sku ?? avant?.sku ?? null,
      ean: eanValide(r.ean) ?? avant?.ean ?? null,
      marque: normaliserMarque(r.marque) ?? avant?.marque ?? null,
      titre: String(r.titre ?? "").trim().slice(0, 300) || avant?.titre || "(sans titre)",
      origine: origine ?? avant?.origine ?? null,
      categorie: r.categorie !== undefined ? categorieProduit({ titre: r.titre, origine, categorie: r.categorie }) : (avant?.categorie ?? null),
      premierVu: avant && avant.premierVu < vuLe ? avant.premierVu : vuLe,
      dernierVu: avant && avant.dernierVu > vuLe ? avant.dernierVu : vuLe,
    });
    if (r.lien) liens.push([r.lien, cle]);
    // Produit seul (reprise d'un deal jamais revu) : aucun relevé.
    if (r.sansReleve) continue;
    const j = r.jour ?? jour;
    const k = `${cle}\u0000${j}`;
    const precedent = lot.get(k);
    if (!precedent || precedent.releveLe <= vuLe) {
      lot.set(k, { cle, jour: j, prix: r.prix, prixBarre: r.prixNormal ?? null, disponible: r.disponible !== false, releveLe: vuLe });
    }
  }
  return { produits: [...produits.values()], releves: [...lot.values()].sort((a, b) => (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0)), liens, bilan };
}

async function upsertProduits(client, enseigneId, produits) {
  const ids = new Map();
  const avecLien = produits.filter((p) => p.lien);
  const sansLien = produits.filter((p) => !p.lien);
  const colonnes = (liste) => [
    liste.map((p) => p.lien),
    liste.map((p) => p.sku),
    liste.map((p) => p.ean),
    liste.map((p) => p.marque),
    liste.map((p) => p.titre),
    liste.map((p) => p.origine),
    liste.map((p) => p.categorie),
    liste.map((p) => p.premierVu.toISOString()),
    liste.map((p) => p.dernierVu.toISOString()),
  ];
  const valeurs = `select $1::bigint, l, s, e, m, t, o, c, pv, dv
      from unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::timestamptz[], $10::timestamptz[])
        as x(l, s, e, m, t, o, c, pv, dv)`;
  const miseAJour = `set sku = coalesce(excluded.sku, p.sku),
        ean = coalesce(excluded.ean, p.ean),
        marque = coalesce(excluded.marque, p.marque),
        titre = excluded.titre,
        categorie_origine = coalesce(excluded.categorie_origine, p.categorie_origine),
        categorie = coalesce(excluded.categorie, p.categorie),
        premier_vu = least(p.premier_vu, excluded.premier_vu),
        dernier_vu = greatest(p.dernier_vu, excluded.dernier_vu)`;
  const colonnesInsert = "(enseigne_id, lien_canonique, sku, ean, marque, titre, categorie_origine, categorie, premier_vu, dernier_vu)";
  if (avecLien.length) {
    const { rows } = await client.query(
      `insert into public.produits as p ${colonnesInsert} ${valeurs}
       on conflict (enseigne_id, lien_canonique) do update ${miseAJour}
       returning id, lien_canonique`,
      [enseigneId, ...colonnes(avecLien)]
    );
    for (const r of rows) ids.set(r.lien_canonique, Number(r.id));
  }
  if (sansLien.length) {
    const { rows } = await client.query(
      `insert into public.produits as p ${colonnesInsert} ${valeurs}
       on conflict (enseigne_id, sku) where lien_canonique is null do update ${miseAJour}
       returning id, sku`,
      [enseigneId, ...colonnes(sansLien)]
    );
    for (const r of rows) ids.set(`sku:${r.sku}`, Number(r.id));
  }
  return ids;
}

/**
 * Enregistre ce qui a été lu : produits (upsert), puis relevés du jour (upsert,
 * dernier relevé du jour retenu), avec les règles de qualité. Ne lit aucun site.
 * @param {{ source: string, enseigneId: number, releves: object[], sourceReleve?: "scraping" | "verification" | "reprise" }} p
 */
export async function enregistrerReleves(client, { source, enseigneId, releves, sourceReleve = "scraping", jour, maintenant }) {
  const lot = preparerLot(source, releves, { jour, maintenant });
  const ids = await upsertProduits(client, enseigneId, lot.produits);
  const bilan = { ...lot.bilan, produits: ids.size, ecrits: 0, rejetes: 0, suspects: 0, prixBarreIncoherent: 0, motifs: {}, prixEcrits: [] };
  if (lot.releves.length) {
    const premierJour = lot.releves[0].jour;
    const { rows } = await client.query(
      `select distinct on (produit_id) produit_id, prix::float8 as prix
         from public.releves_prix
        where produit_id = any($1::bigint[]) and jour < $2::date and not suspect
        order by produit_id, jour desc`,
      [[...new Set(lot.releves.map((r) => ids.get(r.cle)))], premierJour]
    );
    const dernier = new Map(rows.map((r) => [Number(r.produit_id), r.prix]));
    const lignes = [];
    for (const r of lot.releves) {
      const id = ids.get(r.cle);
      const q = qualiteReleve(r, dernier.get(id) ?? null);
      if (q.etat === "rejete") {
        bilan.rejetes++;
        bilan.motifs[q.motif] = (bilan.motifs[q.motif] ?? 0) + 1;
        continue;
      }
      if (q.barreIncoherent) bilan.prixBarreIncoherent++;
      const suspect = q.etat === "suspect";
      if (suspect) bilan.suspects++;
      else {
        dernier.set(id, q.prix);
        bilan.prixEcrits.push(q.prix);
      }
      lignes.push([id, r.jour, q.prix, q.prixBarre, r.disponible, sourceReleve, suspect, r.releveLe.toISOString()]);
    }
    // Un seul passage par ligne : le dernier de chaque (produit, jour) l'emporte.
    const uniques = [...new Map(lignes.map((l) => [`${l[0]}|${l[1]}`, l])).values()];
    if (uniques.length) {
      const col = (i) => uniques.map((l) => l[i]);
      const res = await client.query(
        `insert into public.releves_prix as r (produit_id, jour, prix, prix_barre, disponible, source_releve, suspect, releve_le)
         select * from unnest($1::bigint[], $2::date[], $3::numeric[], $4::numeric[], $5::boolean[], $6::text[], $7::boolean[], $8::timestamptz[])
         on conflict (produit_id, jour) do update
           set prix = excluded.prix, prix_barre = excluded.prix_barre, disponible = excluded.disponible,
               source_releve = excluded.source_releve, suspect = excluded.suspect, releve_le = excluded.releve_le
         where excluded.releve_le >= r.releve_le`,
        [col(0), col(1), col(2), col(3), col(4), col(5), col(6), col(7)]
      );
      bilan.ecrits = res.rowCount;
    }
  }
  bilan.mediane = mediane(bilan.prixEcrits);
  const liens = lot.liens.filter(([, cle]) => ids.has(cle)).map(([lien, cle]) => [lien, ids.get(cle)]);
  /** Produit d'un lien quelconque de la source (deal inséré, variante), par son lien canonique. */
  const produitDe = (lien) => ids.get(lienCanonique(source, lien)) ?? null;
  return { bilan, liens, produitDe };
}

/**
 * Rattache les deals de l'enseigne à leur produit, par lien lu. Un produit
 * « exclu » n'est jamais lié à un deal (et perd ses liens s'il le devient).
 */
export async function lierDeals(client, enseigneId, liens) {
  let lies = 0;
  if (liens.length) {
    const uniques = [...new Map(liens).entries()];
    const res = await client.query(
      `update public.deals d set produit_id = m.pid
         from unnest($2::text[], $3::bigint[]) as m(lien, pid)
         join public.produits p on p.id = m.pid
        where d.enseigne_id = $1 and d.lien = m.lien
          and p.categorie is distinct from 'exclu' and d.produit_id is distinct from m.pid`,
      [enseigneId, uniques.map((u) => u[0]), uniques.map((u) => u[1])]
    );
    lies = res.rowCount;
  }
  const res = await client.query(
    `update public.deals d set produit_id = null
       from public.produits p
      where p.id = d.produit_id and p.categorie = 'exclu'`
  );
  return { lies, delies: res.rowCount };
}

/** Ligne du log de qualité d'un run. */
export function ligneQualite(source, b) {
  const motifs = Object.entries(b.motifs ?? {}).map(([m, n]) => `${m} ${n}`);
  return (
    `📈 Relevés de prix (${source}) : ${b.lus} produit(s) lu(s), ${b.ecrits} relevé(s) écrit(s), ` +
    `${b.rejetes} rejeté(s)${motifs.length ? ` (${motifs.join(", ")})` : ""}, ${b.suspects} suspect(s), ` +
    `${b.prixBarreIncoherent ?? 0} prix barré(s) incohérent(s), ${b.sansIdentite ?? 0} sans identité, ` +
    `médiane ${b.mediane ?? "—"} MAD.`
  );
}

/** Écrit la qualité du run pour la source ; rend l'alerte de médiane, ou null. */
export async function ecrireQualite(client, { runId, source, bilan }) {
  const { rows } = await client.query(
    `select mediane_prix::float8 as m from public.runs_qualite
      where source = $1 and mediane_prix is not null order by cree_le desc, id desc limit 1`,
    [source]
  );
  await client.query(
    `insert into public.runs_qualite (run_id, source, produits_lus, releves_ecrits, rejetes, suspects, prix_barre_incoherent, sans_identite, mediane_prix)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [runId, source, bilan.lus, bilan.ecrits, bilan.rejetes, bilan.suspects, bilan.prixBarreIncoherent ?? 0, bilan.sansIdentite ?? 0, bilan.mediane]
  );
  return alerteMediane(source, bilan.mediane, rows[0]?.m ?? null);
}
