// ============================================================
// FIDWASTAFID — Accès unique aux données du pipeline (lot DATA-3b, amendement 57)
//
// SEUL endroit qui lit INGESTION_MODE (garde : tests/acces.test.mjs).
//   - absent, vide ou « base » : connexion directe à PostgreSQL (DATABASE_URL), comme avant DATA-3b ;
//   - « api »                  : client signé de l'API d'ingestion ; INGESTION_URL, INGESTION_JETON et
//                                INGESTION_CLE_SIGNATURE sont obligatoires, et toute ouverture d'une
//                                connexion pg échoue ;
//   - toute autre valeur       : erreur immédiate, avant toute collecte.
// Jamais de repli d'un mode à l'autre : un secret manquant en mode « api » est une erreur, pas un retour à la base.
//
// Ce fichier est aussi le seul de la collecte à parler à notre API d'ingestion (garde-fou du robot) : le fetch
// ci-dessous ne vise que INGESTION_URL, vérifié à chaque appel.
// ============================================================

import pg from "pg";
import { creerClientRobuste, DELAI_REQUETE_MS, ATTENTE_429_CUMULEE_MAX_MS } from "./clientRobuste.mjs";

export class ErreurConfiguration extends Error {
  constructor(message) {
    super(message);
    this.name = "ErreurConfiguration";
  }
}

export const MODES = ["base", "api"];

/** Mode demandé par l'environnement. Erreur immédiate si la valeur n'est ni absente, ni « base », ni « api ». */
export function modeIngestion(env = process.env) {
  const brut = env.INGESTION_MODE;
  if (brut === undefined || brut === "") return "base";
  if (MODES.includes(brut)) return brut;
  throw new ErreurConfiguration(`INGESTION_MODE « ${String(brut).slice(0, 40)} » inconnu : valeurs admises « base » ou « api » (aucune autre, aucun repli).`);
}

/** Configuration de l'API. Erreur nommant les variables absentes (jamais leur valeur). */
export function configApi(env = process.env) {
  const manquantes = ["INGESTION_URL", "INGESTION_JETON", "INGESTION_CLE_SIGNATURE"].filter((n) => !env[n]);
  if (manquantes.length > 0) {
    throw new ErreurConfiguration(`mode « api » : variable(s) obligatoire(s) absente(s) : ${manquantes.join(", ")}. Aucun repli sur la base.`);
  }
  let url;
  try {
    url = new URL(env.INGESTION_URL);
  } catch {
    throw new ErreurConfiguration("mode « api » : INGESTION_URL n'est pas une adresse valide.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new ErreurConfiguration("mode « api » : INGESTION_URL doit être en https (http seulement vers la machine locale).");
  }
  // Origine seule : la collecte ajoute elle-même /api/v1/ingestion ; un chemin ici donnerait des appels en 404.
  if (url.pathname.replace(/\/+$/, "") !== "" || url.search !== "" || url.hash !== "" || /[?#]/.test(env.INGESTION_URL)) {
    throw new ErreurConfiguration("mode « api » : INGESTION_URL doit être l'origine seule (https://hôte, sans chemin, paramètres ni fragment) : la collecte ajoute déjà /api/v1/ingestion.");
  }
  return { base: url.origin, jeton: env.INGESTION_JETON, cle: env.INGESTION_CLE_SIGNATURE };
}

/** Images : en mode « base », comme avant (stockage configuré) ; en mode « api », le stockage est celui du serveur, sauf INGESTION_IMAGES=off (recette sans stockage). */
export function imagesActives(env = process.env, mode = modeIngestion(env)) {
  if (mode === "base") return Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY);
  const v = env.INGESTION_IMAGES;
  if (v === undefined || v === "" || v === "on") return true;
  if (v === "off") return false;
  throw new ErreurConfiguration(`INGESTION_IMAGES « ${String(v).slice(0, 20)} » inconnu : « on » ou « off ».`);
}

let connectOrigine = null;
/** Mode « api » : toute ouverture d'une connexion pg (client ou pool) échoue. */
export function interdirePg() {
  if (connectOrigine) return;
  connectOrigine = pg.Client.prototype.connect;
  pg.Client.prototype.connect = function connect(rappel) {
    const erreur = new Error("mode « api » : connexion directe à la base interdite (INGESTION_MODE=api).");
    if (typeof rappel === "function") {
      process.nextTick(rappel, erreur); // pg.Pool se connecte avec un rappel
      return undefined;
    }
    return Promise.reject(erreur);
  };
}
/** Essais seulement. */
export function rendrePg() {
  if (connectOrigine) pg.Client.prototype.connect = connectOrigine;
  connectOrigine = null;
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {{ envoyer?: typeof fetch, pause?: (ms: number) => Promise<void>, attentes?: number[], attente429Max?: number }} [options] injectables pour les essais
 */
export function creerAcces(env = process.env, options = {}) {
  const mode = modeIngestion(env);
  const acces = { mode, imagesActives: () => imagesActives(env, mode) };

  if (mode === "base") {
    // Même message et même sortie qu'avant DATA-3b quand DATABASE_URL manque.
    acces.exigerBase = () => {
      if (!env.DATABASE_URL) {
        console.error("Erreur : variable d'environnement DATABASE_URL manquante.");
        process.exit(1);
      }
    };
    // Connexion directe, comme avant DATA-3b (aucun contrôle propre : celui des scripts reste dans exigerBase).
    acces.ouvrirBase = async () => {
      const client = new pg.Client({
        connectionString: env.DATABASE_URL,
        // Supabase exige SSL ; un Postgres local sur VPS n'en aura pas forcément.
        ssl: env.DATABASE_URL?.includes("supabase.co") ? { rejectUnauthorized: false } : false,
      });
      await client.connect();
      return client;
    };
    acces.api = () => {
      throw new ErreurConfiguration("API d'ingestion demandée alors que INGESTION_MODE n'est pas « api ».");
    };
    return acces;
  }

  // Mode « api » : configuration complète exigée dès maintenant (avant toute collecte), pg interdit.
  const config = configApi(env);
  interdirePg();
  acces.exigerBase = () => {};
  acces.ouvrirBase = async () => {
    throw new ErreurConfiguration("mode « api » : connexion directe à la base interdite (INGESTION_MODE=api).");
  };
  const envoyer =
    options.envoyer ??
    ((url, init) => {
      if (typeof url !== "string" || !url.startsWith(config.base + "/api/v1/ingestion/")) throw new Error("requête hors de l'API d'ingestion refusée");
      return fetch(url, { ...init, signal: AbortSignal.timeout(DELAI_REQUETE_MS) });
    });
  let client = null;
  acces.api = ({ attente429Max = options.attente429Max ?? ATTENTE_429_CUMULEE_MAX_MS, journal = () => {} } = {}) => {
    client ??= creerClientRobuste({ ...config, envoyer, pause: options.pause, attentes: options.attentes, attente429Max, journal });
    return client;
  };
  return acces;
}

/** Point d'entrée des scripts : un message clair et une sortie 1 si la configuration est invalide. */
export function demarrer(env = process.env, options = {}) {
  try {
    return creerAcces(env, options);
  } catch (err) {
    if (err instanceof ErreurConfiguration) {
      console.error(`Erreur : ${err.message}`);
      process.exit(1);
    }
    throw err;
  }
}
