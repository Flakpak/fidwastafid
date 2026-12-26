import { z } from "zod";
import { MAX_ELEMENTS } from "./config.js";

/** Schémas des corps d'ingestion. Le contenu des deals est ensuite validé, élément par élément, par les schémas du contrat (validateDeal), comme le pipeline. */

const sourceSchema = z.string().regex(/^[a-z0-9-]{2,60}$/, "source invalide");

const dealArchive = z.record(z.unknown());

export const traceSchema = z.object({
  lus: z.number().int().min(0),
  plafondAtteint: z.boolean(),
  interrompu: z.boolean(),
  enseigne: z.string().min(1).max(100),
  // Même règle que lireTrace du pipeline : titre présent (texte), prix fini ; aucune limite de longueur propre à l'API.
  releves: z.array(z.object({ titre: z.string(), prix: z.number().finite() }).passthrough()).max(MAX_ELEMENTS.releves),
  partielCrawlDelay: z.boolean().optional(),
  crawlDelayS: z.number().finite().nullable().optional(),
  // Amendement 63, facultatif : une forme invalide est signalée par le traitement (validerEvenements), elle ne refuse jamais la source.
  evenements: z.unknown().optional(),
});

export const depotSchema = z.object({
  source: sourceSchema,
  archive: z.array(dealArchive).max(MAX_ELEMENTS.archive),
  trace: traceSchema,
  /** La collecte a un stockage d'images : les images sont alors attendues (équivalent de storageDisponible()). */
  images_actives: z.boolean().default(true),
});

export const runSchema = z.object({ run_id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) });

export const echecSchema = z.object({ source: sourceSchema, cause: z.enum(["injoignable", "rien_retenu", "coupee"]) });

export const publierAutoSchema = z.object({ auto_publication: z.literal("on") });
export const etapeVideSchema = z.object({}).strict();

export const descriptionSchema = z.object({ description: z.string().min(1).max(1000) });

export const sourceRetireeSchema = z.object({ accessible: z.boolean(), detail: z.string().max(300).nullable().optional() });

const decisions = ["disparu_enseigne", "rupture", "promo_terminee", "non_revu_7j", "non_revu_21j", "prix_mis_a_jour", "conserve", "inconclusif", "bloque_garde_fou"] as const;
export const verificationsSchema = z.object({
  verifications: z
    .array(
      z.object({
        deal: z
          .object({
            id: z.string().regex(/^\d+$/),
            source: z.string().max(60),
            enseigne_id: z.union([z.string(), z.number()]).nullable().optional(),
            titre: z.string().max(500),
            lien: z.string().max(2000).nullable(),
            prix_promo: z.union([z.string(), z.number()]).nullable().optional(),
            prix_normal: z.union([z.string(), z.number()]).nullable().optional(),
            date_fin: z.string().nullable().optional(),
            statut: z.string().max(30),
            vu_le: z.union([z.string(), z.date()]).nullable().optional(),
          })
          .passthrough(),
        reponse: z.object({ code: z.number().int().nullable().optional(), urlFinale: z.string().max(2000).nullable().optional(), erreur: z.string().max(500).nullable().optional() }).passthrough(),
        // Une rupture n'a pas de prix (prix: null) ; un prix barré est absent, null ou un nombre. Nombres finis uniquement.
        offre: z.object({ prix: z.number().finite().nullable().optional(), barre: z.number().finite().nullable().optional(), dateFin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }).passthrough().nullable().optional(),
        decision: z.enum(decisions),
        verifieLe: z.string().max(40).optional(),
      })
    )
    .max(300),
});
