import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { creerBudget, creerEffetsApi, traiterDepot, type BilanDepot, type Trace } from "@fidwastafid/ingestion";
import { DELAI_INTERROMPU_MINUTES, poolIngestion } from "./config.js";

/**
 * Dépôts : une source entière d'un run, traitée de façon ASYNCHRONE (Cloudflare coupe à 100 s).
 * POST répond 202 avec l'identifiant ; l'état se lit par GET /depots/{id}.
 * Un seul dépôt traité à la fois (verrou consultatif PostgreSQL), dans l'ordre d'arrivée.
 * Le corps n'est jamais stocké : il vit en mémoire jusqu'au traitement ; un dépôt interrompu
 * (redémarrage) passe à « echoue » et se rejoue en redéposant le même corps.
 */

const CLE_VERROU = 7_301_001; // verrou consultatif : un traitement de dépôt à la fois

const ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";
const idPublic = () => "dep" + Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export type Charge = { source: string; run: number; archive: Record<string, unknown>[]; trace: Trace; imagesActives: boolean };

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
  lignes_resume: Record<string, string>;
  images_attendues: { public_id: string; photo_url: string }[];
  descriptions_attendues: { public_id: string; lien: string }[];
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
        and coalesce(debut, cree_le) < now() - make_interval(mins => $1)`,
    [DELAI_INTERROMPU_MINUTES]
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
  const pool = poolIngestion();
  const verrou = await pool.connect();
  try {
    const { rows } = await verrou.query<{ ok: boolean }>("select pg_try_advisory_lock($1) as ok", [CLE_VERROU]);
    if (!rows[0]?.ok) return; // un autre processus traite : il videra la file
    try {
      for (;;) {
        const prochain = [...file.keys()][0];
        if (!prochain) break;
        const charge = file.get(prochain) as Charge;
        file.delete(prochain);
        await traiterUn(prochain, charge);
      }
    } finally {
      await verrou.query("select pg_advisory_unlock($1)", [CLE_VERROU]);
    }
  } finally {
    verrou.release();
    enCours = false;
  }
  if (file.size > 0) declencher(); // un dépôt est arrivé pendant la libération du verrou
}

/** Budget du run cumulé : places déjà prises par les dépôts terminés du même run (par enseigne et au total). */
async function compteursDuRun(run: number): Promise<{ total: number; enseignes: Record<string, number> }> {
  const { rows } = await poolIngestion().query<{ enseigne: string; pris: number }>(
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
  const pris = await pool.query("update ingestion_depots set etat = 'en_cours', debut = now() where public_id = $1 and etat = 'recu'", [publicId]);
  if (pris.rowCount === 0) return;
  let client: PoolClient | null = null;
  try {
    client = await pool.connect();
    const effets = creerEffetsApi({ imagesActives: charge.imagesActives });
    const lignes: Record<string, string> = {};
    const compteurs = await compteursDuRun(charge.run);
    const resultat = await traiterDepot(client, {
      source: charge.source,
      runId: charge.run,
      archive: charge.archive,
      trace: charge.trace,
      budget: ({ actifs, enseigne }) => creerBudget({ enseigne, actifs, compteurs }),
      effets,
      uneSeuleLigneParRunEtSource: true,
      purgerEcartes: false, // aucun DELETE pour ce rôle : purge à 30 jours reprise par DATA-4b
      noter: (l) => Object.assign(lignes, l),
      journal: () => {},
    });
    const stocke: ResultatStocke = {
      resume: resultat.bilan,
      lignes_resume: lignes,
      images_attendues: resultat.imagesAttendues,
      descriptions_attendues: resultat.descriptionsAttendues,
      budget: { enseigne: resultat.enseigne, pris: resultat.budgetPris },
      images_actives: charge.imagesActives,
    };
    await pool.query("update ingestion_depots set etat = 'termine', fin = now(), bilan = $2::jsonb, motif = null where public_id = $1", [publicId, JSON.stringify(stocke)]);
  } catch (err) {
    const motif = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    console.error(`[ingestion] dépôt ${publicId} (${charge.source}) en échec : ${motif}`);
    await pool.query("update ingestion_depots set etat = 'echoue', fin = now(), motif = $2 where public_id = $1", [publicId, motif]);
  } finally {
    client?.release();
  }
}
