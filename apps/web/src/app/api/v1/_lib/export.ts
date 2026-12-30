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
 * Rapports sur les prix (lot RAPPORTS-1, amendement 80) : lus par trois fonctions
 * de la base, qui refusent tout identifiant autre que celui d'un administrateur.
 */

export const PLAFOND_EXPORT = 100_000;
const LOT_CURSEUR = 1000;

export const VUES_EXPORT = ["produits", "evolution", "baisses", "fausses_promos", "indicateurs", "qualite", "recherche", "barometre", "pression_promo", "prix_barres"] as const;
export type VueExport = (typeof VUES_EXPORT)[number];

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
  })
  .strict();
export type FiltresExport = z.infer<typeof filtresExportSchema>;

const jj = (expr: string) => `to_char(${expr}, 'DD/MM/YYYY')`;
const jjHeure = (expr: string) => `to_char(${expr} at time zone 'UTC', 'DD/MM/YYYY HH24:MI')`;

interface DefinitionVue {
  colonnes: ColonneExport[];
  /** SQL complet (sans limite) et ses paramètres ; `adminId` : compte qui exporte, exigé par les rapports sur les prix. */
  sql: (f: FiltresExport, limite: number, adminId: string) => { text: string; values: unknown[] };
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
/** Période et méthode, sur chaque ligne d'un rapport (amendement 80). */
const COLONNES_PERIODE: ColonneExport[] = [
  { cle: "debut", entete: "Début de la période", type: "date" },
  { cle: "fin", entete: "Fin de la période", type: "date" },
  { cle: "calcule_jusquau", entete: "Relevés jusqu'au", type: "date" },
  { cle: "incomplet", entete: "Période incomplète", type: "booleen" },
  { cle: "raison_incomplet", entete: "Raison (période)", type: "texte" },
];
const COLONNE_METHODE: ColonneExport = { cle: "methode", entete: "Méthode", type: "texte" };
const selectPeriode = `${jj("r.debut")} as debut, ${jj("r.fin")} as fin, ${jj("r.calcule_jusquau")} as calcule_jusquau, r.incomplet, r.raison_incomplet`;
const TRANCHES = Array.from({ length: 10 }, (_, i) => ({ cle: `t${i}`, entete: `Remises de ${i * 10} à ${i * 10 + 10} % (produits)`, rang: i + 1 }));
/** `periode` (jours) : périodes finies depuis moins de n jours, ou en cours. */
const conditionPeriode = (f: FiltresExport, values: unknown[]) =>
  f.periode ? [`r.fin > public.jour_maroc() - $${values.push(f.periode)}::integer`] : [];

const where = (c: string[]) => (c.length ? `where ${c.join(" and ")}` : "");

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
  barometre: {
    colonnes: [
      ...COLONNES_PERIODE,
      { cle: "mesure", entete: "Mesure", type: "texte" },
      { cle: "valeur_enseignes", entete: "Médiane des enseignes", type: "nombre" },
      { cle: "nb_enseignes", entete: "Enseignes retenues", type: "nombre" },
      { cle: "raison_enseignes", entete: "Raison (médiane vide)", type: "texte" },
      { cle: "valeur_produits", entete: "Total des produits", type: "nombre" },
      { cle: "nb_produits", entete: "Nombre de produits", type: "nombre" },
      { cle: "raison_produits", entete: "Raison (total vide)", type: "texte" },
      COLONNE_METHODE,
    ],
    sql: (f, limite, adminId) => {
      const values: unknown[] = [adminId];
      const c = conditionPeriode(f, values);
      return {
        text: `select ${selectPeriode}, r.mesure, r.valeur_enseignes::text, r.nb_enseignes::text, r.raison_enseignes,
                      r.valeur_produits::text, r.nb_produits::text, r.raison_produits, r.methode
                 from analytique.rapport_barometre($1) r ${where(c)}
                order by r.debut desc, r.ordre
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
  pression_promo: {
    colonnes: [
      ...COLONNES_PERIODE,
      { cle: "enseigne", entete: "Enseigne", type: "texte" },
      { cle: "rayon", entete: "Rayon", type: "texte" },
      { cle: "lecture", entete: "Lecture de l'enseigne", type: "texte" },
      { cle: "produits_suivis", entete: "Produits suivis", type: "nombre" },
      { cle: "part_promo", entete: "Part en promo (%)", type: "nombre" },
      { cle: "raison_part_promo", entete: "Raison (part vide)", type: "texte" },
      { cle: "produits_en_promo", entete: "Produits en promo (base de la remise)", type: "nombre" },
      { cle: "remise_mediane", entete: "Remise médiane (%)", type: "nombre" },
      ...TRANCHES.map(({ cle, entete }) => ({ cle, entete, type: "nombre" as const })),
      { cle: "raison_remise", entete: "Raison (remise vide)", type: "texte" },
      { cle: "produits_episode_termine", entete: "Produits à promo terminée", type: "nombre" },
      { cle: "duree_mediane", entete: "Durée médiane (jours)", type: "nombre" },
      { cle: "raison_duree", entete: "Raison (durée vide)", type: "texte" },
      COLONNE_METHODE,
    ],
    sql: (f, limite, adminId) => {
      const values: unknown[] = [adminId];
      const c = conditionPeriode(f, values);
      if (f.enseigne) c.push(`r.enseigne = $${values.push(f.enseigne)}`);
      if (f.categorie) c.push(`r.rayon = $${values.push(f.categorie)}`);
      return {
        text: `select ${selectPeriode}, r.enseigne, r.rayon, r.lecture, r.produits_suivis::text, r.part_promo::text, r.raison_part_promo,
                      r.produits_en_promo::text, r.remise_mediane::text, ${TRANCHES.map((t) => `r.tranches[${t.rang}]::text as ${t.cle}`).join(", ")},
                      r.raison_remise, r.produits_episode_termine::text, r.duree_mediane::text, r.raison_duree, r.methode
                 from analytique.rapport_pression_promo($1) r ${where(c)}
                order by r.debut desc, r.enseigne, r.rayon
                limit $${values.push(limite)}`,
        values,
      };
    },
  },
  prix_barres: {
    colonnes: [
      ...COLONNES_PERIODE,
      { cle: "enseigne", entete: "Enseigne", type: "texte" },
      { cle: "produits_suivis", entete: "Produits suivis", type: "nombre" },
      { cle: "produits_en_promo", entete: "Produits en promo", type: "nombre" },
      { cle: "juste", entete: "Prix barré juste", type: "nombre" },
      { cle: "au_dessus_du_plus_bas", entete: "Au-dessus du plus bas", type: "nombre" },
      { cle: "jamais_vu", entete: "Jamais vu", type: "nombre" },
      { cle: "non_verifiable_debut_inconnu", entete: "Non vérifiable : début inconnu", type: "nombre" },
      { cle: "non_verifiable_releves_insuffisants", entete: "Non vérifiable : relevés insuffisants", type: "nombre" },
      { cle: "part_verifiable", entete: "Part vérifiable (%)", type: "nombre" },
      { cle: "raison", entete: "Raison (chiffres vides)", type: "texte" },
      COLONNE_METHODE,
    ],
    sql: (f, limite, adminId) => {
      const values: unknown[] = [adminId];
      const c = conditionPeriode(f, values);
      if (f.enseigne) c.push(`r.enseigne = $${values.push(f.enseigne)}`);
      return {
        text: `select ${selectPeriode}, r.enseigne, r.produits_suivis::text, r.produits_en_promo::text, r.juste::text,
                      r.au_dessus_du_plus_bas::text, r.jamais_vu::text, r.non_verifiable_debut_inconnu::text,
                      r.non_verifiable_releves_insuffisants::text, r.part_verifiable::text, r.raison, r.methode
                 from analytique.rapport_prix_barres($1) r ${where(c)}
                order by r.debut desc, r.enseigne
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
  const { text, values } = def.sql(p.filtres, plafond + 1, p.adminId);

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
