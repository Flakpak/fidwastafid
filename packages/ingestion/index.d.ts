// Types minimaux de @fidwastafid/ingestion (index.mjs), pour apps/web (TypeScript).
import type { Pool, PoolClient, Client } from "pg";

type Cl = Pool | PoolClient | Client;

export interface BilanDepot {
  source: string;
  cause: string;
  crawlDelayS: number | null;
  extraits: number;
  retenus: number;
  inseres: number;
  doublons: number;
  reportesPlafond: number;
  reportesDisjoncteur: number;
  [cle: string]: unknown;
}
export interface Budget {
  bilan: { reportesPlafond: number; reportesDisjoncteur: number };
  pris: () => number;
  prendre: () => boolean;
  lignes: (source: string) => Record<string, string>;
}
export interface Effets {
  image?: (photoUrl: string, publicId: string, options?: { rattrapee?: boolean }) => Promise<{ statut: string; motif?: string }>;
  description?: (lien: string, publicId: string) => Promise<{ texte?: string | null; differee?: true }>;
  bilanImages?: () => { traitees: number; petites: number; refus: Record<string, number>; echecs: Record<string, number> };
  images?: Map<string, { public_id: string; photo_url: string; rattrapee?: true }>;
  descriptions?: Map<string, { public_id: string; lien: string }>;
}
export interface ResultatDepot {
  bilan: BilanDepot;
  budgetPris: number;
  enseigne: string;
  /** Offres en ligne dont l'expiration a été bloquée (> 25 %) : vérifiées le même jour (amendement 81). */
  offresBloquees: string[];
  imagesAttendues: { public_id: string; photo_url: string; rattrapee?: true }[];
  descriptionsAttendues: { public_id: string; lien: string }[];
}
export interface Trace {
  lus: number;
  plafondAtteint: boolean;
  interrompu: boolean;
  enseigne: string;
  releves: Record<string, unknown>[];
  partielCrawlDelay?: boolean;
  crawlDelayS?: number | null;
  /** Signaux d'événement lus chez l'enseigne (amendement 63) ; contrôlé par validerEvenements, jamais bloquant. */
  evenements?: unknown;
}

export function traiterDepot(
  client: Cl,
  p: {
    source: string;
    runId: number;
    archive: Record<string, unknown>[];
    trace: Trace;
    budget: Budget | ((p: { actifs: number; enseigne: string }) => Budget);
    effets: Effets;
    purgerEcartes?: boolean;
    uneSeuleLigneParRunEtSource?: boolean;
    erreursBloquantes?: boolean;
    jourEvenements?: string | null;
    noter?: (lignes: Record<string, string>) => void;
    journal?: (ligne: string) => void;
  }
): Promise<ResultatDepot>;
export function creerEffetsApi(options?: { imagesActives?: boolean }): Effets;
export function generatePublicId(): string;
export function normaliser(s: string | null | undefined): string;

export const PLAFOND_ENSEIGNE: number;
export const DISJONCTEUR: number;
export const SEUIL_INFORMATION: number;
export const SEUIL_ANOMALIE: number;
export function creerBudget(p: { enseigne: string; actifs: number; dossier?: string | null; compteurs?: { total: number; enseignes: Record<string, number> } | null }): Budget;
export function compterActifs(client: Cl): Promise<number>;

export function etapeExpirerPublies(client: Cl): Promise<{ instant: string; jour: string; expires: string[] }>;
export function etapePublierAuto(client: Cl): Promise<{ decisions: Record<string, unknown>[]; resume: Record<string, unknown>[] }>;
export function etapeExpirerAutoDraft(client: Cl): Promise<{ expires: number; seuilJours: number }>;

export function lireLignesDuJour(client: Cl): Promise<{ run_id: string; source: string; cause: string; interrompu: boolean | null }[]>;
export function lireBilanRun(client: Cl, runId: number | string): Promise<Record<string, unknown>[]>;
export function lireSources(client: Cl): Promise<string[]>;
export function lireDerniersRuns(client: Cl, source: string, limite: number): Promise<{ run_id: string; cause: string }[]>;
export function lireAutres(client: Cl): Promise<{ source: string; rayon: string | null }[]>;
export function lireEtatSourceRetiree(client: Cl, source: string): Promise<{ accessible: boolean } | null>;
export function ecrireEtatSourceRetiree(client: Cl, source: string, etat: { accessible: boolean; detail: string | null }): Promise<void>;

export function chargerCandidats(client: Cl): Promise<{
  candidats: Record<string, unknown>[];
  totalCandidats: number;
  /** Candidats au-delà du plafond, par source. */
  auDela: Record<string, number>;
  /** Expirations bloquées ce jour dont la fiche ne peut pas être ouverte (sans lien, source sans règle), par source. */
  nonVerifiables: Record<string, number>;
  actifs: Map<string, number>;
  temoins: Map<string, Record<string, unknown>[]>;
}>;
/** Offres d'une source déjà en base et encore valables : [lien, prix]. */
export function chargerEnLigne(client: Cl, source: string): Promise<[string, number][]>;
export function appliquerVerifications(client: Cl, verifications: Record<string, unknown>[]): Promise<{ expirations: number; misesAJour: number; revus: number }>;
export function relevesVerification(verifications: Record<string, unknown>[]): Map<string, { enseigneId: number; releves: Record<string, unknown>[] }>;
export const HOTES_VERIFIABLES: Record<string, string>;
export const MOTIFS_VERIFICATION: string[];

export function enregistrerRun(client: Cl, run: Record<string, unknown>): Promise<void>;
export function classifierCause(p: { retenus: number; inseres: number; partielCrawlDelay?: boolean }): string;
export function sourceCanonique(source: string): string;
export function enregistrerReleves(client: Cl, p: Record<string, unknown>): Promise<unknown>;

// Réponse JSON de l'API : lue champ par champ par les essais, la forme exacte dépend de la route.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JsonReponse = Record<string, any>;

export function creerClientIngestion(config: { base: string; jeton: string; cle: string; fetch?: typeof fetch; maintenantS?: () => number }): {
  appeler(
    methode: string,
    chemin: string,
    corps?: Buffer | string | object | null,
    options?: { contentType?: string; entetes?: Record<string, string> }
  ): Promise<{ status: number; json: JsonReponse | null; texte: string }>;
};
export function signer(cle: string, p: { methode: string; chemin: string; horodatage: string; nonce: string; corps: Buffer }): string;
export function sha256Hex(octets: Buffer | string): string;
export function empreinteJeton(jeton: string): string;
export const TOLERANCE_HORLOGE_S: number;
