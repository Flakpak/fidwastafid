import { NextResponse } from "next/server";
import sharp from "sharp";
import type { PoolClient } from "pg";
import {
  appliquerVerifications,
  chargerCandidats,
  chargerEnLigne,
  ecrireEtatSourceRetiree,
  enregistrerReleves,
  enregistrerRun,
  etapeExpirerAutoDraft,
  etapeExpirerPublies,
  etapePublierAuto,
  lireAutres,
  lireBilanRun,
  lireDerniersRuns,
  lireEtatSourceRetiree,
  lireLignesDuJour,
  lireSources,
  relevesVerification,
} from "@fidwastafid/ingestion";
import { sha256Hex } from "@fidwastafid/ingestion/lib/signature.mjs";
import { sniffImageMime } from "@fidwastafid/schemas";
import { apiError } from "../errors.js";
import { uploadDealImage } from "../dealImage.js";
import { poolIngestion } from "./config.js";
import { deposer, lireDepot, type LigneDepot, type ResultatStocke } from "./depots.js";
import { depotSchema, descriptionSchema, echecSchema, etapeVideSchema, publierAutoSchema, runSchema, sourceRetireeSchema, verificationsSchema } from "./schemas.js";
import { lireJson, runDepuisChemin, type Appel } from "./routeur.js";

export async function avecClient<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await poolIngestion().connect();
  try {
    return await fn(c);
  } finally {
    c.release();
  }
}

const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: { "Cache-Control": "no-store" } });
const run400 = () => apiError("VALIDATION_ERROR", "Identifiant de run invalide.");

/** Représentation publique d'un dépôt : état, bilan identique au RESUME_JSON, lignes de résumé, effets attendus. */
export function presenterDepot(d: LigneDepot) {
  const b: ResultatStocke | null = d.bilan;
  return {
    id: d.public_id,
    run: Number(d.run),
    source: d.source,
    etat: d.etat,
    motif: d.motif,
    debut: d.debut,
    fin: d.fin,
    bilan: b?.resume ?? null,
    resume_json: b?.resume_json ?? null,
    lignes_resume: b ? Object.values(b.lignes_resume) : [],
    // Clés et ordre d'émission ; place réservée (null) pour la ligne des images, calculée par la collecte.
    lignes_resume_ordre: b ? (b.lignes_resume_ordre ?? Object.entries(b.lignes_resume)) : [],
    images_attendues: b?.images_attendues ?? [],
    descriptions_attendues: b?.descriptions_attendues ?? [],
  };
}

// ───────────── runs ─────────────
export async function ouvrirRun({ corps }: Appel<Record<string, never>>) {
  const v = lireJson(corps, runSchema);
  if (!v.ok) return v.reponse;
  const { rows } = await poolIngestion().query("select public_id, source, etat from ingestion_depots where run = $1 order by id", [v.data.run_id]);
  const { rows: j } = await poolIngestion().query<{ jour: string }>("select public.jour_maroc()::text as jour");
  return json({ run_id: v.data.run_id, jour: j[0]?.jour, depots: rows }, 201);
}

export async function runsJour() {
  return json(await avecClient(async (c) => ({ jour: (await c.query<{ jour: string }>("select public.jour_maroc()::text as jour")).rows[0]?.jour, lignes: await lireLignesDuJour(c) })));
}

export async function bilanRun({ params }: Appel<{ run: string }>) {
  const run = runDepuisChemin(params.run);
  if (run === null) return run400();
  return json(
    await avecClient(async (c) => ({
      run_id: run,
      lignes: await lireBilanRun(c, run),
      depots: (await c.query("select public_id as id, source, etat, motif from ingestion_depots where run = $1 order by id", [run])).rows,
    }))
  );
}

// ───────────── dépôts ─────────────
export async function deposerSource({ params, corps }: Appel<{ run: string }>) {
  const run = runDepuisChemin(params.run);
  if (run === null) return run400();
  const v = lireJson(corps, depotSchema);
  if (!v.ok) return v.reponse;
  const accueil = await deposer(
    { source: v.data.source, run, archive: v.data.archive, trace: v.data.trace, imagesActives: v.data.images_actives, octets: corps.length },
    sha256Hex(corps)
  );
  if ("conflit" in accueil) return apiError("CONFLICT", "Un dépôt différent existe déjà pour ce run et cette source.");
  return json({ id: accueil.depot.public_id, etat: accueil.depot.etat, run, source: v.data.source, statut: accueil.statut }, 202);
}

export async function lireEtatDepot({ params }: Appel<{ id: string }>) {
  if (!/^dep[2-9a-km-np-z]{16}$/.test(params.id)) return apiError("NOT_FOUND", "Dépôt introuvable.");
  const d = await lireDepot(params.id);
  if (!d) return apiError("NOT_FOUND", "Dépôt introuvable.");
  return json(presenterDepot(d));
}

export async function enregistrerEchec({ params, corps }: Appel<{ run: string }>) {
  const run = runDepuisChemin(params.run);
  if (run === null) return run400();
  const v = lireJson(corps, echecSchema);
  if (!v.ok) return v.reponse;
  const empreinte = sha256Hex(corps);
  return await avecClient(async (c) => {
    await c.query("begin");
    try {
      const ins = await c.query(
        `insert into ingestion_depots (public_id, run, source, empreinte_corps, etat, debut, fin, bilan)
         values ($1, $2, $3, $4, 'termine', now(), now(), $5::jsonb) on conflict (run, source) do nothing returning public_id`,
        [
          "dep" + sha256Hex(`${run}/${v.data.source}`).slice(0, 16).replace(/[01lo]/g, "2"),
          run,
          v.data.source,
          empreinte,
          JSON.stringify({ resume: { source: v.data.source, cause: v.data.cause, extraits: 0, retenus: 0, inseres: 0, doublons: 0 }, lignes_resume: {}, images_attendues: [], descriptions_attendues: [] }),
        ]
      );
      if (ins.rowCount === 0) {
        await c.query("rollback");
        const { rows } = await c.query<{ empreinte_corps: string }>("select empreinte_corps from ingestion_depots where run = $1 and source = $2", [run, v.data.source]);
        if (rows[0]?.empreinte_corps !== empreinte) return apiError("CONFLICT", "Un dépôt différent existe déjà pour ce run et cette source.");
        return json({ source: v.data.source, cause: v.data.cause, rejeu: true });
      }
      await enregistrerRun(c, { source: v.data.source, runId: run, cause: v.data.cause, extraits: 0, retenus: 0, inseres: 0, doublons: 0 });
      await c.query("commit");
      return json({ source: v.data.source, cause: v.data.cause, rejeu: false }, 201);
    } catch (err) {
      await c.query("rollback").catch(() => {});
      throw err;
    }
  });
}

// ───────────── étapes ─────────────
export async function lancerEtape({ params, corps }: Appel<{ run: string; etape: string }>) {
  const run = runDepuisChemin(params.run);
  if (run === null) return run400();
  if (params.etape === "publier-auto") {
    // Équivalent d'AUTO_PUBLICATION=on : l'appel doit porter l'activation explicite.
    const v = lireJson(corps, publierAutoSchema);
    if (!v.ok) return apiError("VALIDATION_ERROR", "Publication automatique : activation explicite absente.");
    const r = await avecClient((c) => etapePublierAuto(c));
    const programmes = r.decisions.filter((d) => (d as { programme?: boolean }).programme).length;
    const parVague: Record<string, number> = {};
    for (const d of r.decisions as { programme?: boolean; vague?: number | string }[]) if (d.programme) parVague[String(d.vague)] = (parVague[String(d.vague)] ?? 0) + 1;
    return json({ etape: "publier-auto", total: r.decisions.length, programmes, par_vague: parVague, resume: r.resume });
  }
  if (params.etape === "expirer-publies" || params.etape === "expirer-auto-draft") {
    const v = lireJson(corps.length === 0 ? Buffer.from("{}") : corps, etapeVideSchema);
    if (!v.ok) return v.reponse;
    if (params.etape === "expirer-publies") return json({ etape: params.etape, ...(await avecClient((c) => etapeExpirerPublies(c))) });
    return json({ etape: params.etape, ...(await avecClient((c) => etapeExpirerAutoDraft(c))) });
  }
  return apiError("NOT_FOUND", "Étape inconnue.");
}

// ───────────── images et descriptions ─────────────
const TAILLE_MAX_COTE = 1200;

async function attendu(run: number, publicId: string, liste: "images_attendues" | "descriptions_attendues") {
  const { rows } = await poolIngestion().query<{ e: Record<string, string> }>(
    `select e from ingestion_depots d, jsonb_array_elements(d.bilan->'${liste}') e
      where d.run = $1 and d.etat = 'termine' and e->>'public_id' = $2 limit 1`,
    [run, publicId]
  );
  return rows[0]?.e ?? null;
}

export async function deposerImage({ request, params, corps }: Appel<{ publicId: string }>) {
  const run = runDepuisChemin(new URL(request.url).searchParams.get("run") ?? "");
  if (run === null) return run400();
  const entree = await attendu(run, params.publicId, "images_attendues");
  if (!entree) return apiError("FORBIDDEN", "Image non attendue pour ce deal dans ce run.");
  if (sniffImageMime(corps) !== "image/webp") return apiError("VALIDATION_ERROR", "WebP attendu (premiers octets).");
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(corps).metadata();
  } catch {
    return apiError("VALIDATION_ERROR", "Image illisible.");
  }
  if (meta.format !== "webp" || !(meta.width && meta.height) || meta.width > TAILLE_MAX_COTE || meta.height > TAILLE_MAX_COTE) {
    return apiError("VALIDATION_ERROR", `Dimensions invalides (WebP, ${TAILLE_MAX_COTE} px au plus par côté).`);
  }
  const imageKey = `deals/${params.publicId}.webp`;
  await uploadDealImage(imageKey, corps);
  await poolIngestion().query("update deals set image_key = $1, image_source = $2 where public_id = $3", [imageKey, entree.photo_url ?? null, params.publicId]);
  return json({ public_id: params.publicId, image_key: imageKey, largeur: meta.width, hauteur: meta.height });
}

export async function deposerDescription({ request, params, corps }: Appel<{ publicId: string }>) {
  const run = runDepuisChemin(new URL(request.url).searchParams.get("run") ?? "");
  if (run === null) return run400();
  const entree = await attendu(run, params.publicId, "descriptions_attendues");
  if (!entree) return apiError("FORBIDDEN", "Description non attendue pour ce deal dans ce run.");
  const v = lireJson(corps, descriptionSchema);
  if (!v.ok) return v.reponse;
  await poolIngestion().query("update deals set description = $1 where public_id = $2", [v.data.description, params.publicId]);
  return json({ public_id: params.publicId });
}

// ───────────── vérification des disparus ─────────────
export async function candidatsVerification({ request }: Appel<Record<string, never>>) {
  // SRC-6 : offres déjà en ligne d'une source, pour que son collecteur ne relise que les nouvelles.
  const source = new URL(request.url).searchParams.get("en_ligne");
  if (source !== null) {
    if (!SOURCE_RE.test(source)) return apiError("VALIDATION_ERROR", "Source invalide.");
    return json({ source, en_ligne: await avecClient((c) => chargerEnLigne(c, source)) });
  }
  const s = await avecClient((c) => chargerCandidats(c));
  return json({
    candidats: s.candidats,
    total_candidats: s.totalCandidats,
    au_dela: s.auDela,
    non_verifiables: s.nonVerifiables,
    actifs: Object.fromEntries(s.actifs),
    temoins: Object.fromEntries(s.temoins),
  });
}

export async function appliquerDecisions({ corps }: Appel<Record<string, never>>) {
  const v = lireJson(corps, verificationsSchema);
  if (!v.ok) return v.reponse;
  const verifications = v.data.verifications as unknown as Record<string, unknown>[];
  return await avecClient(async (c) => {
    await c.query("begin");
    let bilan;
    try {
      bilan = await appliquerVerifications(c, verifications);
      await c.query("commit");
    } catch (err) {
      await c.query("rollback").catch(() => {});
      throw err;
    }
    // Historique des prix (lot SEO-5a) : jamais bloquant ; l'échec est rendu à la collecte, qui le signale.
    const releves: Record<string, unknown> = {};
    const echecs: Record<string, string> = {};
    for (const [source, lot] of relevesVerification(verifications)) {
      try {
        const r = (await enregistrerReleves(c, { source, enseigneId: lot.enseigneId, releves: lot.releves, sourceReleve: "verification" })) as { bilan: unknown };
        releves[source] = r.bilan;
      } catch (err) {
        echecs[source] = (err instanceof Error ? err.message : String(err)).slice(0, 300);
      }
    }
    return json({ ...bilan, verifications: verifications.length, releves, releves_en_echec: echecs });
  });
}

// ───────────── sources retirées, séries, « Autre » ─────────────
const SOURCE_RE = /^[a-z0-9-]{2,60}$/;

export async function lireSourceRetiree({ params }: Appel<{ source: string }>) {
  if (!SOURCE_RE.test(params.source)) return apiError("VALIDATION_ERROR", "Source invalide.");
  return json({ source: params.source, etat: await avecClient((c) => lireEtatSourceRetiree(c, params.source)) });
}

export async function ecrireSourceRetiree({ params, corps }: Appel<{ source: string }>) {
  if (!SOURCE_RE.test(params.source)) return apiError("VALIDATION_ERROR", "Source invalide.");
  const v = lireJson(corps, sourceRetireeSchema);
  if (!v.ok) return v.reponse;
  await avecClient((c) => ecrireEtatSourceRetiree(c, params.source, { accessible: v.data.accessible, detail: v.data.detail ?? null }));
  return json({ source: params.source, accessible: v.data.accessible });
}

export async function series({ request }: Appel<Record<string, never>>) {
  const l = Number(new URL(request.url).searchParams.get("limite") ?? "25");
  const limite = Number.isInteger(l) && l >= 1 && l <= 50 ? l : 25;
  return json(
    await avecClient(async (c) => {
      const sources = await lireSources(c);
      const runs: Record<string, { run_id: string; cause: string }[]> = {};
      for (const s of sources) runs[s] = await lireDerniersRuns(c, s, limite);
      return { sources, runs };
    })
  );
}

export async function autres() {
  return json({ lignes: await avecClient((c) => lireAutres(c)) });
}
