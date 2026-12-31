// Types du client HTTP unique du robot (client.mjs), pour apps/web (TypeScript).

export const USER_AGENT: "FidwastafidBot/1.0 (+https://fidwastafid.com/robot)";
export const DELAI_ROBOTS_MS: number;
export const DELAI_MIN_PAR_HOTE_MS: number;
export const REESSAIS_MAX: number;
export const ATTENTE_SANS_RETRY_AFTER_MS: number;
export const ROBOTS_VALABLE_MS: number;
/** Total des attentes demandées par les sites (429, 503) pour toute la collecte. */
export const PLAFOND_ATTENTES_MS: number;
export const RAISON_ABANDON: string;
export const JETON_ROBOT: string;
export const BUDGET_SOURCE_MS: number;
/** Délai de connexion laissé à chaque adresse d'un site, posé pour tout le processus au chargement du client. */
export const DELAI_PAR_ADRESSE_MS: number;
/** Attente avant la seconde tentative d'un robots.txt sans réponse, et son plafond par job (76ᵉ amendement). */
export const ATTENTE_ROBOTS_MS: number;
export const PLAFOND_ATTENTES_ROBOTS_MS: number;
/** Crawl-delay (s) du groupe qui s'applique au robot, ou null (absent, invalide, négatif, nul). */
export function analyserCrawlDelay(contenu: string): number | null;
export function creerBudgetTemps(options?: { budgetMs?: number; maintenant?: () => number; horsBudget?: () => number }): { epuise: () => boolean; ecoule: () => number; budgetMs: number };

export class RefusRobots extends Error {
  constructor(url: string, raison: string);
  raison: string;
  url: string;
  /** robots.txt du domaine injoignable : domaine abandonné pour le run. */
  abandon: boolean;
}

/** Clé absente, invalide, non contrôlée ou erreur de signature : rien n'a été envoyé (64ᵉ amendement). */
export class SignatureImpossible extends Error {
  constructor(raison: string);
  raison: string;
  abandon: true;
}

/** Site laissé jusqu'à la collecte suivante : refus (401, 403, défi) ou attente demandée trop longue. */
export class HoteSuspendu extends RefusRobots {
  constructor(url: string, suspension: { motif: string; statut?: number | null });
  motif: string;
  statut: number | null;
}

/** Retry-After (secondes ou date HTTP) en millisecondes ; null si absent ou illisible. */
export function delaiRetryAfter(valeur: string | null | undefined, maintenant: number): number | null;

/** `delaiMs` : délai de chaque tentative ; remplace `signal`, qui couperait l'attente d'un Retry-After. */
export type OptionsRequete = RequestInit & {
  delaiMs?: number;
  /** Codes d'erreur normaux pour l'appelant : corps laissé intact, aucun constat de refus. */
  attendus?: number[];
};

/** Ce qui permet de comprendre un refus (76ᵉ amendement) : adresses IP masquées, jamais de cookie. */
export type Constat = {
  adresse: string;
  nature: "robots.txt" | "page";
  heure: string;
  statut: number;
  entetes: Record<string, string>;
  titre: string;
  texte: string;
  cause: string;
  resume: string;
  /** Le site est laissé jusqu'à la collecte suivante. */
  arret: boolean;
};

export type Envoyer = (url: string, init: RequestInit) => Promise<Response>;

export type Incident = { type: "refus" | "injoignable" | "blocage" | "signature"; detail: string };

export type Observateur = {
  avant?: (url: string) => void | Promise<void>;
  apres?: (url: string, resultat: { statut: number } | { erreur: string }) => void;
};

export type OptionsClient = {
  envoyer?: Envoyer;
  dossier?: string | null;
  /** Sites laissés et derniers envois partagés entre processus ; par défaut `dossier`. */
  dossierHotes?: string | null;
  /** JWK privé Ed25519 (texte) ; absente ou invalide : aucun envoi. */
  cleSignature?: string;
  /** Motif d'arrêt de la collecte, ou null : un motif interdit tout envoi. */
  arret?: () => string | null;
  /** TESTS SEULEMENT, avec un envoi simulé (`envoyer`). */
  essaiSansSignature?: boolean;
  /** Temps disponible par hôte pour respecter un Retry-After. */
  budgetMs?: number;
  /** Total des mêmes attentes, tous hôtes et tous processus du run confondus. */
  plafondAttentesMs?: number;
  /** Total des attentes avant une seconde tentative de robots.txt, pour le job `job`. */
  plafondAttentesRobotsMs?: number;
  job?: string;
  /** Lecture d'une page de refus (tests). */
  fichierIncidents?: string;
  limitesRefus?: { octetsMax?: number; delaiMs?: number };
  maintenant?: () => number;
  delaiMinMs?: number;
  horloge?: { maintenant: () => number; dormir: (ms: number) => Promise<void> };
  observateur?: Observateur | null;
};

export type Client = {
  autorise: (url: string) => Promise<boolean>;
  requeter: (url: string, options?: OptionsRequete) => Promise<Response>;
  regles: (origine: string) => Promise<{ contenu: string } | { injoignable: string }>;
  /** Crawl-delay déclaré (s) et intervalle appliqué (ms) par hôte, pour les hôtes dont robots.txt a été lu. */
  delais: () => Record<string, { crawlDelayS: number | null; intervalleMs: number }>;
  incidents: Incident[];
  constats: Constat[];
  /** Temps passé par ce client à attendre une seconde tentative de robots.txt. */
  attenteRobotsMs: () => number;
  signe: () => boolean;
};

export function creerClient(options?: OptionsClient): Client;
