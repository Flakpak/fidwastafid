import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { creerBudget, creerEffetsApi, traiterDepot, type BilanDepot, type Trace } from "@fidwastafid/ingestion";
import { ATTENTE_VERROU_MS, DELAI_INTERROMPU_MINUTES, LIMITES, MAX_ELEMENTS, poolIngestion, SEUIL_ALERTE_LIMITE } from "./config.js";

/**
 * Dépôts : une source entière d'un run, traitée de façon ASYNCHRONE (Cloudflare coupe à 100 s).
 * POST répond 202 avec l'identifiant ; l'état se lit par GET /depots/{id}.
 * Un seul dépôt traité à la fois, dans l'ordre d'arrivée : tout le traitement d'un dépôt tient dans UNE transaction
 * (verrou consultatif de transaction, compteurs du run, insertions, bilan, état « termine »). Une erreur annule
 * tout : aucune ligne n'est écrite, le dépôt passe à « echoue » avec son motif, et le rejeu repart de zéro.
 * Le corps n'est jamais stocké : il vit en mémoire jusqu'au traitement ; un dépôt interrompu
 * (redémarrage) passe à « echoue » et se rejoue en redéposant le même corps.
 */

const CLE_VERROU = 7_301_001; // verrou consultatif : un traitement de dépôt à la fois

const ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";
const idPublic = () => "dep" + Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export type Charge = { source: string; run: number; archive: Record<string, unknown>[]; trace: Trace; imagesActives: boolean; octets: number };

/** Dépôts dont la transaction est en cours dans ce processus : jamais marqués « interrompus ». */
const enTraitement = new Set<string>();

/** Ligne de résumé quand un dépôt dépasse 80 % d'une limite (éléments ou octets) : signalée avant d'être atteinte. */
export function alerteLimites(source: string, c: { archive: number; releves: number; octets: number }): string | null {
  const parts: string[] = [];
  const pct = (v: number, max: number) => Math.round((100 * v) / max);
  if (c.archive > SEUIL_ALERTE_LIMITE * MAX_ELEMENTS.archive) parts.push(`archive ${c.archive} / ${MAX_ELEMENTS.archive} éléments (${pct(c.archive, MAX_ELEMENTS.archive)} %)`);
  if (c.releves > SEUIL_ALERTE_LIMITE * MAX_ELEMENTS.releves) parts.push(`relevés ${c.releves} / ${MAX_ELEMENTS.releves} (${pct(c.releves, MAX_ELEMENTS.releves)} %)`);
  if (c.octets > SEUIL_ALERTE_LIMITE * LIMITES.depot) parts.push(`corps ${c.octets} / ${LIMITES.depot} octets (${pct(c.octets, LIMITES.depot)} %)`);
  return parts.length ? `⚠️ Dépôt ${source} proche d'une limite de l'API : ${parts.join(" ; ")}. Relever la limite avant qu'elle ne refuse la source.` : null;
}

/** File en mémoire, dans l'ordre d'arrivée. */
const file = new Map<string, Charge>();
let enCours = false;

export type LigneDepot = {
  id: string;
  public_id: string;
  run: string;
  source: string;
  empreinte_corps: string;
  etat: "recu" | "en_cours" | "termine" | "echoue";
  motif: string | null;
  bilan: ResultatStocke | null;
  debut: string | null;
  fin: string | null;
  cree_le: string;
};

export type ResultatStocke = {
  resume: BilanDepot;
  /** RESUME_JSON tel que le mode direct l'écrit : JSONB ne garde pas l'ordre des clés, la chaîne si. */
  resume_json?: string;
  lignes_resume: Record<string, string>;
  /** Lignes dans l'ordre d'émission (JSONB ne garde pas l'ordre des clés) ; null = place réservée, texte à calculer par la collecte. */
  lignes_resume_ordre?: [string, string | null][];
  images_attendues: { public_id: string; photo_url: string; rattrapee?: true }[];
  descriptions_attendues: { public_id: string; lien: string }[];
  /** Offres en ligne dont l'expiration a été bloquée (amendement 81). Absent des dépôts plus anciens. */
  offres_bloquees?: string[];
  budget: { enseigne: string; pris: number };
  images_actives: boolean;
};

const COLONNES = "id::text, public_id, run::text, source, empreinte_corps, etat, motif, bilan, debut::text, fin::text, cree_le::text";

/** Interrompus : « recu » ou « en_cours » depuis plus de 15 minutes (redémarrage…) → « echoue », rejouables. */
export async function marquerInterrompus(): Promise<number> {
  const r = await poolIngestion().query(
    `update ingestion_depots
        set etat = 'echoue', fin = now(), motif = 'interrompu : ' || etat || ' depuis plus de ' || $1::int || ' minutes (redémarrage probable), à rejouer'
      where etat in ('recu', 'en_cours')
        and coalesce(debut, cree_le) < now() - make_interval(mins => $1)
        and not (public_id = any($2::text[]))`, // jamais un dépôt dont la transaction est encore en cours ici
    [DELAI_INTERROMPU_MINUTES, [...enTraitement]]
  );
  return r.rowCount ?? 0;
}

export type Accueil = { depot: LigneDepot; statut: "cree" | "existant" | "relance" } | { conflit: true };

/** Ouvre ou retrouve le dépôt (run, source). Même corps → l'existant (relancé s'il avait échoué) ; corps différent → conflit. */
export async function deposer(charge: Charge, empreinte: string): Promise<Accueil> {
  const pool = poolIngestion();
  await marquerInterrompus();
  const cree = await pool.query<LigneDepot>(
    `insert into ingestion_depots (public_id, run, source, empreinte_corps) values ($1, $2, $3, $4)
     on conflict (run, source) do nothing returning ${COLONNES}`,
    [idPublic(), charge.run, charge.source, empreinte]
  );
  if (cree.rows[0]) {
    file.set(cree.rows[0].public_id, charge);
    declencher();
    return { depot: cree.rows[0], statut: "cree" };
  }
  const { rows } = await pool.query<LigneDepot>(`select ${COLONNES} from ingestion_depots where run = $1 and source = $2`, [charge.run, charge.source]);
  const existant = rows[0];
  if (!existant) throw new Error("dépôt introuvable après conflit");
  if (existant.empreinte_corps !== empreinte) return { conflit: true };
  if (existant.etat === "echoue") {
    const maj = await pool.query<LigneDepot>(
      `update ingestion_depots set etat = 'recu', motif = null, bilan = null, debut = null, fin = null, cree_le = now()
        where id = $1 and etat = 'echoue' returning ${COLONNES}`,
      [existant.id]
    );
    if (maj.rows[0]) {
      file.set(maj.rows[0].public_id, charge);
      declencher();
      return { depot: maj.rows[0], statut: "relance" };
    }
  }
  return { depot: existant, statut: "existant" };
}

export async function lireDepot(publicId: string): Promise<LigneDepot | null> {
  await marquerInterrompus();
  const { rows } = await poolIngestion().query<LigneDepot>(`select ${COLONNES} from ingestion_depots where public_id = $1`, [publicId]);
  return rows[0] ?? null;
}

/** Lance le traitement sans attendre (la réponse HTTP part avant). */
export function declencher(): void {
  void traiterFile().catch((err) => console.error("[ingestion] file de dépôts :", err instanceof Error ? err.message : err));
}

/** Attente de la fin de la file (essais). */
export async function attendreFile(delaiMs = 120_000): Promise<void> {
  const fin = Date.now() + delaiMs;
  while ((enCours || file.size > 0) && Date.now() < fin) await new Promise((r) => setTimeout(r, 50));
}

async function traiterFile(): Promise<void> {
  if (enCours) return;
  enCours = true;
  try {
    for (;;) {
      const prochain = [...file.keys()][0];
      if (!prochain) break;
      const charge = file.get(prochain) as Charge;
      file.delete(prochain);
      await traiterUn(prochain, charge);
    }
  } finally {
    enCours = false;
  }
  if (file.size > 0) declencher(); // un dépôt est arrivé pendant la fin de la boucle
}

/** Budget du run cumulé : places déjà prises par les dépôts terminés du même run (par enseigne et au total). */
async function compteursDuRun(client: PoolClient, run: number): Promise<{ total: number; enseignes: Record<string, number> }> {
  const { rows } = await client.query<{ enseigne: string; pris: number }>(
    `select bilan->'budget'->>'enseigne' as enseigne, sum((bilan->'budget'->>'pris')::int)::int as pris
       from ingestion_depots where run = $1 and etat = 'termine' and bilan ? 'budget' group by 1`,
    [run]
  );
  const enseignes: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    enseignes[r.enseigne] = r.pris;
    total += r.pris;
  }
  return { total, enseignes };
}

async function traiterUn(publicId: string, charge: Charge): Promise<void> {
  const pool = poolIngestion();
  // « en_cours » est validé AVANT la transaction : l'état reste visible pendant le traitement.
  const pris = await pool.query("update ingestion_depots set etat = 'en_cours', debut = now() where public_id = $1 and etat = 'recu'", [publicId]);
  if (pris.rowCount === 0) return;
  enTraitement.add(publicId);
  let client: PoolClient | null = null;
  try {
    client = await pool.connect();
    await client.query("begin");
    // Attente du verrou bornée à 5 minutes (lock_timeout) ; délai par défaut rétabli une fois le verrou obtenu.
    await client.query(`set local lock_timeout = ${Math.round(ATTENTE_VERROU_MS)}`);
    try {
      await client.query("select pg_advisory_xact_lock($1)", [CLE_VERROU]);
    } catch (err) {
      if ((err as { code?: string }).code === "55P03") throw new Error(`verrou de traitement occupé depuis plus de ${Math.round(ATTENTE_VERROU_MS / 60000)} minutes : dépôt à rejouer`);
      throw err;
    }
    await client.query("set local lock_timeout = default");

    const effets = creerEffetsApi({ imagesActives: charge.imagesActives });
    const lignes = new Map<string, string | null>(); // ordre d'émission conservé, comme l'objet du pipeline
    const compteurs = await compteursDuRun(client, charge.run);
    const resultat = await traiterDepot(client, {
      source: charge.source,
      runId: charge.run,
      archive: charge.archive,
      trace: charge.trace,
      budget: ({ actifs, enseigne }) => creerBudget({ enseigne, actifs, compteurs }),
      effets,
      uneSeuleLigneParRunEtSource: true,
      purgerEcartes: false, // aucun DELETE pour ce rôle : purge à 30 jours reprise par DATA-4b
      erreursBloquantes: true, // en transaction, une erreur SQL fait échouer tout le dépôt avec son motif d'origine
      noter: (l) => {
        for (const [cle, texte] of Object.entries(l)) lignes.set(cle, texte);
      },
      journal: () => {},
    });
    const alerte = alerteLimites(charge.source, { archive: charge.archive.length, releves: charge.trace.releves.length, octets: charge.octets });
    if (alerte) lignes.set(`limites-${charge.source}`, alerte);
    const stocke: ResultatStocke = {
      resume: resultat.bilan,
      resume_json: JSON.stringify(resultat.bilan),
      lignes_resume: Object.fromEntries([...lignes].filter(([, t]) => t !== null)) as Record<string, string>,
      lignes_resume_ordre: [...lignes],
      images_attendues: resultat.imagesAttendues,
      descriptions_attendues: resultat.descriptionsAttendues,
      offres_bloquees: resultat.offresBloquees, // lues par la vérification du même jour (amendement 81)
      budget: { enseigne: resultat.enseigne, pris: resultat.budgetPris },
      images_actives: charge.imagesActives,
    };
    // Garde : si le dépôt a été marqué autrement entre-temps, rien n'est validé (jamais « echoue » et validé à la fois).
    const fini = await client.query(
      "update ingestion_depots set etat = 'termine', fin = now(), bilan = $2::jsonb, motif = null where public_id = $1 and etat = 'en_cours'",
      [publicId, JSON.stringify(stocke)]
    );
    if (fini.rowCount !== 1) throw new Error("état du dépôt modifié pendant le traitement : annulé");
    await client.query("commit");
  } catch (err) {
    const motif = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    console.error(`[ingestion] dépôt ${publicId} (${charge.source}) en échec : ${motif}`);
    if (client) await client.query("rollback").catch(() => {});
    // État « echoue » dans une requête à part, une fois la transaction annulée.
    await pool.query("update ingestion_depots set etat = 'echoue', fin = now(), motif = $2 where public_id = $1 and etat = 'en_cours'", [publicId, motif]);
  } finally {
    enTraitement.delete(publicId);
    client?.release();
  }
}
