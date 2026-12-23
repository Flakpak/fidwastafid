// ============================================================
// FIDWASTAFID — Vérification des disparus : partie base (lot DATA-3a)
//
// Candidats (lecture) et application des décisions (écriture) de verifier-disparus. Les visites
// des fiches (réseau, robot, lecteurs par enseigne) restent dans apps/pipeline/_lib/verifierDisparus.mjs.
// Le pipeline et l'API (GET/POST /verifications) partagent ces fonctions.
// ============================================================

import { ecrireAvecTrace } from "./ficheProduit.mjs";
import { SOURCES_CRON, SOURCE_SQL } from "./publicationAuto.mjs";
import { SOURCES_SRC5 } from "./sourcesSrc5.mjs";
import { SOURCES_SRC6 } from "./sourcesSrc6.mjs";

export const JOURS_CANDIDAT = 3;
export const PLAFOND_VERIFICATIONS = 300;

export const MOTIFS = ["disparu_enseigne", "rupture", "promo_terminee", "non_revu_7j", "non_revu_21j"];
export const expire = (decision) => MOTIFS.includes(decision);

/**
 * Domaine par source vérifiable (même liste que REGLES dans apps/pipeline/_lib/verifierDisparus.mjs,
 * qui la confronte à la sienne au chargement : aucune dérive possible). Source absente : jamais candidate.
 */
export const HOTES_VERIFIABLES = {
  "bringo-casablanca": "bringo.ma",
  kiabi: "kiabi.ma",
  carrefour: "carrefour.ma",
  "ab-maroc": "ab-maroc.com",
  aswakassalam: "aswakassalam.com",
  biougnach: "biougnach.ma",
  universparadiscount: "universparadiscount.ma",
  ...Object.fromEntries(
    Object.entries(SOURCES_SRC5).map(([source, cfg]) => [source, cfg.methode === "prestashop" || cfg.methode === "shopify" || cfg.methode === "woo" ? cfg.domaine : cfg.domaine.replace(/^www\./, "")])
  ),
  ...Object.fromEntries(Object.entries(SOURCES_SRC6).map(([source, cfg]) => [source, cfg.domaine])),
};

const hote = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");

/**
 * Publiés actifs scrapés, avec lien : les candidats (plus anciens d'abord,
 * plafonnés), le nombre d'actifs par source et les témoins possibles.
 */
export async function chargerCandidats(client) {
  const { rows } = await client.query(
    `with base as (
       select d.id, d.public_id, d.enseigne_id, d.titre, d.lien, d.vu_le, d.statut, (${SOURCE_SQL}) as source,
              d.prix_promo, d.prix_normal, d.categorie, d.date_fin::text as date_fin,
              d.submitter_id is not null as soumis,
              extract(epoch from now() - d.vu_le)::float8 / 86400 as age
         from deals d
         left join enseignes e on e.id = d.enseigne_id
        where d.statut = 'publie' and d.supprime_le is null
          and (d.date_fin is null or d.date_fin >= public.jour_maroc())
     )
     select * from base where source = any($1::text[]) order by vu_le, id`,
    [SOURCES_CRON]
  );
  return selectionner(rows.map((r) => ({ ...r, id: String(r.id), prix: Number(r.prix_promo) })));
}

/** Partie pure de la sélection : communauté, sans lien et domaine inattendu exclus. */
export function selectionner(deals) {
  const verifiables = deals.filter((d) => {
    const attendu = HOTES_VERIFIABLES[d.source];
    if (d.soumis || !d.lien || !attendu) return false;
    try {
      return /^https?:$/.test(new URL(d.lien).protocol) && hote(d.lien) === attendu;
    } catch {
      return false;
    }
  });
  const actifs = new Map();
  for (const d of deals) if (!d.soumis) actifs.set(d.source, (actifs.get(d.source) ?? 0) + 1);
  const candidats = verifiables.filter((d) => d.age > JOURS_CANDIDAT).sort((a, b) => b.age - a.age);
  const temoins = new Map();
  for (const d of verifiables) {
    if (d.age < 2) temoins.set(d.source, [...(temoins.get(d.source) ?? []), d]);
  }
  return { candidats: candidats.slice(0, PLAFOND_VERIFICATIONS), totalCandidats: candidats.length, actifs, temoins };
}

/**
 * Relevés de prix tirés des offres lues (lot SEO-5a), par source : rien de plus
 * que ce que la vérification a lu. Une offre sans prix n'est pas un relevé.
 */
export function relevesVerification(verifications) {
  const parSource = new Map();
  for (const { deal, offre } of verifications) {
    if (!(offre?.prix > 0) || !deal.lien || !deal.enseigne_id) continue;
    const lot = parSource.get(deal.source) ?? { enseigneId: Number(deal.enseigne_id), releves: [] };
    lot.releves.push({
      titre: deal.titre,
      prix: offre.prix,
      prixNormal: offre.barre ?? null,
      disponible: offre.disponible !== false,
      lien: deal.lien,
      ean: offre.ean ?? null,
      sku: offre.sku ?? null,
      marque: offre.marque ?? null,
    });
    parSource.set(deal.source, lot);
  }
  return parSource;
}

/** Applique les décisions et trace chaque vérification. Dans la transaction de l'appelant. */
export async function appliquer(client, verifications) {
  const bilan = { expirations: 0, misesAJour: 0, revus: 0 };
  for (const { deal, reponse, offre, decision, verifieLe } of verifications) {
    let prix = [null, null, null, null];
    if (expire(decision)) {
      // `vu_le` relu : un deal revu pendant le run n'expire pas.
      const { rowCount } = await client.query(
        `update deals
            set statut = 'expire', motif_expiration = $2, updated_at = now()
          where id = $1 and statut = 'publie' and supprime_le is null and submitter_id is null
            and vu_le < now() - make_interval(days => $3)`,
        [deal.id, decision, JOURS_CANDIDAT]
      );
      bilan.expirations += rowCount;
    } else if (decision === "prix_mis_a_jour") {
      prix = [deal.prix_promo, offre.prix, deal.prix_normal, offre.barre];
      // Même écriture que le scraper : prix, vu_le et trace dans journal_audit.
      await ecrireAvecTrace(client, { ...deal }, { prix: offre.prix, prixNormal: offre.barre, dateFin: deal.date_fin }, deal.statut, "maj_prix");
      bilan.misesAJour++;
    }
    // Conservé SUR PREUVE (offre lue) : présent à la source, donc revu. Seule vu_le change.
    else if (decision === "conserve" && offre) {
      const { rowCount } = await client.query(
        `update deals set vu_le = greatest(vu_le, $2::timestamptz)
          where id = $1 and statut = 'publie' and supprime_le is null and submitter_id is null`,
        [deal.id, verifieLe]
      );
      bilan.revus += rowCount;
    }
    await client.query(
      `insert into verifications_liens
         (deal_id, url, code_http, url_finale, decision, erreur, ancien_prix, nouveau_prix, ancien_prix_normal, nouveau_prix_normal,
          ancien_vu_le)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [deal.id, deal.lien, reponse.code ?? null, reponse.urlFinale ?? null, decision, reponse.erreur ?? null, ...prix, deal.vu_le ?? null]
    );
  }
  return bilan;
}
