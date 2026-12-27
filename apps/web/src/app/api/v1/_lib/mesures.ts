import { createHmac, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, SESSION_COOKIE_NAME } from "@fidwastafid/auth";
import { query } from "@fidwastafid/db";
import { CATEGORIE_SLUGS, CATEGORIES, publicIdSchema, VILLES } from "@fidwastafid/schemas";
import { AFFICHAGES_MAX, APPAREILS_MESURE, BOUTONS_MESURE, PAGES_MESURE } from "../../../../lib/mesureClics.js";
import { normaliserTexte } from "../../../../lib/recherche/normalisation.js";
import { apiError } from "./errors.js";
import { getClientIp } from "./rateLimit.js";

/**
 * Clics vers les enseignes et affichages des offres (CLICS-1, amendement 70). Le navigateur dit quelle offre et dans quel contexte ;
 * tout ce qui décrit l'offre est relu ici dans la base.
 *
 * L'adresse IP ne sert que le temps de la requête : elle est transformée en empreinte par une clé tirée au démarrage, jamais écrite,
 * et l'empreinte reste en mémoire une minute au plus. Rien de la requête n'est journalisé.
 */

const CORPS_MAX = 4096;

// --- schémas (stricts) -------------------------------------------------------------------------------------------------
const court = (max: number) => z.string().max(max).optional();
export const clicSchema = z
  .object({
    offre: publicIdSchema,
    page: z.enum(PAGES_MESURE),
    bouton: z.enum(BOUTONS_MESURE),
    rang: z.number().int().min(1).max(100_000).optional(),
    langue: z.enum(["fr", "ar"]),
    appareil: z.enum(APPAREILS_MESURE),
    filtres: z.object({ categorie: court(60), ville: court(60), type: court(60), page: court(40) }).strict().optional(),
    tri: court(20),
    recherche: court(200),
    provenance: court(100),
    utm: z.object({ source: court(60), medium: court(60), campaign: court(60) }).strict().optional(),
  })
  .strict();
export type Clic = z.infer<typeof clicSchema>;

export const affichagesSchema = z
  .object({ vues: z.array(z.object({ page: z.enum(PAGES_MESURE), offre: publicIdSchema }).strict()).min(1).max(AFFICHAGES_MAX) })
  .strict();

// --- valeurs gardées ---------------------------------------------------------------------------------------------------
const CATEGORIE_PAR_SLUG = new Map<string, string>(Object.entries(CATEGORIE_SLUGS).map(([nom, slug]) => [slug, nom]));
const connue = (v: string | undefined, liste: readonly string[]) => (v && liste.includes(v) ? v : null);
const simple = (v: string | undefined, motif: RegExp) => (v && motif.test(v) ? v : null);

const ADRESSE_WEB = /https?:|www\.|[a-z0-9-]\.(?:com|ma|net|org|fr|info|io|shop|store|app|dev|co|me|be|es|eu|uk|de|gl|ly|link|site|online)(?![a-z0-9])/i;
const SUITE_DE_CHIFFRES = /\d{6}/;
// Un numéro écrit avec des espaces, des points ou des tirets : 06 12 34 56 78, +212 6-12-34-56-78.
const TELEPHONE = /(?:\+|00)?(?:212|0)[\s.()-]*[5-8](?:[\s.()-]*\d){8}/;

/** Recherche normalisée, 80 caractères au plus ; `null` si elle contient un e-mail, une adresse web, un numéro ou 6 chiffres de suite. */
export function rechercheGardee(saisie: string | undefined): string | null {
  if (!saisie) return null;
  // Chiffres arabes et pleine chasse ramenés à 0-9 avant le contrôle.
  const texte = saisie.normalize("NFKC").replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) & 0xf));
  if (texte.includes("@") || ADRESSE_WEB.test(texte) || SUITE_DE_CHIFFRES.test(texte) || TELEPHONE.test(texte)) return null;
  return (normaliserTexte(texte) || normaliserTexte(texte, true)).slice(0, 80).trim() || null;
}

/** Code de campagne : lettres, chiffres et séparateurs simples ; jamais une adresse e-mail. */
const campagne = (v: string | undefined) => simple(v, /^[\p{L}\p{N} _.+|~-]{1,60}$/u);

/** Pays posé par Cloudflare (CF-IPCountry), jamais déduit de l'adresse IP. Absent, inconnu (XX) ou Tor (T1) : vide. */
export function paysDeLaRequete(request: Request): string | null {
  const pays = request.headers.get("cf-ipcountry")?.trim().toUpperCase();
  return pays && /^[A-Z]{2}$/.test(pays) && pays !== "XX" ? pays : null;
}

// --- exclusions --------------------------------------------------------------------------------------------------------
// « Cubot » est une marque de téléphones.
const ROBOT =
  /(?<!cu)bot(?:\b|_)|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|facebookcatalog|meta-external|whatsapp\/|curl\/|wget|python|okhttp|axios|node-fetch|undici|java\/|go-http|scrapy|phantomjs|monitor|uptime/i;

/** Robot déclaré, ou sans navigateur annoncé. */
export const estRobot = (agent: string | null) => !agent || ROBOT.test(agent);

const estPrechargement = (request: Request) =>
  /prefetch|prerender/i.test(`${request.headers.get("sec-purpose") ?? ""} ${request.headers.get("purpose") ?? ""}`);

/** Le navigateur pose toujours Origin sur un POST : absent ou différent du site, le message est refusé. */
export function memeOrigine(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}

// --- mémoire du processus ----------------------------------------------------------------------------------------------
const CLE_MEMOIRE = randomBytes(32);
const TAILLE_MEMOIRE = 20_000;
// Par adresse : les opérateurs mobiles font partager une même adresse à de nombreux visiteurs.
export const LIMITE_PAR_MINUTE = { clics: 60, affichages: 240 } as const;
const DOUBLON_MS = 10_000;
const MINUTE_MS = 60_000;

const empreinte = (...parties: string[]) => createHmac("sha256", CLE_MEMOIRE).update(parties.join("\n")).digest("base64url");

/** Clé → échéance ; les échues partent à chaque passage, la plus ancienne si la mémoire est pleine (une même durée : ordre d'arrivée). */
class Memoire<T extends { fin: number }> {
  private readonly m = new Map<string, T>();
  lire(cle: string, maintenant: number): T | undefined {
    for (const [c, v] of this.m) {
      if (v.fin > maintenant) break;
      this.m.delete(c);
    }
    return this.m.get(cle);
  }
  ecrire(cle: string, v: T) {
    if (this.m.size >= TAILLE_MEMOIRE) this.m.delete(this.m.keys().next().value!);
    this.m.set(cle, v);
  }
  vider() {
    this.m.clear();
  }
  get taille() {
    return this.m.size;
  }
}
const debits = new Memoire<{ fin: number; n: number }>();
const recents = new Memoire<{ fin: number }>();
// L'empreinte d'un visiteur ne reste pas en mémoire faute de message suivant.
const menage = setInterval(() => {
  const t = Date.now();
  debits.lire("", t);
  recents.lire("", t);
}, MINUTE_MS);
menage.unref();

/** Essais seulement. */
export const memoireMesures = {
  vider: () => (debits.vider(), recents.vider(), (derniereErreur = 0)),
  taille: () => debits.taille + recents.taille,
};

export function debitDepasse(quoi: keyof typeof LIMITE_PAR_MINUTE, request: Request, maintenant = Date.now()): boolean {
  const cle = empreinte(quoi, getClientIp(request));
  const d = debits.lire(cle, maintenant);
  if (!d) {
    debits.ecrire(cle, { fin: maintenant + MINUTE_MS, n: 1 });
    return false;
  }
  return ++d.n > LIMITE_PAR_MINUTE[quoi];
}

/** Même offre et même page, même visiteur, en moins de 10 secondes : un seul clic. */
export function clicRepete(clic: Pick<Clic, "offre" | "page">, request: Request, maintenant = Date.now()): boolean {
  const cle = empreinte(getClientIp(request), request.headers.get("user-agent") ?? "", clic.offre, clic.page);
  if (recents.lire(cle, maintenant)) return true;
  recents.ecrire(cle, { fin: maintenant + DOUBLON_MS });
  return false;
}

// --- écriture ----------------------------------------------------------------------------------------------------------
/** La copie de l'offre vient de la base ; offre absente ou non publique : aucune ligne. */
export async function enregistrerClic(c: Clic, pays: string | null): Promise<void> {
  await query(
    `insert into public.clics
       (page, bouton, rang, langue, appareil, pays, filtre_categorie, filtre_ville, filtre_type, filtre_page, tri, recherche,
        provenance, utm_source, utm_medium, utm_campaign,
        deal_id, offre, produit_id, titre, marque, ean, sku, categorie, categorie_origine, enseigne, enseigne_nom, source, origine,
        prix, prix_barre, remise_pct, prix_plus_bas, age_jours, date_fin, score, evenement)
     select $2, $3, $4::integer, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
            d.id, d.public_id, d.produit_id, d.titre, p.marque, p.ean, p.sku, d.categorie, coalesce(p.categorie_origine, d.rayon),
            e.slug, coalesce(e.nom, d.nom_vendeur),
            left(regexp_replace(lower(substring(d.lien from '^https?://([^/:?#]+)')), '^www[.]', ''), 100),
            case when d.submitter_id is null then 'collecte' else 'membre' end,
            d.prix_promo, d.prix_normal,
            case when d.prix_normal > d.prix_promo then round(100 * (d.prix_normal - d.prix_promo) / d.prix_normal, 1) end,
            -- mêmes seuils que l'historique de la fiche : 3 relevés sur 14 jours au moins, sinon inconnu
            (select case when count(*) >= 3 and max(r.jour) - min(r.jour) >= 14 then d.prix_promo <= min(r.prix) end
               from public.releves_prix r
              where r.produit_id = d.produit_id and not r.suspect and r.jour >= analytique.premier_jour_fiable()),
            public.jour_maroc() - (d.created_at at time zone 'UTC')::date, d.date_fin, d.score,
            (select string_agg(x.evenement || '-' || x.edition, ',' order by x.evenement, x.edition)
               from public.deal_evenements x
               join public.evenement_editions ed on ed.evenement = x.evenement and ed.edition = x.edition and ed.etat = 'ouverte'
              where x.deal_id = d.id)
       from public.deals d
       left join public.enseignes e on e.id = d.enseigne_id
       left join public.produits p on p.id = d.produit_id
      where d.public_id = $1 and d.statut in ('publie', 'expire') and d.supprime_le is null`,
    [
      c.offre,
      c.page,
      c.bouton,
      c.rang ?? null,
      c.langue,
      c.appareil,
      pays,
      connue(CATEGORIE_PAR_SLUG.get(c.filtres?.categorie ?? "") ?? c.filtres?.categorie, CATEGORIES),
      connue(c.filtres?.ville, VILLES),
      connue(c.filtres?.type, ["physique", "en_ligne"]),
      simple(c.filtres?.page, /^[a-z0-9-]{1,40}$/),
      simple(c.tri, /^[a-z-]{1,20}$/),
      rechercheGardee(c.recherche),
      simple(c.provenance?.toLowerCase(), /^[a-z0-9.-]{1,100}$/),
      campagne(c.utm?.source),
      campagne(c.utm?.medium),
      campagne(c.utm?.campaign),
    ]
  );
}

export async function enregistrerAffichages(vues: z.infer<typeof affichagesSchema>["vues"]): Promise<void> {
  const uniques = [...new Map(vues.map((v) => [`${v.page}|${v.offre}`, v])).values()];
  await query("select public.compter_affichages($1::text[], $2::text[])", [uniques.map((v) => v.page), uniques.map((v) => v.offre)]);
}

// --- requête commune ---------------------------------------------------------------------------------------------------
async function lireCorps(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body) return undefined;
  if (Number(request.headers.get("content-length") ?? 0) > CORPS_MAX) return undefined;
  const morceaux: Uint8Array[] = [];
  let taille = 0;
  const lecteur = request.body.getReader();
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    taille += value.byteLength;
    if (taille > CORPS_MAX) {
      await lecteur.cancel();
      return undefined;
    }
    morceaux.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(morceaux).toString("utf8"));
  } catch {
    return undefined;
  }
}

/**
 * Le site n'a que deux connexions à la base (packages/db/src/client.ts) : les mesures passent une par une et n'en occupent donc
 * jamais qu'une. Base lente ou table verrouillée : les pages gardent l'autre, et les mesures au-delà de la file sont perdues.
 */
export const FILE_MAX = 50;
let enFile = 0;
let derniere: Promise<unknown> = Promise.resolve();
function chacunSonTour(f: () => Promise<void>): Promise<void> {
  if (enFile >= FILE_MAX) return Promise.reject(Object.assign(new Error("file pleine"), { code: "FILE_PLEINE" }));
  enFile++;
  const tour = derniere.then(f).finally(() => enFile--);
  derniere = tour.catch(() => {});
  return tour;
}

let derniereErreur = 0;

/** Réponse 204 dans tous les cas ordinaires, exclusions comprises : le navigateur n'en fait rien. */
export function routeMesure<T>(
  quoi: keyof typeof LIMITE_PAR_MINUTE,
  schema: z.ZodType<T>,
  enregistrer: (donnees: T, request: Request) => Promise<void>
) {
  const vide = () => new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
  return async (request: Request): Promise<NextResponse> => {
    if (!memeOrigine(request)) return apiError("FORBIDDEN", "Accès refusé.");
    if (debitDepasse(quoi, request)) return apiError("RATE_LIMITED", "Trop de requêtes.");
    const lu = schema.safeParse(await lireCorps(request));
    if (!lu.success) return apiError("VALIDATION_ERROR", "Message de mesure invalide.");
    if (estRobot(request.headers.get("user-agent")) || estPrechargement(request)) return vide();
    try {
      await chacunSonTour(async () => {
        // Un compte n'est cherché que pour écarter l'administrateur ; il n'est ni gardé ni transmis.
        if (request.headers.get("cookie")?.includes(`${SESSION_COOKIE_NAME}=`) && (await getCurrentUser(request))?.isAdmin) return;
        await enregistrer(lu.data, request);
      });
      return vide();
    } catch (err) {
      // Une ligne par minute au plus, sans rien de la requête : seulement le code d'erreur.
      if (Date.now() - derniereErreur > MINUTE_MS) {
        derniereErreur = Date.now();
        console.error(`[mesures] ${quoi} non enregistrés : ${(err as { code?: string }).code ?? (err as Error).name}`);
      }
      return new NextResponse(null, { status: 503, headers: { "cache-control": "no-store" } });
    }
  };
}
