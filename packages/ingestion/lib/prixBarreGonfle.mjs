// ============================================================
// FIDWASTAFID — Prix barré gonflé (lot SRC-HT-1, CONTRAT-V1 §3,
// quarante-deuxième amendement)
//
// Avant insertion, le même produit est cherché chez les AUTRES enseignes, par
// EAN, sinon par référence fabricant normalisée, parmi les prix actuels
// (produits / releves_prix du lot SEO-5a). Prix barré > 2 × le prix actuel le
// plus bas relevé ailleurs : le deal est rejeté (motif prix_barre_gonfle).
//
// Aucune requête vers une enseigne : seulement ce que le pipeline a déjà lu.
// Prix « actuel » : dernier relevé non suspect, produit disponible, daté de
// moins de JOURS_PRIX_ACTUEL jours (jour marocain).
// ============================================================

import { eanValide } from "./produits.mjs";

export const FACTEUR_PRIX_BARRE_GONFLE = 2;
export const JOURS_PRIX_ACTUEL = 3;
/** Longueur minimale d'une référence fabricant (après normalisation). */
export const LONGUEUR_MIN_REF = 6;

/** « 4RY26A », « n4k-99c » → « N4K99C » : majuscules, lettres et chiffres seulement. */
export const normaliserRef = (s) =>
  String(s ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

/** Une référence fabricant mêle lettres et chiffres (« 4RY26A ») ; un mot ou un nombre seul n'en est pas une. */
const estRef = (r) => r.length >= LONGUEUR_MIN_REF && /\d/.test(r) && /[A-Z]/.test(r);

/**
 * Clés d'identité d'un produit, dans l'ordre de préférence :
 * - EAN (champ `ean`, ou SKU qui EST un EAN valide, cas d'UltraPC et de Duga) ;
 * - références fabricant : SKU de forme référence, et référence entre
 *   parenthèses dans le titre (« HP 26A (CF226A) »).
 * @returns {{ eans: string[], refs: string[] }}
 */
export function clesProduit({ ean = null, sku = null, titre = "" } = {}) {
  const eans = new Set();
  const refs = new Set();
  for (const e of [ean, sku]) {
    const v = eanValide(e);
    if (v) eans.add(v.padStart(13, "0"));
  }
  const s = normaliserRef(sku);
  if (estRef(s)) refs.add(s);
  for (const [, dedans] of String(titre ?? "").matchAll(/\(([^()]{4,40})\)/g)) {
    const e = eanValide(dedans.trim());
    if (e) eans.add(e.padStart(13, "0"));
    const r = normaliserRef(dedans);
    if (estRef(r) && r.length >= 7) refs.add(r);
  }
  return { eans: [...eans], refs: [...refs] };
}

/** Toutes les clés d'un produit, en une liste (EAN préfixés pour ne jamais croiser une référence). */
export const clesPlates = (c) => [...c.eans.map((e) => `ean:${e}`), ...c.refs.map((r) => `ref:${r}`)];

/**
 * Prix actuels des AUTRES enseignes pour un ensemble de clés : Map clé →
 * { prix, enseigneId, produitId } (le plus bas). Une requête par run et par source.
 * @param {import("pg").Client} client
 */
export async function chargerPrixAilleurs(client, { enseigneId, cles }) {
  const eans = [...new Set(cles.filter((k) => k.startsWith("ean:")).map((k) => k.slice(4)))];
  const refs = [...new Set(cles.filter((k) => k.startsWith("ref:")).map((k) => k.slice(4)))];
  if (eans.length === 0 && refs.length === 0) return new Map();
  const { rows } = await client.query(
    `select p.id, p.enseigne_id, p.ean, p.sku, p.titre, r.prix::float8 as prix
       from public.produits p
       join lateral (
         select prix from public.releves_prix r
          where r.produit_id = p.id and not r.suspect and r.disponible
            and r.jour >= public.jour_maroc() - $4::int
          order by r.jour desc limit 1
       ) r on true
      where p.enseigne_id <> $1
        and p.categorie is distinct from 'exclu'
        and (
          lpad(p.ean, 13, '0') = any($2::text[])
          or lpad(p.sku, 13, '0') = any($2::text[])
          or upper(regexp_replace(coalesce(p.sku, ''), '[^A-Za-z0-9]', '', 'g')) = any($3::text[])
          or exists (
            select 1 from regexp_matches(p.titre, '\\(([^()]{4,40})\\)', 'g') m
             where upper(regexp_replace(m[1], '[^A-Za-z0-9]', '', 'g')) = any($3::text[])
                or lpad(btrim(m[1]), 13, '0') = any($2::text[])
          )
        )`,
    [enseigneId, eans, refs, JOURS_PRIX_ACTUEL]
  );
  return indexerPrixAilleurs(rows, cles);
}

/**
 * Lignes produit (avec leur prix actuel) → Map clé → prix le plus bas. Pure.
 * Les clés sont recalculées ici : la requête SQL ne fait que présélectionner.
 */
export function indexerPrixAilleurs(rows, cles) {
  const parCle = new Map();
  const voulues = new Set(cles);
  for (const r of rows) {
    for (const k of clesPlates(clesProduit(r))) {
      if (!voulues.has(k)) continue;
      const avant = parCle.get(k);
      if (!avant || r.prix < avant.prix) parCle.set(k, { prix: r.prix, enseigneId: Number(r.enseigne_id), produitId: Number(r.id) });
    }
  }
  return parCle;
}

/**
 * Décision pour un deal. Pure.
 * @returns {null | { prixAilleurs: number, cle: string, enseigneId: number }} le prix de comparaison si le prix barré est gonflé.
 */
export function prixBarreGonfle({ prixNormal, cles }, prixAilleurs) {
  if (!(Number(prixNormal) > 0)) return null;
  let plusBas = null;
  for (const k of cles) {
    const p = prixAilleurs.get(k);
    if (p && (!plusBas || p.prix < plusBas.prix)) plusBas = { ...p, cle: k };
  }
  if (!plusBas || !(plusBas.prix > 0)) return null;
  return Number(prixNormal) > FACTEUR_PRIX_BARRE_GONFLE * plusBas.prix + 1e-9
    ? { prixAilleurs: plusBas.prix, cle: plusBas.cle, enseigneId: plusBas.enseigneId }
    : null;
}
