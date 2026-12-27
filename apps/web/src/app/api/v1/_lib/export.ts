import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool, query } from "@fidwastafid/db";
import { dealStatutSchema } from "@fidwastafid/schemas";
import { BOM, ligneCsv, ligneEntetes, type ColonneExport } from "../../../../lib/exportCsv.js";
import { apiError } from "./errors.js";
import { logAudit } from "./audit.js";

/**
 * Export CSV de la couche analytique (lot DATA-1, trente-huitième amendement) :
 * réservé à l'administrateur, tracé dans journal_audit, en flux (curseur
 * Postgres), plafonné. Les définitions des indicateurs vivent dans
 * docs/DONNEES.md ; ce module ne fait que lire les vues du schéma analytique.
 */

export const PLAFOND_EXPORT = 100_000;
const LOT_CURSEUR = 1000;

export const VUES_EXPORT = ["produits", "evolution", "baisses", "fausses_promos", "indicateurs", "qualite", "recherche", "clics", "clics_produits", "clics_provenances"] as const;
export type VueExport = (typeof VUES_EXPORT)[number];
/** Clics vers les enseignes (CLICS-1, amendement 70) : filtres « du », « au » et « enseigne » seulement. */
const FILTRES_CLICS: Partial<Record<VueExport, readonly string[]>> = {
  clics: ["du", "au", "enseigne"],
  clics_produits: ["du", "au", "enseigne"],
  clics_provenances: ["du", "au", "enseigne"],
};

const texteCourt = z.string().trim().min(1).max(200);
const nombre = z.coerce.number().finite().nonnegative();
const booleen = z.enum(["true", "false"]).transform((v) => v === "true");

/** Mêmes filtres que analytique.rechercher_produits, plus texte et produit_id. */
export const filtresExportSchema = z
  .object({
    texte: texteCourt.optional(),
    enseigne: texteCourt.optional(),
    categorie: texteCourt.optional(),
    marque: texteCourt.optional(),
    ean: z.string().regex(/^(\d{8}|\d{12,13})$/).optional(),
    prix_min: nombre.optional(),
    prix_max: nombre.optional(),
    remise_min: z.coerce.number().min(0).max(100).optional(),
    disponible: booleen.optional(),
    periode: z.coerce.number().int().min(1).max(3650).optional(),
    statut_deal: dealStatutSchema.optional(),
    fausses_promos_seulement: booleen.optional(),
    produit_id: z.coerce.number().int().positive().optional(),
    du: z.string().date().optional(),
    au: z.string().date().optional(),
  })
  .strict();
export type FiltresExport = z.infer<typeof filtresExportSchema>;

const jj = (expr: string) => `to_char(${expr}, 'DD/MM/YYYY')`;
const jjHeure = (expr: string) => `to_char(${expr} at time zone 'UTC', 'DD/MM/YYYY HH24:MI')`;

interface DefinitionVue {
  colonnes: ColonneExport[];
  /** SQL complet (sans limite) et ses paramètres. */
  sql: (f: FiltresExport, limite: number) => { text: string; values: unknown[] };
}

const COLONNES_PRODUIT: ColonneExport[] = [
  { cle: "enseigne", entete: "Enseigne", type: "texte" },
  { cle: "titre", entete: "Produit", type: "texte" },
  { cle: "marque", entete: "Marque", type: "texte" },
  { cle: "categorie", entete: "Catégorie", type: "texte" },
  { cle: "ean", entete: "EAN", type: "texte" },
  { cle: "sku", entete: "SKU", type: "texte" },
  { cle: "prix", entete: "Prix (MAD)", type: "nombre" },
  { cle: "prix_barre", entete: "Prix barré (MAD)", type: "nombre" },
  { cle: "remise_pct", entete: "Remise (%)", type: "nombre" },
  { cle: "disponible", entete: "Disponible", type: "booleen" },
  { cle: "dernier_releve", entete: "Dernier relevé", type: "date" },
  { cle: "prix_min_30j", entete: "Prix min 30 j", type: "nombre" },
  { cle: "prix_max_30j", entete: "Prix max 30 j", type: "nombre" },
  { cle: "prix_min_90j", entete: "Prix min 90 j", type: "nombre" },
  { cle: "prix_max_90j", entete: "Prix max 90 j", type: "nombre" },
  { cle: "prix_min_365j", entete: "Prix min 365 j", type: "nombre" },
  { cle: "prix_max_365j", entete: "Prix max 365 j", type: "nombre" },
  { cle: "nb_releves", entete: "Nombre de relevés", type: "nombre" },
  { cle: "premier_vu", entete: "Premier vu", type: "date" },
  { cle: "dernier_vu", entete: "Dernier vu", type: "date" },
  { cle: "deal_public_id", entete: "Deal", type: "texte" },
  { cle: "deal_statut", entete: "Statut du deal", type: "texte" },
  { cle: "lien_canonique", entete: "Lien", type: "texte" },
];

/** Filtres transmis à rechercher_produits (jsonb), texte et produit_id exclus. */
function filtresRecherche(f: FiltresExport): Record<string, unknown> {
  const { texte: _texte, produit_id: _produit, ...reste } = f;
  return Object.fromEntries(Object.entries(reste).filter(([, v]) => v !== undefined));
}

function selectRecherche(texte: string | null, f: FiltresExport, limite: number, avecPertinence: boolean) {
  return {
    text: `select ${avecPertinence ? "round(pertinence::numeric, 4)::text as pertinence, " : ""}
                  enseigne_nom as enseigne, titre, marque, categorie, ean, sku, prix::text, prix_barre::text,
                  remise_pct::text, disponible, ${jj("dernier_releve")} as dernier_releve,
                  prix_min_30j::text, prix_max_30j::text, prix_min_90j::text, prix_max_90j::text,
                  prix_min_365j::text, prix_max_365j::text, nb_releves::text,
                  ${jjHeure("premier_vu")} as premier_vu, ${jjHeure("dernier_vu")} as dernier_vu,
                  deal_public_id, deal_statut, lien_canonique
             from analytique.rechercher_produits($1, $2::jsonb, $3, 0)`,
    values: [texte, JSON.stringify(filtresRecherche(f)), limite],
  };
}

/** Conditions communes (enseigne, catégorie, marque) sur une vue aux colonnes homonymes. */
function conditionsCommunes(f: FiltresExport, alias: string, values: unknown[]): string[] {
  const c: string[] = [];
  if (f.enseigne) c.push(`${alias}.enseigne = $${values.push(f.enseigne)}`);
  if (f.categorie) c.push(`${alias}.categorie = $${values.push(f.categorie)}`);
  if (f.marque) c.push(`lower(${alias}.marque) = lower($${values.push(f.marque)})`);
  return c;
}
const where = (c: string[]) => (c.length ? `where ${c.join(" and ")}` : "");

/** Jours (compris) et enseigne d'une vue de clics. */
function conditionsClics(f: FiltresExport, values: unknown[]): string[] {
  const c: string[] = [];
  if (f.du) c.push(`c.jour >= $${values.push(f.du)}::date`);
  if (f.au) c.push(`c.jour <= $${values.push(f.au)}::date`);
  if (f.enseigne) c.push(`c.enseigne = $${values.push(f.enseigne)}`);
  return c;
}

export const DEFINITIONS: Record<VueExport, DefinitionVue> = {
  produits: { colonnes: COLONNES_PRODUIT, sql: (f, limite) => selectRecherche(null, f, limite, false) },
  recherche: {
    colonnes: [{ cle: "pertinence", entete: "Pertinence", type: "nombre" }, ...COLONNES_PRODUIT],
    sql: (f, limite) => selectRecherche(f.texte ?? null, f, limite, true),
  },
  evolution: {
    colonnes: [
      { cle: "enseigne", entete: "Enseigne", type: "texte" },
      { cle: "titre", entete: "Produit", type: "texte" },
      { cle: "jour", entete: "Jour", type: "date" },
      { cle: "prix", entete: "Prix (MAD)", type: "nombre" },
      { cle: "prix_barre", entete: "Prix barré (MAD)", type: "nombre" },
      { cle: "disponible", entete: "Disponible", type: "booleen" },
      { cle: "granularite", entete: "Granularité", type: "texte" },
      { cle: "prix_min", entete: "Prix min du mois", type: "nombre" },
      { cle: "prix_max", entete: "Prix max du mois", type: "nombre" },
    ],
    sql: (f, limite) => {
      const values: unknown[] = [];
      const c = conditionsCommunes(f, "v", values);
      if (f.ean) c.push(`v.ean = $${values.push(f.ean)}`);
      if (f.produit_id) c.push(`e.produit_id = $${values.push(f.produit_id)}`);
      if (f.periode) c.push(`e.jour > public.jour_maroc() - $${values.push(f.periode)}::integer`);
      return {
        text: `select v.enseigne_nom as enseigne, v.titre, ${jj("e.jour")} as jour, e.prix::text, e.prix_barre::text,
                      e.disponible, case e.granularite when 'jour' then 'jour' else 'mois' end as granularite,
                      e.prix_min::text, e.prix_max::text
                 from analytique.v_evolution_prix e
                 join analytique.v_produits v on v.produit_id = e.produit_id
                 ${where(c)}
                order by v.produit_id, e.jour
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
  baisses: {
    colonnes: [
      { cle: "enseigne", entete: "Enseigne", type: "texte" },
      { cle: "titre", entete: "Produit", type: "texte" },
      { cle: "marque", entete: "Marque", type: "texte" },
      { cle: "categorie", entete: "Catégorie", type: "texte" },
      { cle: "prix", entete: "Prix (MAD)", type: "nombre" },
      { cle: "dernier_releve", entete: "Dernier relevé", type: "date" },
      { cle: "prix_veille", entete: "Prix de la veille (MAD)", type: "nombre" },
      { cle: "baisse_1j_pct", entete: "Baisse sur 1 jour (%)", type: "nombre" },
      { cle: "prix_7j", entete: "Prix 7 jours avant (MAD)", type: "nombre" },
      { cle: "baisse_7j_pct", entete: "Baisse sur 7 jours (%)", type: "nombre" },
    ],
    sql: (f, limite) => {
      const values: unknown[] = [];
      const c = conditionsCommunes(f, "b", values);
      return {
        text: `select b.enseigne, b.titre, b.marque, b.categorie, b.prix::text, ${jj("b.dernier_releve")} as dernier_releve,
                      b.prix_veille::text, b.baisse_1j_pct::text, b.prix_7j::text, b.baisse_7j_pct::text
                 from analytique.v_baisses_prix b ${where(c)}
                order by greatest(coalesce(b.baisse_7j_pct, 0), coalesce(b.baisse_1j_pct, 0)) desc, b.produit_id
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
  fausses_promos: {
    colonnes: [
      { cle: "enseigne", entete: "Enseigne", type: "texte" },
      { cle: "titre", entete: "Produit", type: "texte" },
      { cle: "marque", entete: "Marque", type: "texte" },
      { cle: "categorie", entete: "Catégorie", type: "texte" },
      { cle: "prix", entete: "Prix (MAD)", type: "nombre" },
      { cle: "prix_barre", entete: "Prix barré (MAD)", type: "nombre" },
      { cle: "remise_pct", entete: "Remise affichée (%)", type: "nombre" },
      { cle: "prix_max_30j_avant", entete: "Prix max relevé sur 30 jours (MAD)", type: "nombre" },
      { cle: "nb_releves_30j_avant", entete: "Relevés sur 30 jours", type: "nombre" },
      { cle: "ecart", entete: "Écart (MAD)", type: "nombre" },
      { cle: "ecart_pct", entete: "Écart (%)", type: "nombre" },
      { cle: "dernier_releve", entete: "Dernier relevé", type: "date" },
    ],
    sql: (f, limite) => {
      const values: unknown[] = [];
      const c = conditionsCommunes(f, "p", values);
      return {
        text: `select p.enseigne, p.titre, p.marque, p.categorie, p.prix::text, p.prix_barre::text, p.remise_pct::text,
                      p.prix_max_30j_avant::text, p.nb_releves_30j_avant::text, p.ecart::text, p.ecart_pct::text,
                      ${jj("p.dernier_releve")} as dernier_releve
                 from analytique.v_fausses_promos p ${where(c)}
                order by p.ecart_pct desc, p.produit_id
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
  indicateurs: {
    colonnes: [
      { cle: "jour", entete: "Jour", type: "date" },
      { cle: "enseigne", entete: "Enseigne", type: "texte" },
      { cle: "categorie", entete: "Catégorie", type: "texte" },
      { cle: "produits_suivis", entete: "Produits suivis", type: "nombre" },
      { cle: "produits_en_promo", entete: "Produits en promo", type: "nombre" },
      { cle: "remise_mediane", entete: "Remise médiane (%)", type: "nombre" },
      { cle: "prix_median", entete: "Prix médian (MAD)", type: "nombre" },
      { cle: "nouveaux", entete: "Nouveaux", type: "nombre" },
      { cle: "expires", entete: "Deals expirés", type: "nombre" },
      { cle: "non_revus", entete: "Non revus", type: "nombre" },
      { cle: "fiable", entete: "Jour fiable", type: "booleen" },
    ],
    sql: (f, limite) => {
      const values: unknown[] = [];
      const c: string[] = [];
      if (f.enseigne) c.push(`i.enseigne = $${values.push(f.enseigne)}`);
      if (f.categorie) c.push(`i.categorie = $${values.push(f.categorie)}`);
      if (f.periode) c.push(`i.jour > public.jour_maroc() - $${values.push(f.periode)}::integer`);
      return {
        text: `select ${jj("i.jour")} as jour, i.enseigne, i.categorie, i.produits_suivis::text, i.produits_en_promo::text,
                      i.remise_mediane::text, i.prix_median::text, i.nouveaux::text, i.expires::text,
                      i.non_revus::text, i.fiable
                 from analytique.indicateurs_quotidiens i ${where(c)}
                order by i.jour desc, i.enseigne, i.categorie
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
  qualite: {
    colonnes: [
      { cle: "source", entete: "Source", type: "texte" },
      { cle: "dernier_run", entete: "Dernier run", type: "date" },
      { cle: "produits_lus", entete: "Produits lus", type: "nombre" },
      { cle: "releves_ecrits", entete: "Relevés écrits", type: "nombre" },
      { cle: "rejetes", entete: "Rejetés", type: "nombre" },
      { cle: "suspects", entete: "Suspects", type: "nombre" },
      { cle: "prix_barre_incoherent", entete: "Prix barrés incohérents", type: "nombre" },
      { cle: "sans_identite", entete: "Sans identité", type: "nombre" },
      { cle: "taux_rejet_pct", entete: "Taux de rejet (%)", type: "nombre" },
      { cle: "taux_suspect_pct", entete: "Taux de suspects (%)", type: "nombre" },
      { cle: "mediane_prix", entete: "Prix médian (MAD)", type: "nombre" },
      { cle: "runs_7j", entete: "Runs sur 7 jours", type: "nombre" },
    ],
    sql: (_f, limite) => ({
      text: `select q.source, ${jjHeure("q.dernier_run")} as dernier_run, q.produits_lus::text, q.releves_ecrits::text,
                    q.rejetes::text, q.suspects::text, q.prix_barre_incoherent::text, q.sans_identite::text,
                    q.taux_rejet_pct::text, q.taux_suspect_pct::text, q.mediane_prix::text, q.runs_7j::text
               from analytique.v_qualite_sources q
              order by q.source
              limit $1`,
      values: [limite],
    }),
  },
  clics: {
    colonnes: [
      { cle: "jour", entete: "Jour", type: "date" },
      { cle: "heure", entete: "Heure", type: "nombre" },
      { cle: "jour_semaine", entete: "Jour de la semaine", type: "texte" },
      { cle: "enseigne", entete: "Enseigne", type: "texte" },
      { cle: "titre", entete: "Produit", type: "texte" },
      { cle: "marque", entete: "Marque", type: "texte" },
      { cle: "categorie", entete: "Catégorie", type: "texte" },
      { cle: "categorie_origine", entete: "Rayon d'origine", type: "texte" },
      { cle: "ean", entete: "EAN", type: "texte" },
      { cle: "sku", entete: "SKU", type: "texte" },
      { cle: "prix", entete: "Prix (MAD)", type: "nombre" },
      { cle: "prix_barre", entete: "Prix barré (MAD)", type: "nombre" },
      { cle: "remise_pct", entete: "Remise (%)", type: "nombre" },
      { cle: "prix_plus_bas", entete: "Prix le plus bas relevé", type: "booleen" },
      { cle: "age_jours", entete: "Âge de l'offre (jours)", type: "nombre" },
      { cle: "date_fin", entete: "Date de fin", type: "date" },
      { cle: "score", entete: "Score", type: "nombre" },
      { cle: "evenement", entete: "Événement", type: "texte" },
      { cle: "source", entete: "Source", type: "texte" },
      { cle: "origine", entete: "Origine", type: "texte" },
      { cle: "page", entete: "Page", type: "texte" },
      { cle: "bouton", entete: "Bouton", type: "texte" },
      { cle: "rang", entete: "Rang", type: "nombre" },
      { cle: "langue", entete: "Langue", type: "texte" },
      { cle: "filtre_categorie", entete: "Filtre catégorie", type: "texte" },
      { cle: "filtre_ville", entete: "Filtre ville", type: "texte" },
      { cle: "filtre_type", entete: "Filtre où acheter", type: "texte" },
      { cle: "filtre_page", entete: "Filtre de la page", type: "texte" },
      { cle: "tri", entete: "Tri", type: "texte" },
      { cle: "recherche", entete: "Recherche", type: "texte" },
      { cle: "provenance", entete: "Provenance", type: "texte" },
      { cle: "utm_source", entete: "Campagne : source", type: "texte" },
      { cle: "utm_medium", entete: "Campagne : support", type: "texte" },
      { cle: "utm_campaign", entete: "Campagne : nom", type: "texte" },
      { cle: "appareil", entete: "Appareil", type: "texte" },
      { cle: "pays", entete: "Pays", type: "texte" },
      { cle: "offre", entete: "Deal", type: "texte" },
      { cle: "produit_id", entete: "Produit (numéro)", type: "nombre" },
    ],
    sql: (f, limite) => {
      const values: unknown[] = [];
      const c = conditionsClics(f, values);
      return {
        text: `select ${jj("c.jour")} as jour, c.heure::text,
                      (array['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'])[c.jour_semaine] as jour_semaine,
                      c.enseigne_nom as enseigne, c.titre, c.marque, c.categorie, c.categorie_origine, c.ean, c.sku, c.prix::text,
                      c.prix_barre::text, c.remise_pct::text, c.prix_plus_bas, c.age_jours::text, ${jj("c.date_fin")} as date_fin,
                      c.score::text, c.evenement, c.source, c.origine, c.page, c.bouton, c.rang::text, c.langue,
                      c.filtre_categorie, c.filtre_ville, c.filtre_type, c.filtre_page, c.tri, c.recherche,
                      coalesce(c.provenance, 'directe') as provenance, c.utm_source, c.utm_medium, c.utm_campaign,
                      c.appareil, c.pays, c.offre, c.produit_id::text
                 from analytique.v_clics c ${where(c)}
                order by c.jour desc, c.heure desc, c.id desc
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
  // Un produit suivi réunit toutes ses offres ; une offre sans produit compte seule. Taux de clic = clics ÷ affichages.
  clics_produits: {
    colonnes: [
      { cle: "enseigne", entete: "Enseigne", type: "texte" },
      { cle: "titre", entete: "Produit", type: "texte" },
      { cle: "categorie", entete: "Catégorie", type: "texte" },
      { cle: "offres", entete: "Offres", type: "nombre" },
      { cle: "affichages", entete: "Affichages", type: "nombre" },
      { cle: "clics", entete: "Clics", type: "nombre" },
      { cle: "taux_clic_pct", entete: "Taux de clic (%)", type: "nombre" },
      { cle: "premier_jour", entete: "Premier jour", type: "date" },
      { cle: "dernier_jour", entete: "Dernier jour", type: "date" },
      { cle: "produit_id", entete: "Produit (numéro)", type: "nombre" },
    ],
    sql: (f, limite) => {
      const values: unknown[] = [];
      const c = conditionsClics(f, values);
      return {
        text: `select max(c.enseigne_nom) as enseigne, (array_agg(c.titre order by c.jour desc, c.offre))[1] as titre,
                      (array_agg(c.categorie order by c.jour desc, c.offre))[1] as categorie, count(distinct c.offre)::text as offres,
                      sum(c.affichages)::text as affichages, sum(c.clics)::text as clics,
                      round(100.0 * sum(c.clics) / nullif(sum(c.affichages), 0), 2)::text as taux_clic_pct,
                      ${jj("min(c.jour)")} as premier_jour, ${jj("max(c.jour)")} as dernier_jour, c.produit_id::text
                 from analytique.v_clics_jour c ${where(c)}
                group by c.enseigne, c.produit_id, case when c.produit_id is null then c.offre end
                order by sum(c.clics) desc, sum(c.affichages) desc, min(c.offre)
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
  clics_provenances: {
    colonnes: [
      { cle: "provenance", entete: "Provenance", type: "texte" },
      { cle: "utm_source", entete: "Campagne : source", type: "texte" },
      { cle: "utm_medium", entete: "Campagne : support", type: "texte" },
      { cle: "utm_campaign", entete: "Campagne : nom", type: "texte" },
      { cle: "clics", entete: "Clics", type: "nombre" },
      { cle: "part_pct", entete: "Part des clics (%)", type: "nombre" },
      { cle: "offres", entete: "Offres", type: "nombre" },
      { cle: "enseignes", entete: "Enseignes", type: "nombre" },
      { cle: "premier_jour", entete: "Premier jour", type: "date" },
      { cle: "dernier_jour", entete: "Dernier jour", type: "date" },
    ],
    sql: (f, limite) => {
      const values: unknown[] = [];
      const c = conditionsClics(f, values);
      return {
        text: `select coalesce(c.provenance, 'directe') as provenance, c.utm_source, c.utm_medium, c.utm_campaign,
                      count(*)::text as clics, round(100.0 * count(*) / sum(count(*)) over (), 1)::text as part_pct,
                      count(distinct c.offre)::text as offres, count(distinct c.enseigne)::text as enseignes,
                      ${jj("min(c.jour)")} as premier_jour, ${jj("max(c.jour)")} as dernier_jour
                 from analytique.v_clics c ${where(c)}
                group by c.provenance, c.utm_source, c.utm_medium, c.utm_campaign
                order by count(*) desc, 1, 2, 3, 4
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
};

/** Paramètres d'URL → vue et filtres validés, ou réponse d'erreur. */
export function lireParametres(url: URL): { vue: VueExport; filtres: FiltresExport } | { erreur: NextResponse } {
  const vue = url.searchParams.get("vue");
  if (!vue || !(VUES_EXPORT as readonly string[]).includes(vue)) {
    return { erreur: apiError("VALIDATION_ERROR", `Paramètre « vue » attendu : ${VUES_EXPORT.join(", ")}.`) };
  }
  const brut = Object.fromEntries([...url.searchParams.entries()].filter(([k]) => k !== "vue"));
  const res = filtresExportSchema.safeParse(brut);
  if (!res.success) {
    const fields = Object.fromEntries(res.error.issues.map((i) => [i.path.join(".") || "filtres", i.message]));
    return { erreur: apiError("VALIDATION_ERROR", "Filtres d'export invalides.", fields) };
  }
  // Un filtre que la vue n'applique pas est refusé : un export plus large que demandé passerait inaperçu.
  const admis = FILTRES_CLICS[vue as VueExport];
  const refuse = Object.keys(brut).find((k) => (admis ? !admis.includes(k) : k === "du" || k === "au"));
  if (refuse) return { erreur: apiError("VALIDATION_ERROR", "Filtres d'export invalides.", { [refuse]: "Filtre non prévu pour cette vue." }) };
  return { vue: vue as VueExport, filtres: res.data };
}

/**
 * Exporte une vue en CSV, en flux. Refuse (400, message explicite) une sélection
 * au-delà du plafond plutôt que de livrer un fichier tronqué. La trace
 * journal_audit est écrite avant la fin du flux, avec le nombre de lignes.
 */
export async function exporterCsv(p: {
  vue: VueExport;
  filtres: FiltresExport;
  adminId: string;
  plafond?: number;
}): Promise<NextResponse> {
  const plafond = p.plafond ?? PLAFOND_EXPORT;
  const def = DEFINITIONS[p.vue];
  const { text, values } = def.sql(p.filtres, plafond + 1);

  const compte = await query<{ n: number }>(`select count(*)::int as n from (${text}) x`, values);
  const n = compte[0]?.n ?? 0;
  if (n > plafond) {
    return apiError(
      "VALIDATION_ERROR",
      `Export plafonné à ${plafond.toLocaleString("fr-FR")} lignes : la sélection en compte davantage. ` +
        "Ajoutez des filtres (enseigne, catégorie, période…) puis relancez l'export."
    );
  }

  const client = await getPool().connect();
  let lignes = 0;
  let libere = false;
  const liberer = async (ok: boolean) => {
    if (libere) return;
    libere = true;
    try {
      await client.query(ok ? "commit" : "rollback");
    } finally {
      client.release();
    }
  };
  const tracer = (interrompu: boolean) =>
    logAudit({
      adminId: p.adminId,
      action: "exporter_donnees",
      cibleType: "export",
      cibleId: p.vue,
      details: { vue: p.vue, filtres: p.filtres, lignes, ...(interrompu ? { interrompu: true } : {}) },
    });

  try {
    await client.query("begin read only");
    await client.query(`declare export_csv no scroll cursor for ${text}`, values);
  } catch (err) {
    await liberer(false);
    throw err;
  }

  const encodeur = new TextEncoder();
  const flux = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encodeur.encode(BOM + ligneEntetes(def.colonnes)));
    },
    async pull(controller) {
      try {
        const { rows } = await client.query(`fetch ${LOT_CURSEUR} from export_csv`);
        if (rows.length === 0) {
          await liberer(true);
          await tracer(false);
          controller.close();
          return;
        }
        lignes += rows.length;
        controller.enqueue(encodeur.encode(rows.map((r) => ligneCsv(r, def.colonnes)).join("")));
      } catch (err) {
        await liberer(false);
        controller.error(err);
      }
    },
    async cancel() {
      await liberer(false);
      await tracer(true);
    },
  });

  const jour = new Date().toISOString().slice(0, 10);
  return new NextResponse(flux, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="fidwastafid-${p.vue}-${jour}.csv"`,
      "cache-control": "no-store",
    },
  });
}
