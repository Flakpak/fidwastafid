// Types du client HTTP unique du robot (client.mjs), pour apps/web (TypeScript).

export const USER_AGENT: "FidwastafidBot/1.0 (+https://fidwastafid.com/robot)";
export const DELAI_ROBOTS_MS: number;
export const DELAI_MIN_PAR_HOTE_MS: number;
export const MAX_BLOCAGES: number;
export const RAISON_ABANDON: string;
export const JETON_ROBOT: string;
export const BUDGET_SOURCE_MS: number;
/** Crawl-delay (s) du groupe qui s'applique au robot, ou null (absent, invalide, négatif, nul). */
export function analyserCrawlDelay(contenu: string): number | null;
export function creerBudgetTemps(options?: { budgetMs?: number; maintenant?: () => number }): { epuise: () => boolean; ecoule: () => number; budgetMs: number };

export class RefusRobots extends Error {
  constructor(url: string, raison: string);
  raison: string;
  url: string;
  /** robots.txt du domaine injoignable : domaine abandonné pour le run. */
  abandon: boolean;
}

export type Envoyer = (url: string, init: RequestInit) => Promise<Response>;

export type Incident = { type: "refus" | "injoignable" | "blocage" | "signature"; detail: string };

export type Observateur = {
  avant?: (url: string) => void | Promise<void>;
  apres?: (url: string, resultat: { statut: number } | { erreur: string }) => void;
};

export type OptionsClient = {
  envoyer?: Envoyer;
  dossier?: string | null;
  /** JWK privé Ed25519 (texte) ; `undefined` = pas de signature, sans incident. */
  cleSignature?: string;
  maintenant?: () => number;
  delaiMinMs?: number;
  horloge?: { maintenant: () => number; dormir: (ms: number) => Promise<void> };
  observateur?: Observateur | null;
};

export type Client = {
  autorise: (url: string) => Promise<boolean>;
  requeter: (url: string, options?: RequestInit) => Promise<Response>;
  entetes: (url: string, initiaux?: Record<string, string>) => Promise<Record<string, string>>;
  regles: (origine: string) => Promise<{ contenu: string } | { injoignable: string }>;
  /** Crawl-delay déclaré (s) et intervalle appliqué (ms) par hôte, pour les hôtes dont robots.txt a été lu. */
  delais: () => Record<string, { crawlDelayS: number | null; intervalleMs: number }>;
  incidents: Incident[];
  signe: () => boolean;
};

export function creerClient(options?: OptionsClient): Client;
