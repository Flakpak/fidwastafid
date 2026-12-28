// ============================================================
// FIDWASTAFID — Publication automatique des deals scrapés (lot SEO-2g,
// CONTRAT-V1 §3, vingt-quatrième et trente-troisième amendements)
//
// SOURCE UNIQUE des règles, appelée par publier-auto.mjs (prod) et par la
// suite d'intégration (Postgres réel). Tous les critères sont évalués en SQL,
// dans UNE requête : décision, passage en `programme`, motifs des écartés et
// journal_audit réussissent ou échouent ensemble.
//
// Ne touche que les `auto_draft` non supprimés SANS `submitter_id` : une
// soumission communautaire reste soumise à la modération manuelle.
// ============================================================

import { evaluerRemise, MOTIFS_REMISE } from "./remise.mjs";
import { estPurgeSql } from "./rejetPurge.mjs";
import { UTILISATEUR_SYSTEME_ID } from "./utilisateurSysteme.mjs";
import { vaguesAVenir } from "./vagues.mjs";

/** Consignée dans chaque ligne de journal_audit : à changer avec les règles. */
export const VERSION_REGLES = "2026-12-06.1";
export const ACTEUR = "publication-auto";

/**
 * Liste FERMÉE : les sources de pipeline-quotidien.yml, hors bestmark, avec
 * les noms de pipeline_runs. Carrefour porte deux sources sur une même
 * enseigne (bringo.ma et carrefour.ma), séparées par le domaine du lien.
 */
export const SOURCES_CRON = [
  "bringo-casablanca",
  "inwi",
  "universparadiscount",
  "kiabi",
  "carrefour",
  "ab-maroc",
  "aswakassalam",
  "biougnach",
  // Lot SRC-5 (52ᵉ amendement)
  "guzelhome",
  "monjouet",
  "vincicosmetique",
  "mobilia",
  "ambiance-design",
  "lematelas",
  "diamantine",
  "yves-rocher",
  "excellence",
  "electrobousfiha",
  // Lot SRC-6 (65ᵉ amendement)
  "decathlon",
  "istyle",
  "playstore",
  "lemobilier",
  "mojaa",
  // Lot SRC-8 (69ᵉ amendement)
  "delonghi",
  "puma",
  "dolidol",
  "king-jouet",
  "gobebe",
  "skechers",
];

const HOTE = `lower(substring(d.lien from '^https?://([^/]+)'))`;
/** Source d'une ligne `d` (alias `e` = enseignes), noms de pipeline_runs. */
export const SOURCE_SQL = `case
  when e.slug = 'carrefour' and ${HOTE} in ('bringo.ma', 'www.bringo.ma') then 'bringo-casablanca'
  when e.slug = 'carrefour' and ${HOTE} in ('carrefour.ma', 'www.carrefour.ma') then 'carrefour'
  when e.slug = 'carrefour' then 'carrefour-lien-inconnu'
  else coalesce(e.slug, '(sans enseigne)')
end`;

/**
 * Évalue et applique les règles. À appeler dans une transaction : l'appelant
 * valide ou annule.
 *
 * Remise : la règle UNIQUE du quarante-quatrième amendement (remise.mjs,
 * evaluerRemise, avec la catégorie du brouillon), évaluée en JavaScript sur
 * les brouillons verrouillés (`for update`) dans la transaction de l'appelant,
 * puis passée à la requête : aucune copie des seuils en SQL. Seuls les
 * brouillons ainsi évalués sont décidés ; un brouillon arrivé entre-temps
 * l'est à l'appel suivant. Motif `remise_hors_bornes` (nom inchangé).
 *
 * Ne publie pas : passe en `programme`, la vague publie (public.publier_vague,
 * migration 0039). Répartition : les éligibles, rangés par enseigne puis par
 * remise décroissante, sont distribués à tour de rôle sur les vagues. Vagues de
 * taille équivalente, chacune avec sa part de chaque enseigne et de ses
 * meilleures remises ; l'ordre dans la vague est fixé par publier_vague.
 *
 * Critère ajouté aux règles du lot : un brouillon dont l'empreinte a été
 * rejetée par l'admin (`memoire_curation`) n'est publié que si le produit a
 * déjà une fiche publiée non rejetée (rejet d'un doublon, lot SEO-2k) et
 * qu'aucune autre fiche de ce produit n'est publiée en ce moment. Une Purge
 * ne bloque jamais (lot SEO-2m), mais ne permet pas non plus une seconde fiche
 * publiée du même produit.
 *
 * @param {import("pg").Client | import("pg").PoolClient} client
 * @param {string[]} vagues instants ISO, par défaut les vagues à venir
 * @returns {Promise<{ source: string, publicId: string, programme: boolean, vague: string | null, motifs: string[] }[]>}
 */
export async function appliquerPublicationAuto(client, vagues = vaguesAVenir()) {
  const { rows: brouillons } = await client.query(
    `select d.id, d.prix_promo, d.prix_normal, d.categorie
       from deals d
      where d.statut = 'auto_draft' and d.supprime_le is null and d.submitter_id is null
      order by d.id
        for update`
  );
  const evalues = brouillons.map((b) => b.id);
  // Prix barré absent ou pas au-dessus du prix : motif prix_origine_invalide, déjà en SQL.
  const horsRegle = brouillons
    .filter((b) => {
      const r = evaluerRemise(b.prix_promo, b.prix_normal, b.categorie);
      return !r.retenu && r.motif !== MOTIFS_REMISE.barreAbsent && r.economie > 0;
    })
    .map((b) => b.id);

  const { rows } = await client.query(
    `with base as (
       select d.id, d.public_id, d.enseigne_id, src.source,
              1 - d.prix_promo / nullif(d.prix_normal, 0) as remise,
              array_remove(array[
                case when not (src.source = any($1::text[])) then 'source_hors_cron' end,
                case when d.vu_le < now() - interval '48 hours' then 'non_revu_48h' end,
                case when d.prix_normal is null or d.prix_normal <= d.prix_promo then 'prix_origine_invalide' end,
                case when d.id = any($6::bigint[]) then 'remise_hors_bornes' end,
                case when d.categorie = 'Autre' then 'categorie_autre' end,
                case when d.image_key is null or d.image_purgee_le is not null then 'image_absente' end,
                case when char_length(trim(d.titre)) < 10 then 'titre_trop_court' end,
                case when d.date_fin < public.jour_maroc() then 'date_fin_passee' end,
                case when (
                  exists (
                    select 1 from memoire_curation m
                     where m.empreinte = empreinte_curation(d.lien, d.titre, d.enseigne_id)
                       and m.decision = 'rejete' and m.levee_le is null
                       and not ${estPurgeSql("m.motif")}
                  ) and not exists (
                    select 1 from deals c
                      join journal_audit ja on ja.cible_type = 'deal' and ja.cible_id = c.public_id
                     where c.enseigne_id is not distinct from d.enseigne_id
                       and c.supprime_le is null and c.fusionne_dans is null and c.statut <> 'rejete'
                       and empreinte_curation(c.lien, c.titre, c.enseigne_id) = empreinte_curation(d.lien, d.titre, d.enseigne_id)
                       and coalesce((ja.details -> 'statut') ->> 'apres', ja.details ->> 'apres') = 'publie'
                  )
                ) or (
                  exists (
                    select 1 from memoire_curation m
                     where m.empreinte = empreinte_curation(d.lien, d.titre, d.enseigne_id)
                       and m.decision = 'rejete' and m.levee_le is null
                  ) and exists (
                    select 1 from deals c
                     where c.id <> d.id and c.enseigne_id is not distinct from d.enseigne_id
                       and c.supprime_le is null and c.statut in ('publie', 'programme')
                       and empreinte_curation(c.lien, c.titre, c.enseigne_id) = empreinte_curation(d.lien, d.titre, d.enseigne_id)
                  )
                ) then 'deja_rejete' end
              ], null)::text[] as motifs
         from deals d
         left join enseignes e on e.id = d.enseigne_id
         cross join lateral (select ${SOURCE_SQL} as source) src
        where d.statut = 'auto_draft'
          and d.supprime_le is null
          and d.submitter_id is null
          and d.id = any($7::bigint[])
     ),
     decides as (
       select id, public_id, source, motifs,
              case when cardinality(motifs) = 0 then
                ($2::timestamptz[])[
                  1 + (row_number() over (
                         partition by cardinality(motifs) = 0
                         order by enseigne_id, remise desc nulls last, public_id
                       ) - 1)::int % cardinality($2::timestamptz[])
                ]
              end as vague
         from base
     ),
     programmes as (
       update deals d
          set statut = 'programme', publication_prevue = x.vague, updated_at = now(), motifs_publication_auto = null
         from decides x
        where d.id = x.id and cardinality(x.motifs) = 0 and d.statut = 'auto_draft'
        returning d.public_id, d.publication_prevue
     ),
     ecartes as (
       update deals d
          set motifs_publication_auto = x.motifs
         from decides x
        where d.id = x.id and cardinality(x.motifs) > 0
          and d.motifs_publication_auto is distinct from x.motifs
        returning d.id
     ),
     audit as (
       insert into journal_audit (admin_id, action, cible_type, cible_id, details)
       select $3::uuid, 'update_deal', 'deal', p.public_id,
              jsonb_build_object(
                'statut', jsonb_build_object('avant', 'auto_draft', 'apres', 'programme'),
                'champs', '{}'::jsonb,
                'vague', p.publication_prevue,
                'acteur', $4::text,
                'versionRegles', $5::text
              )
         from programmes p
       returning cible_id
     )
     select x.source, x.public_id, x.motifs,
            p.public_id is not null as programme, p.publication_prevue as vague,
            a.cible_id is not null as audite
       from decides x
       left join programmes p on p.public_id = x.public_id
       left join audit a on a.cible_id = x.public_id
      order by x.source, x.public_id`,
    [SOURCES_CRON, vagues, UTILISATEUR_SYSTEME_ID, ACTEUR, VERSION_REGLES, horsRegle, evalues]
  );

  for (const r of rows) {
    if (r.programme !== r.audite) throw new Error(`programmation sans trace d'audit : ${r.public_id}`);
    if (!r.programme && r.motifs.length === 0) throw new Error(`brouillon écarté sans motif : ${r.public_id}`);
  }
  return rows.map((r) => ({ source: r.source, publicId: r.public_id, programme: r.programme, vague: r.vague ? new Date(r.vague).toISOString() : null, motifs: r.motifs }));
}

/** Résumé par source : nombre programmé, nombre écarté, et décompte par motif. */
export function resumerParSource(decisions) {
  const parSource = new Map();
  for (const d of decisions) {
    const ligne = parSource.get(d.source) ?? { source: d.source, programmes: 0, ecartes: 0, motifs: {} };
    if (d.programme) {
      ligne.programmes++;
    } else {
      ligne.ecartes++;
      for (const m of d.motifs) ligne.motifs[m] = (ligne.motifs[m] ?? 0) + 1;
    }
    parSource.set(d.source, ligne);
  }
  return [...parSource.values()];
}
