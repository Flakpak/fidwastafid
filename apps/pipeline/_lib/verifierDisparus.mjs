// ============================================================
// FIDWASTAFID — Expiration des deals disparus (lot SEO-2f, CONTRAT-V1 §3,
// trente et unième amendement)
//
// Un deal publié, scrapé, non revu depuis plus de 3 jours : son lien produit
// est ouvert. Disparu (404/410, ou redirection hors d'une page produit) :
// expiré. 200 : conservé, sauf s'il n'a pas été revu depuis plus de 21 jours.
// Toute autre réponse ne prouve rien : conservé.
//
// Les soumissions communautaires et les deals sans lien (catalogue, inwi) ne
// sont jamais candidats : leur vu_le n'a pas de sens, ou rien n'est vérifiable.
// ============================================================

import { SOURCES_CRON, SOURCE_SQL } from "./publicationAuto.mjs";

export const JOURS_CANDIDAT = 3;
export const JOURS_NON_REVU = 21;
export const PLAFOND_VERIFICATIONS = 300;
export const DELAI_MS = 10_000;
export const INTERVALLE_DOMAINE_MS = 1_000;
export const PART_MAX_EXPIRATIONS = 0.25;
export const PART_MAX_INCONCLUSIFS = 0.25;
export const NB_TEMOINS = 3;
export const SEUIL_ALERTE_EXPIRATIONS = 10;

/** User-Agent des scrapers : identique dans les sept (scraper-*.mjs). */
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const segments = (url) =>
  new URL(url).pathname
    .split("/")
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s).toLowerCase();
      } catch {
        return s.toLowerCase();
      }
    });

/** Segment qui suit `prefixe` dans le chemin (`/produit/<slug>/` → `<slug>`). */
const apres = (prefixe) => (url) => {
  const s = segments(url);
  const i = s.indexOf(prefixe);
  return i >= 0 ? (s[i + 1] ?? null) : null;
};

/**
 * Règle par source : domaine, et identifiant produit lu dans une URL (null si
 * l'URL n'est pas une page produit : accueil, catégorie, recherche).
 * Source absente d'ici : ses deals ne sont jamais candidats.
 */
export const REGLES = {
  // /fr_MA/<magasin>/products/<slug>/<id> : l'id numérique final est stable, le slug peut changer.
  "bringo-casablanca": {
    hote: "bringo.ma",
    identifiant: (url) => {
      const s = segments(url);
      const dernier = s.at(-1) ?? "";
      return s.includes("products") && /^\d+$/.test(dernier) ? dernier : null;
    },
  },
  // /products/<handle> (Shopify). /collections/… est une catégorie.
  kiabi: { hote: "kiabi.ma", identifiant: apres("products") },
  // /produits/<slug>.
  carrefour: { hote: "carrefour.ma", identifiant: apres("produits") },
  // /produit/<slug>/ (WooCommerce). /categorie-produit/… est une catégorie.
  "ab-maroc": { hote: "ab-maroc.com", identifiant: apres("produit") },
  aswakassalam: { hote: "aswakassalam.com", identifiant: apres("produit") },
  // /<categorie>/<id>-<slug>.html (PrestaShop). Une catégorie est /<id>-<nom>, sans .html.
  universparadiscount: {
    hote: "universparadiscount.ma",
    identifiant: (url) => /^(\d+)-.*\.html$/.exec(segments(url).at(-1) ?? "")?.[1] ?? null,
  },
};

const hote = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");

/**
 * Classe une réponse. `age` en jours depuis vu_le.
 * @param {{ source: string, url: string, age: number, reponse: { code?: number, urlFinale?: string, erreur?: string } }} p
 * @returns {"disparu_enseigne" | "non_revu_21j" | "conserve" | "inconclusif"}
 */
export function classer({ source, url, age, reponse }) {
  const { code, urlFinale, erreur } = reponse;
  if (erreur || code === undefined) return "inconclusif";
  if (code === 404 || code === 410) return "disparu_enseigne";
  if (code !== 200) return "inconclusif";
  const regle = REGLES[source];
  const attendu = regle.identifiant(url);
  const finale = urlFinale ?? url;
  // Redirigé vers un autre site (connexion, anti-robot) : ne prouve rien.
  if (hote(finale) !== regle.hote || attendu === null) return "inconclusif";
  const obtenu = regle.identifiant(finale);
  if (obtenu === null) return "disparu_enseigne";
  // Redirigé vers un AUTRE produit : ni accueil ni catégorie, ne prouve rien.
  if (obtenu !== attendu) return "inconclusif";
  return age > JOURS_NON_REVU ? "non_revu_21j" : "conserve";
}

export const expire = (decision) => decision === "disparu_enseigne" || decision === "non_revu_21j";

/** Un GET, redirections suivies. Ne lève jamais : toute panne devient `erreur`. */
export async function ouvrir(url, envoyer = fetch) {
  try {
    const res = await envoyer(url, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(DELAI_MS),
    });
    await res.body?.cancel();
    return { code: res.status, urlFinale: res.url || url };
  } catch (err) {
    return { erreur: err?.name === "TimeoutError" ? "délai dépassé" : (err?.cause?.code ?? err?.message ?? "erreur réseau") };
  }
}

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Ouvreur à débit limité : au plus une requête par seconde et par domaine,
 * une seule à la fois par domaine ; les domaines avancent en parallèle.
 */
export function creerOuvreur({ envoyer = fetch, pause = attendre, maintenant = Date.now } = {}) {
  const files = new Map();
  const derniers = new Map();
  return (url) => {
    const domaine = hote(url);
    const tache = async () => {
      const reste = (derniers.get(domaine) ?? -Infinity) + INTERVALLE_DOMAINE_MS - maintenant();
      if (reste > 0) await pause(reste);
      derniers.set(domaine, maintenant());
      return ouvrir(url, envoyer);
    };
    const suite = (files.get(domaine) ?? Promise.resolve()).then(tache);
    files.set(domaine, suite);
    return suite;
  };
}

/**
 * Publiés actifs scrapés, avec lien : les candidats (plus anciens d'abord,
 * plafonnés), le nombre d'actifs par source et les témoins possibles.
 */
export async function chargerCandidats(client) {
  const { rows } = await client.query(
    `with base as (
       select d.id, d.public_id, d.titre, d.lien, d.vu_le, (${SOURCE_SQL}) as source,
              d.submitter_id is not null as soumis,
              extract(epoch from now() - d.vu_le)::float8 / 86400 as age
         from deals d
         left join enseignes e on e.id = d.enseigne_id
        where d.statut = 'publie' and d.supprime_le is null
          and (d.date_fin is null or d.date_fin >= public.jour_maroc())
     )
     select * from base where source = any($1::text[]) order by vu_le, id`,
    [SOURCES_CRON]
  );
  return selectionner(rows.map((r) => ({ ...r, id: String(r.id) })));
}

/** Partie pure de la sélection : communauté, sans lien et domaine inattendu exclus. */
export function selectionner(deals) {
  const verifiables = deals.filter((d) => {
    const regle = REGLES[d.source];
    if (d.soumis || !d.lien || !regle) return false;
    try {
      return /^https?:$/.test(new URL(d.lien).protocol) && hote(d.lien) === regle.hote;
    } catch {
      return false;
    }
  });
  const actifs = new Map();
  for (const d of deals) if (!d.soumis) actifs.set(d.source, (actifs.get(d.source) ?? 0) + 1);
  const candidats = verifiables
    .filter((d) => d.age > JOURS_CANDIDAT)
    .sort((a, b) => b.age - a.age);
  const temoins = new Map();
  for (const d of verifiables) {
    if (d.age < 2) temoins.set(d.source, [...(temoins.get(d.source) ?? []), d]);
  }
  return { candidats: candidats.slice(0, PLAFOND_VERIFICATIONS), totalCandidats: candidats.length, actifs, temoins };
}

/** Tire `n` éléments au hasard, sans remise. */
export function tirer(liste, n, hasard = Math.random) {
  const copie = [...liste];
  for (let i = 0; i < Math.min(n, copie.length); i++) {
    const j = i + Math.floor(hasard() * (copie.length - i));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie.slice(0, n);
}

/** Garde-fou déclenché : plus de 25 % des actifs de la source expireraient. */
export const depasseGardeFou = (expirations, actifs) => expirations > actifs * PART_MAX_EXPIRATIONS;

/**
 * Source bloquée si au moins 2 des 3 témoins ne répondent pas 200 sur leur
 * page. Un témoin manquant compte comme un échec : sans preuve, on n'expire pas.
 */
export const temoinsKo = (decisions) => NB_TEMOINS - decisions.filter((d) => d === "conserve").length >= 2;

/** Vérifie tous les candidats et applique le garde-fou. N'écrit rien. */
export async function evaluer({ candidats, actifs, temoins }, { ouvrirUrl, hasard = Math.random }) {
  const verifications = await Promise.all(
    candidats.map(async (deal) => {
      const reponse = await ouvrirUrl(deal.lien);
      const decision = classer({ source: deal.source, url: deal.lien, age: deal.age, reponse });
      return { deal, reponse, decision };
    })
  );
  const sources = {};
  for (const source of new Set(verifications.map((v) => v.deal.source))) {
    const lot = verifications.filter((v) => v.deal.source === source);
    const prevues = lot.filter((v) => expire(v.decision)).length;
    const bilan = {
      actifs: actifs.get(source) ?? 0,
      candidats: lot.length,
      disparu_enseigne: lot.filter((v) => v.decision === "disparu_enseigne").length,
      non_revu_21j: lot.filter((v) => v.decision === "non_revu_21j").length,
      conserve: lot.filter((v) => v.decision === "conserve").length,
      inconclusif: lot.filter((v) => v.decision === "inconclusif").length,
      gardeFou: depasseGardeFou(prevues, actifs.get(source) ?? 0),
      temoins: [],
      bloquee: false,
    };
    if (bilan.gardeFou) {
      for (const t of tirer(temoins.get(source) ?? [], NB_TEMOINS, hasard)) {
        const reponse = await ouvrirUrl(t.lien);
        bilan.temoins.push(classer({ source, url: t.lien, age: t.age, reponse }));
      }
      bilan.bloquee = temoinsKo(bilan.temoins);
      if (bilan.bloquee) for (const v of lot) if (expire(v.decision)) v.decision = "bloque_garde_fou";
    }
    sources[source] = bilan;
  }
  return { verifications, sources };
}

/** Expire les deals décidés et trace chaque vérification. Dans la transaction de l'appelant. */
export async function appliquer(client, verifications) {
  let expirations = 0;
  for (const { deal, reponse, decision } of verifications) {
    if (expire(decision)) {
      // `vu_le` relu : un deal revu pendant le run n'expire pas.
      const { rowCount } = await client.query(
        `update deals
            set statut = 'expire', motif_expiration = $2, updated_at = now()
          where id = $1 and statut = 'publie' and supprime_le is null and submitter_id is null
            and vu_le < now() - make_interval(days => $3)`,
        [deal.id, decision, JOURS_CANDIDAT]
      );
      expirations += rowCount;
    }
    await client.query(
      `insert into verifications_liens (deal_id, url, code_http, url_finale, decision, erreur)
       values ($1, $2, $3, $4, $5, $6)`,
      [deal.id, deal.lien, reponse.code ?? null, reponse.urlFinale ?? null, decision, reponse.erreur ?? null]
    );
  }
  return expirations;
}

const expirees = (s) => (s.bloquee ? 0 : s.disparu_enseigne + s.non_revu_21j);
const tropInconclusif = (s) => s.candidats > 0 && s.inconclusif / s.candidats > PART_MAX_INCONCLUSIFS;

/** Message Discord, ou null si rien ne justifie une alerte. */
export function messageAlerte(sources) {
  const liste = Object.entries(sources);
  const total = liste.reduce((n, [, s]) => n + expirees(s), 0);
  const alerte =
    total > SEUIL_ALERTE_EXPIRATIONS || liste.some(([, s]) => s.gardeFou || tropInconclusif(s));
  if (!alerte) return null;
  const lignes = liste.map(([nom, s]) => {
    const taux = s.candidats ? Math.round((100 * s.inconclusif) / s.candidats) : 0;
    const motifs = s.bloquee ? "0 expiration" : `${s.disparu_enseigne} disparu_enseigne, ${s.non_revu_21j} non_revu_21j`;
    const garde = s.bloquee ? " — SOURCE BLOQUÉE (témoins KO)" : s.gardeFou ? " — garde-fou déclenché, témoins OK" : "";
    return `• ${nom} : ${motifs} ; inconclusifs ${taux} %${garde}`;
  });
  return [`⚠️ fidwastafid — deals disparus : ${total} expiration(s)`, ...lignes].join("\n").slice(0, 2000);
}

/** Lève si l'alerte ne part pas ; l'URL du webhook n'est jamais dans l'erreur. */
export async function envoyerAlerte(message, webhook, envoyer = fetch) {
  if (!webhook) throw new Error("DISCORD_ALERTE_WEBHOOK absent : alerte non envoyée.");
  let res;
  try {
    res = await envoyer(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: message, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error("Alerte Discord non envoyée (échec réseau).");
  }
  if (!res.ok) throw new Error(`Alerte Discord non envoyée (HTTP ${res.status}).`);
}
