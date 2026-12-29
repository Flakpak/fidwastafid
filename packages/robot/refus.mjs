// ============================================================
// FIDWASTAFID — cause d'un refus (lot REPRISE-1, CONTRAT-V1 §3, 76ᵉ amendement)
//
// Lit la réponse DÉJÀ reçue d'un site qui refuse, jamais une requête de plus : 64 Ko et 10 secondes au plus. Garde de
// quoi comprendre le refus et classe sa cause d'après un tableau fermé, sans aller au-delà de la preuve : ce qui n'est
// pas dans le tableau est « cause inconnue ».
//
// Le dépôt et ses journaux sont publics : toute adresse IP est masquée AVANT d'être coupée ou écrite, seuls cinq
// en-têtes sont gardés, jamais un cookie, et l'adresse demandée perd ses paramètres.
// ============================================================

export const OCTETS_MAX = 64 * 1024;
export const LECTURE_MAX_MS = 10_000;
export const TEXTE_MAX = 1000;
export const ENTETES_GARDES = ["server", "cf-ray", "cf-mitigated", "retry-after", "content-type"];
export const CAUSE_INCONNUE = "cause inconnue";
const TITRE_MAX = 200;

/** Adresses IPv4 (points, ou tirets des noms de machine) et IPv6 remplacées par « [ip] ». */
export function masquerIp(texte) {
  return String(texte ?? "")
    .replace(/(?<!\d)\d{1,3}([.-])\d{1,3}\1\d{1,3}\1\d{1,3}(?!\d)/g, "[ip]")
    // IPv6 : « :: » ou sept deux-points. Volontairement large (une adresse collée à un mot reste masquée) ; une heure ne l'est pas.
    .replace(/[0-9a-f:]*:[0-9a-f:]*/gi, (m) => (/[0-9a-f]/i.test(m) && (m.includes("::") || m.split(":").length > 7) ? "[ip]" : m));
}

const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", agrave: "à", ecirc: "ê", ccedil: "ç" };
const decoder = (t) =>
  t.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (m, dec, hex, nom) => {
    if (nom) return ENTITES[nom.toLowerCase()] ?? m;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });
const uneLigne = (t) => t.replace(/\s+/g, " ").trim();

/** { titre, texte } visibles d'une page, IP masquées. `coupee` : le corps n'a pas été lu jusqu'au bout. */
export function texteVisible(corps, { coupee = false } = {}) {
  const titre = uneLigne(decoder(/<title[^>]*>([^<]*)/i.exec(corps)?.[1] ?? ""));
  let texte = corps
    .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(/<(script|style|template|svg|title)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<\/?(?:strong|b|i|em|span|code|font|small|a)\b[^>]*>/gi, "") // une adresse coupée par une balise reste une adresse
    .replace(/<[^>]*(?:>|$)/g, " ");
  texte = uneLigne(decoder(texte));
  // Corps coupé : le dernier mot peut être une moitié d'adresse, que le masque ne reconnaîtrait pas.
  if (coupee) texte = texte.replace(/\s*\S*$/, "");
  return { titre: masquerIp(titre).slice(0, TITRE_MAX), texte: masquerIp(texte).slice(0, TEXTE_MAX) };
}

/** Lit au plus `octetsMax` octets et `delaiMs` ms du corps, puis l'abandonne. Ne lève jamais. */
export async function lireCorps(res, { octetsMax = OCTETS_MAX, delaiMs = LECTURE_MAX_MS } = {}) {
  if (!res.body) return { corps: "", coupee: false };
  const morceaux = [];
  let total = 0;
  let coupee = false;
  let lecteur;
  let minuterie;
  const limite = new Promise((r) => (minuterie = setTimeout(() => r("limite"), delaiMs)));
  try {
    lecteur = res.body.getReader();
    for (;;) {
      const lu = await Promise.race([lecteur.read(), limite]);
      if (lu === "limite") {
        coupee = true;
        break;
      }
      if (lu.done) break;
      const reste = octetsMax - total;
      morceaux.push(lu.value.subarray(0, reste));
      total += Math.min(lu.value.length, reste);
      if (lu.value.length >= reste) {
        coupee = true;
        break;
      }
    }
  } catch {
    coupee = true; // connexion coupée pendant la lecture : ce qui est lu suffit
  } finally {
    clearTimeout(minuterie);
  }
  // Jamais attendu : un site qui ne ferme pas la connexion ne retient pas le robot.
  lecteur?.cancel().catch(() => {});
  return { corps: Buffer.concat(morceaux).toString("utf8"), coupee };
}

const PAYS = /(?:country|countries|region|r[ée]gion|pays|location)\b/i;
const FERME = /(?:banned|blocked|not available|unavailable|not allowed|restricted|denied|not permitted|indisponible|pas disponible|non disponible|pas accessible|non autoris[ée]|bloqu[ée]|interdit)/i;
/** Une même phrase dit que l'accès est fermé et parle du pays ou de la région ; un menu « Région » seul ne prouve rien. */
const pageRegion = (texte) => texte.split(/[.!?](?:\s|$)/).some((p) => PAYS.test(p) && FERME.test(p));

/** Cause d'un refus, d'après le tableau de REPRISE-1. Le code d'erreur de la page l'emporte sur le code HTTP. */
export function classerCause({ statut, entetes = {}, titre = "", texte = "" }) {
  const page = `${titre}. ${texte}`;
  const numero = Number(/\b(?:error|erreur)(?:\s+(?:code|n[°o]))?\s*:?\s*(10\d\d)\b/i.exec(page)?.[1] ?? 0);
  if (numero === 1009) return "pays";
  if (numero === 1005) return "réseau de l'hébergeur";
  if (numero >= 1006 && numero <= 1008) return "adresse IP";
  if (numero === 1010) return "signature technique";
  if (numero === 1015) return "trop de demandes";
  if (numero === 1020) return "règle du site";
  if (/^\s*challenge\s*$/i.test(entetes["cf-mitigated"] ?? "")) return "contrôle anti-robot";
  if (statut === 429) return "trop de demandes";
  if (/you have been blocked/i.test(page)) return "règle du site";
  if (statut === 404 || statut === 410) return "page déplacée ou supprimée";
  if (pageRegion(page)) return "pays";
  if (statut === 401) return "accès protégé";
  return CAUSE_INCONNUE;
}

/**
 * Constat d'un refus : ce qui permet de le comprendre, sans donnée personnelle. Consomme le corps de `res` ; `copie` est
 * la même réponse, avec ce qui a été lu, pour l'appelant qui la lit ou l'annule encore.
 * @param {Response} res @param {{ url: string, maintenant: number, octetsMax?: number, delaiMs?: number }} p
 */
export async function constaterRefus(res, { url, maintenant, ...limites }) {
  const { origin, pathname } = new URL(url);
  const { corps, coupee } = await lireCorps(res, limites);
  const entetes = {};
  for (const nom of ENTETES_GARDES) {
    const valeur = res.headers.get(nom);
    if (valeur) entetes[nom] = masquerIp(valeur).slice(0, 200);
  }
  const { titre, texte } = texteVisible(corps, { coupee });
  const copie = new Response(corps, { status: res.status, statusText: res.statusText, headers: res.headers });
  Object.defineProperty(copie, "url", { value: res.url });
  const constat = {
    adresse: masquerIp(`${origin}${pathname}`).slice(0, 300),
    nature: pathname === "/robots.txt" ? "robots.txt" : "page",
    heure: new Date(maintenant).toISOString(),
    statut: res.status,
    entetes,
    titre,
    texte,
    cause: classerCause({ statut: res.status, entetes, titre, texte }),
  };
  return { constat, copie };
}

/** « HTTP 403, pays, cf-ray 8f… » : une ligne pour Discord et le journal. */
export const resumeRefus = ({ statut, cause, entetes }) => [`HTTP ${statut}`, cause, entetes?.["cf-ray"] ? `cf-ray ${entetes["cf-ray"]}` : null].filter(Boolean).join(", ");
