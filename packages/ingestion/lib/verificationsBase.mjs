// ============================================================
// FIDWASTAFID — Vérification des disparus : partie base (lot DATA-3a)
//
// Candidats (lecture) et application des décisions (écriture) de verifier-disparus. Les visites
// des fiches (réseau, robot, lecteurs par enseigne) restent dans apps/pipeline/_lib/verifierDisparus.mjs.
// Le pipeline et l'API (GET/POST /verifications) partagent ces fonctions.
// ============================================================

import { ACTEUR_FICHE, ecrireAvecTrace, VERSION_REGLES_FICHE } from "./ficheProduit.mjs";
import { offreHorsTaxe } from "./prixTtc.mjs";
import { SOURCES_CRON, SOURCE_SQL } from "./publicationAuto.mjs";
import { SOURCES_SRC5 } from "./sourcesSrc5.mjs";
import { SOURCES_SRC6 } from "./sourcesSrc6.mjs";
import { SOURCES_SRC8 } from "./sourcesSrc8.mjs";
import { UTILISATEUR_SYSTEME_ID } from "./utilisateurSysteme.mjs";

export const JOURS_CANDIDAT = 3;
/** Par SOURCE (SRC-6) : aucune n'épuise les places des autres, leurs sites sont lus en parallèle. */
export const PLAFOND_VERIFICATIONS = 600;
/**
 * La fiche est LUE dès 2 jours et demi : lue à 05:35, une offre n'a pas tout à fait 3 jours au troisième passage si la
 * collecte a été plus rapide, et attendrait le quatrième, donc plus de 4 jours. Avant 3 jours, elle n'est pas candidate
 * (31ᵉ amendement) : la lecture ne peut que confirmer sa présence, jamais l'expirer ni changer son prix (evaluer, appliquer).
 */
export const JOURS_LECTURE = 2.5;
/**
 * Offre lue le jour même quel que soit son âge, et tranchée sur sa fiche sans attendre 3 jours (81ᵉ amendement) : expiration
 * bloquée par le garde-fou de 25 % à la collecte du jour, ou prix en ligne enregistré hors taxe.
 */
export const BLOQUEE = "expiration_bloquee";
export const HORS_TAXE = "prix_hors_taxe";
/** Un dépôt plus ancien appartient à la collecte de la veille, qui a déjà eu sa vérification. */
const HEURES_DEPOT_DU_JOUR = 20;
/** Temps de lecture par site et par run : chaque source garde sa part. */
export const BUDGET_SITE_MS = 12 * 60_000;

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
  ...Object.fromEntries(Object.entries(SOURCES_SRC8).map(([source, cfg]) => [source, cfg.domaine.replace(/^www\./, "")])),
};

const hote = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");

/**
 * Publiés actifs scrapés, avec lien : les candidats (plus anciens d'abord,
 * plafonnés par source), ceux au-delà du plafond, le nombre d'actifs par source et les témoins possibles.
 */
export async function chargerCandidats(client) {
  const bloquees = await chargerBloquees(client);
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
  return selectionner(rows.map((r) => ({ ...r, id: String(r.id), prix: Number(r.prix_promo) })), { bloquees });
}

/**
 * Offres dont l'expiration a été bloquée à la collecte du jour : le dernier dépôt terminé de chaque source fait foi. Une
 * offre que le dépôt suivant ne bloque plus sort donc d'elle-même. Mode API seulement : le mode direct n'écrit aucun dépôt.
 */
export async function chargerBloquees(client) {
  const { rows } = await client.query(
    `select bilan -> 'offres_bloquees' as ids
       from (select distinct on (source) source, bilan
               from ingestion_depots
              where etat = 'termine' and fin > now() - make_interval(hours => $1)
              order by source, fin desc, id desc) d
      where jsonb_typeof(bilan -> 'offres_bloquees') = 'array'`,
    [HEURES_DEPOT_DU_JOUR]
  );
  return new Set(rows.flatMap((r) => r.ids));
}

/**
 * Partie pure de la sélection : communauté, sans lien et domaine inattendu exclus. Les offres du jour (`motif_jour`) passent
 * en premier, puis les plus anciennes.
 */
export function selectionner(lus, { bloquees = new Set() } = {}) {
  const deals = lus.map((d) => {
    const motif = d.soumis ? null : bloquees.has(d.public_id) ? BLOQUEE : offreHorsTaxe(d) ? HORS_TAXE : null;
    return motif ? { ...d, motif_jour: motif } : d;
  });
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
  const nonVerifiables = {};
  const ouvrables = new Set(verifiables);
  for (const d of deals) if (d.motif_jour === BLOQUEE && !ouvrables.has(d)) nonVerifiables[d.source] = (nonVerifiables[d.source] ?? 0) + 1;
  const duJour = (d) => (d.motif_jour ? 1 : 0);
  const mures = verifiables.filter((d) => d.motif_jour || d.age > JOURS_LECTURE).sort((a, b) => duJour(b) - duJour(a) || b.age - a.age);
  const parSource = new Map();
  const candidats = mures.filter((d) => {
    const n = (parSource.get(d.source) ?? 0) + 1;
    parSource.set(d.source, n);
    return n <= PLAFOND_VERIFICATIONS;
  });
  const auDela = Object.fromEntries([...parSource].filter(([, n]) => n > PLAFOND_VERIFICATIONS).map(([s, n]) => [s, n - PLAFOND_VERIFICATIONS]));
  const temoins = new Map();
  for (const d of verifiables) {
    if (d.age < 2) temoins.set(d.source, [...(temoins.get(d.source) ?? []), d]);
  }
  return { candidats, totalCandidats: mures.length, auDela, nonVerifiables, actifs, temoins };
}

/**
 * Offres d'une source déjà en base et encore valables : [lien, prix]. Le collecteur d'une source à stock sur fiche ne les
 * relit pas (la vérification s'en charge, plus anciennes d'abord) et garde son temps pour les nouvelles (SRC-6).
 */
export async function chargerEnLigne(client, source) {
  const { rows } = await client.query(
    `select d.lien, d.prix_promo::float8 as prix
       from deals d
       left join enseignes e on e.id = d.enseigne_id
      where d.statut in ('publie', 'auto_draft') and d.supprime_le is null and d.submitter_id is null and d.lien is not null
        and (d.date_fin is null or d.date_fin >= public.jour_maroc())
        and (${SOURCE_SQL}) = $1
      order by d.id`,
    [source]
  );
  return rows.map((r) => [r.lien, r.prix]);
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

/**
 * Date de fin lue sur la fiche d'une offre conservée. La collecte ne relit pas une offre en ligne au même prix : sans cette
 * écriture, une promotion prolongée garderait son ancienne date et expirerait à tort. Seules les sources dont la fiche porte
 * une date rendent `dateFin` ; `undefined` ne change rien.
 */
async function actualiserDateFin(client, deal, dateFin) {
  if (dateFin === undefined || dateFin === (deal.date_fin ?? null)) return;
  await client.query(
    `with maj as (
       update deals set date_fin = $2::date, updated_at = now()
        where id = $1 and statut = 'publie' and supprime_le is null and submitter_id is null and date_fin is distinct from $2::date
        returning public_id
     )
     insert into journal_audit (admin_id, action, cible_type, cible_id, details)
     select $3::uuid, 'update_deal', 'deal', maj.public_id, $4::jsonb from maj`,
    [
      deal.id,
      dateFin,
      UTILISATEUR_SYSTEME_ID,
      JSON.stringify({
        statut: { avant: deal.statut, apres: deal.statut },
        champs: { dateFin: { avant: deal.date_fin ?? null, apres: dateFin } },
        acteur: ACTEUR_FICHE,
        operation: "maj_date_fin",
        versionRegles: VERSION_REGLES_FICHE,
      }),
    ]
  );
}

/** Parmi les offres lues pour un prix hors taxe, celles dont le prix en base l'est toujours. */
async function relireHorsTaxe(client, verifications) {
  const sources = new Map(verifications.filter((v) => v.deal.motif_jour === HORS_TAXE).map((v) => [String(v.deal.id), v.deal.source]));
  if (sources.size === 0) return new Set();
  const { rows } = await client.query("select id::text, prix_promo, prix_normal from deals where id = any($1::bigint[])", [[...sources.keys()]]);
  return new Set(rows.filter((r) => offreHorsTaxe({ ...r, source: sources.get(r.id) })).map((r) => r.id));
}

/** Applique les décisions et trace chaque vérification. Dans la transaction de l'appelant. */
export async function appliquer(client, verifications) {
  const bilan = { expirations: 0, misesAJour: 0, revus: 0 };
  // Le délai de 3 jours n'est levé que pour les offres que la BASE dit concernées, jamais sur la seule parole de l'appelant.
  const bloquees = verifications.some((v) => v.deal.motif_jour === BLOQUEE) ? await chargerBloquees(client) : new Set();
  const horsTaxe = await relireHorsTaxe(client, verifications);
  for (const { deal, reponse, offre, decision, verifieLe } of verifications) {
    let prix = [null, null, null, null];
    if (expire(decision)) {
      // `vu_le` relu : un deal revu pendant le run n'expire pas. Offre du jour : `vu_le` inchangé depuis la sélection
      // (à la milliseconde, précision de la réponse JSON).
      const sansDelai = (deal.motif_jour === BLOQUEE && bloquees.has(deal.public_id)) || (deal.motif_jour === HORS_TAXE && horsTaxe.has(String(deal.id)));
      const { rowCount } = await client.query(
        `update deals
            set statut = 'expire', motif_expiration = $2, updated_at = now()
          where id = $1 and statut = 'publie' and supprime_le is null and submitter_id is null
            and (vu_le < now() - make_interval(days => $3)
                 or ($4::boolean and date_trunc('milliseconds', vu_le) <= $5::timestamptz))`,
        [deal.id, decision, JOURS_CANDIDAT, sansDelai, deal.vu_le ?? null]
      );
      bilan.expirations += rowCount;
    } else if (decision === "prix_mis_a_jour") {
      prix = [deal.prix_promo, offre.prix, deal.prix_normal, offre.barre];
      // Même écriture que le scraper : prix, vu_le et trace dans journal_audit.
      await ecrireAvecTrace(client, { ...deal }, { prix: offre.prix, prixNormal: offre.barre, dateFin: offre.dateFin === undefined ? deal.date_fin : offre.dateFin }, deal.statut, "maj_prix");
      bilan.misesAJour++;
    }
    // Conservé SUR PREUVE (offre lue) : présent à la source, donc revu. Seuls vu_le et, si la fiche la donne, la date de fin changent.
    else if (decision === "conserve" && offre) {
      const { rowCount } = await client.query(
        `update deals set vu_le = greatest(vu_le, $2::timestamptz)
          where id = $1 and statut = 'publie' and supprime_le is null and submitter_id is null`,
        [deal.id, verifieLe]
      );
      bilan.revus += rowCount;
      await actualiserDateFin(client, deal, offre.dateFin);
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
