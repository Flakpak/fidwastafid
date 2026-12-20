import { hubParSlug, hubParCategorie, robotsCategorie, robotsEnseigne, noteEdition, estCategorieIndexable, titreCategorie, titreEnseigne, TITRE_ACCUEIL, descriptionCategorie, evenementParSlug, etatEvenement, anneeEdition, anneeProchaineEdition, textesEvenement, breadcrumbJsonLd } from "../src/lib/hubs.js";
import { ageVuLe, formatPrix } from "../src/lib/format.js";
import { HUBS_CATEGORIES, HUBS_EVENEMENTS } from "../content/hubs.js";
import { readFileSync } from "node:fs";
import { BOM, cellule, formaterValeur, ligneCsv, ligneEntetes, type ColonneExport } from "../src/lib/exportCsv.js";
import { CAS_CONTENU_EXCLU, CATEGORIE_SLUGS, contenuExclu, termeExclu } from "@fidwastafid/schemas";
import { indexXml, plusRecent, entreesAccueil, urlsetXml } from "../src/lib/sitemap.js";
import { isPrivateOrReservedIp, assertPublicUrl, SsrfGuardError } from "../src/app/api/v1/_lib/ssrf.js";
import { extractImageUrl } from "../src/app/api/v1/_lib/ogImage.js";
import { sniffImageMime } from "../src/app/api/v1/_lib/dealImage.js";
import { POST as postRevalidate } from "../src/app/api/revalidate/route.js";
import { avecSuffixe, nettoyerTitre } from "../src/lib/titre.js";
import { dealOgDescription, dealMetaDescription, dealOgTitle, dealTitle, dealJsonLd, offreTerminee } from "../src/app/deal/[slugAndId]/seo.js";
import { buildShareText } from "../src/components/shareText.js";
import {
  buildLegendeTelegram,
  buildLegendeWhatsapp,
  lienDiffusion,
  UTM_MEDIUM,
  UTM_CAMPAIGN,
} from "../src/app/api/v1/_lib/diffusionMessage.js";
import { lireChatId, canalTelegram } from "../src/app/api/v1/_lib/telegram.js";
import { canalDiscord, decouperWebhook, buildEmbedDiscord } from "../src/app/api/v1/_lib/discord.js";
import { DiffusionConfigError } from "../src/app/api/v1/_lib/diffusionCanal.js";
import {
  fetchAuthUserEmail,
  SupabaseAdminUnavailableError,
  SupabaseAdminConfigError,
} from "../src/app/api/v1/_lib/supabaseAdmin.js";
import { resolveMeEmail } from "../src/app/api/v1/_lib/me.js";
import {
  verifierTurnstile,
  TurnstileIndisponibleError,
  TurnstileConfigError,
} from "../src/app/api/v1/_lib/turnstile.js";
import { lireCommentaires } from "../src/app/deal/[slugAndId]/commentaires.js";
import {
  TAILLE_PAGE,
  construireParamsCompte,
  construireParamsFeed,
  fusionnerSansDoublon,
  messageErreurFeed,
} from "../src/lib/feedPagination.js";
import {
  FILTRES_PAR_DEFAUT,
  ecrireFiltresUrl,
  lireFiltresUrl,
  nbFiltresActifs,
  normaliserFiltres,
  resumeFiltres,
  type EtatFiltres,
} from "../src/lib/filtresFeed.js";
import {
  conditionCategorie,
  conditionType,
  conditionVille,
  conditionsBase,
  lireFiltres,
  signatureFiltres,
  type Lieur,
} from "../src/app/api/v1/_lib/dealsFilters.js";
import { planMots } from "../src/lib/recherche/plan.js";
import { indexParDefaut } from "../src/lib/recherche/equivalentsIndex.js";
import { motsDeSaisie } from "../src/lib/recherche/normalisation.js";
import { requeteTotal } from "../src/app/api/v1/_lib/dealsTotal.js";
import { encodeCursor } from "../src/app/api/v1/_lib/pagination.js";
import { GET as getDeals } from "../src/app/api/v1/deals/route.js";
import { champsModifies, normaliserValeurAudit } from "../src/app/api/v1/_lib/auditDiff.js";
import { motifRejetManquant, publicIdSchema, PUBLIC_ID_ALPHABET, type Deal } from "@fidwastafid/schemas";
import { PUBLIC_IDS_FIXTURES, PUBLIC_ID_INEXISTANT, TOUS_LES_PUBLIC_IDS } from "./fixtures.js";

// Jeton de test purement local (Phase 7B) — jamais le vrai REVALIDATE_TOKEN,
// qui n'existe que côté Vercel/secrets GitHub. Comparable au
// TURNSTILE_SECRET_KEY "always passes" déjà en clair dans .github/workflows/
// ci.yml : une valeur fixture, pas un secret.
process.env.REVALIDATE_TOKEN = "jeton-de-test-local-jamais-reel";

/**
 * Tests unitaires — offline, aucun réseau ni base de données (job CI
 * "quality", `pnpm test` à la racine, jamais bloqué par les secrets Supabase).
 * Complète tests/integration.ts (celui-ci exige un vrai Postgres + JWT).
 *
 * Garde SSRF (CONTRAT-V1 §4, troisième amendement conscient du 19/07/2026) :
 * cas hostiles explicitement listés par l'amendement, plus quelques bornes
 * de plage (172.15/172.32, limites de fc00::/7 et fe80::/10).
 */

let pass = 0;
let fail = 0;

function check(label: string, condition: boolean) {
  if (condition) {
    pass++;
    console.log(`  ok  - ${label}`);
  } else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

console.log("SSRF — isPrivateOrReservedIp : cas hostiles (doivent être rejetés)");
check("10.0.0.0 (RFC1918)", isPrivateOrReservedIp("10.0.0.0"));
check("10.255.255.255 (RFC1918)", isPrivateOrReservedIp("10.255.255.255"));
check("172.16.0.0 (RFC1918, borne basse)", isPrivateOrReservedIp("172.16.0.0"));
check("172.31.255.255 (RFC1918, borne haute)", isPrivateOrReservedIp("172.31.255.255"));
check("192.168.1.1 (RFC1918)", isPrivateOrReservedIp("192.168.1.1"));
check("127.0.0.1 (loopback)", isPrivateOrReservedIp("127.0.0.1"));
check("127.255.255.255 (loopback, borne haute)", isPrivateOrReservedIp("127.255.255.255"));
check("169.254.169.254 (métadonnées cloud)", isPrivateOrReservedIp("169.254.169.254"));
check("0.0.0.0 (this network)", isPrivateOrReservedIp("0.0.0.0"));
check("::1 (loopback IPv6)", isPrivateOrReservedIp("::1"));
check("fc00::1 (unique-local IPv6, borne basse)", isPrivateOrReservedIp("fc00::1"));
check("fdff:ffff::1 (unique-local IPv6, borne haute)", isPrivateOrReservedIp("fdff:ffff::1"));
check("fe80::1 (link-local IPv6)", isPrivateOrReservedIp("fe80::1"));
check("::ffff:127.0.0.1 (IPv4 loopback mappée en IPv6)", isPrivateOrReservedIp("::ffff:127.0.0.1"));
check("::ffff:10.0.0.5 (IPv4 privée mappée en IPv6)", isPrivateOrReservedIp("::ffff:10.0.0.5"));

console.log("\nSSRF — isPrivateOrReservedIp : bornes limitrophes (doivent être ACCEPTÉES, hors plage)");
check("172.15.255.255 juste sous 172.16/12 -> public", !isPrivateOrReservedIp("172.15.255.255"));
check("172.32.0.0 juste au-dessus de 172.31/12 -> public", !isPrivateOrReservedIp("172.32.0.0"));
check("169.253.255.255 juste sous 169.254/16 -> public", !isPrivateOrReservedIp("169.253.255.255"));
check("fbff:ffff::1 juste sous fc00::/7 -> public", !isPrivateOrReservedIp("fbff:ffff::1"));

console.log("\nSSRF — isPrivateOrReservedIp : IP publiques (doivent être acceptées)");
check("8.8.8.8 (DNS public)", !isPrivateOrReservedIp("8.8.8.8"));
check("93.184.216.34 (IP publique quelconque)", !isPrivateOrReservedIp("93.184.216.34"));
check("2001:4860:4860::8888 (DNS public IPv6)", !isPrivateOrReservedIp("2001:4860:4860::8888"));

console.log("\nSSRF — assertPublicUrl : protocole et résolution");
async function checkAsyncRejects(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    check(label, false);
  } catch (err) {
    check(label, err instanceof SsrfGuardError);
  }
}
async function checkAsyncResolves(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    check(label, true);
  } catch {
    check(label, false);
  }
}

async function runAsyncChecks() {
  await checkAsyncRejects("ftp:// rejeté (protocole non autorisé)", () => assertPublicUrl("ftp://example.com/x"));
  await checkAsyncRejects("file:// rejeté (protocole non autorisé)", () => assertPublicUrl("file:///etc/passwd"));
  await checkAsyncRejects("URL invalide rejetée", () => assertPublicUrl("pas-une-url"));
  await checkAsyncRejects("http://127.0.0.1 rejeté (littéral IP loopback)", () => assertPublicUrl("http://127.0.0.1/x"));
  await checkAsyncRejects("http://169.254.169.254 rejeté (métadonnées cloud)", () =>
    assertPublicUrl("http://169.254.169.254/latest/meta-data")
  );
  await checkAsyncRejects("http://[::1] rejeté (littéral IPv6 loopback)", () => assertPublicUrl("http://[::1]/x"));
  await checkAsyncResolves("https://exemple-litteral-ip-publique accepté (protocole + IP publique)", () =>
    assertPublicUrl("https://8.8.8.8/x")
  );

  console.log("\nPOST /api/revalidate — jeton (cas d'erreur, avant tout accès base)");
  const sansJetonRes = await postRevalidate(new Request("http://localhost/api/revalidate", { method: "POST" }));
  check("sans jeton -> 401", sansJetonRes.status === 401);

  const mauvaisJetonRes = await postRevalidate(
    new Request("http://localhost/api/revalidate", {
      method: "POST",
      headers: { "x-revalidate-token": "mauvais-jeton" },
    })
  );
  check("mauvais jeton -> 401", mauvaisJetonRes.status === 401);

  await checkWrapperAdminSupabase();
  await checkTurnstile();
  await checkCommentaires();
  await checkCurseurFiltres();
  checkHubs();
  checkExportCsv();
  checkCalendrierAnalytique();
  checkRunsDoublons();

  console.log(`\n${pass} passés, ${fail} échoués`);
  if (fail > 0) process.exit(1);
}

/**
 * Wrapper admin Supabase (supabaseAdmin.ts) — cœur du correctif de l'incident
 * du 24/07/2026 (docs/INCIDENTS.md). Ces tests existent pour qu'on ne
 * retombe JAMAIS dans le `return null` fourre-tout : chaque classe d'échec
 * doit rester distinguable des deux autres.
 *
 * `fetch` global est remplacé par un bouchon (aucun réseau — ce harnais est
 * hors ligne, cf. en-tête de ce fichier), puis restauré.
 */
async function checkWrapperAdminSupabase() {
  console.log("\nAPI admin Supabase — wrapper : 404 / transitoire / configuration");

  process.env.SUPABASE_URL = "https://projet-fixture.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_fixture_jamais_reelle";

  const fetchOriginal = globalThis.fetch;
  let appels = 0;

  /** Bouchon : renvoie successivement les réponses fournies (la dernière est
   *  répétée si le wrapper retente au-delà de la liste). */
  function stubFetch(reponses: { status: number; body?: string }[]) {
    appels = 0;
    globalThis.fetch = (async () => {
      const r = reponses[Math.min(appels, reponses.length - 1)]!;
      appels++;
      return new Response(r.body ?? "", { status: r.status });
    }) as typeof globalThis.fetch;
  }

  const UID = "11111111-2222-3333-4444-555555555555";

  try {
    // 1. 404 -> null, aucun retry (absence légitime, pas une panne).
    stubFetch([{ status: 404, body: '{"msg":"User not found"}' }]);
    const email404 = await fetchAuthUserEmail(UID);
    check("404 -> null (utilisateur inexistant, pas une panne)", email404 === null);
    check("404 -> aucun retry (1 seul appel)", appels === 1);

    // 2. 500 puis 200 -> succès après un retry.
    stubFetch([{ status: 500, body: "boom" }, { status: 200, body: '{"email":"membre@exemple.ma"}' }]);
    const emailRetry = await fetchAuthUserEmail(UID);
    check("500 puis 200 -> succès après retry", emailRetry === "membre@exemple.ma");
    check("500 puis 200 -> exactement 2 appels (1 retry)", appels === 2);

    // 3. 500 persistant -> erreur typée transitoire, JAMAIS null.
    stubFetch([{ status: 503, body: "indisponible" }]);
    let transitoire: unknown = null;
    try {
      await fetchAuthUserEmail(UID);
    } catch (err) {
      transitoire = err;
    }
    check(
      "5xx persistant -> SupabaseAdminUnavailableError (jamais null)",
      transitoire instanceof SupabaseAdminUnavailableError
    );
    check(
      "5xx persistant -> statut réel porté par l'erreur",
      transitoire instanceof SupabaseAdminUnavailableError && transitoire.status === 503
    );
    check("5xx persistant -> tentatives bornées (3 appels max)", appels === 3);

    // 4. 401 -> erreur de configuration, aucun retry (clé révoquée : incident
    //    du 19/07/2026 — la retenter ne ferait que retarder le diagnostic).
    stubFetch([{ status: 401, body: '{"msg":"Invalid API key"}' }]);
    let config: unknown = null;
    try {
      await fetchAuthUserEmail(UID);
    } catch (err) {
      config = err;
    }
    check("401 -> SupabaseAdminConfigError", config instanceof SupabaseAdminConfigError);
    check("401 -> aucun retry (1 seul appel)", appels === 1);

    // 5. Dégradation gracieuse de /me : e-mail transitoirement indisponible ->
    //    profil rendu quand même, aucune exception. (buildMe() complet exige
    //    une base ; sa branche e-mail est isolée dans resolveMeEmail.)
    stubFetch([{ status: 429, body: "rate limited" }]);
    let degrade: { email?: string; emailIndisponible: boolean } | null = null;
    try {
      degrade = await resolveMeEmail(UID);
    } catch {
      degrade = null;
    }
    check("e-mail transitoirement indisponible -> /me ne jette pas", degrade !== null);
    check("e-mail transitoirement indisponible -> emailIndisponible = true", degrade?.emailIndisponible === true);
    check("e-mail transitoirement indisponible -> aucun e-mail inventé", degrade?.email === undefined);

    // 6. 404 sur /me -> incohérence réelle, on jette (pas de dégradation).
    stubFetch([{ status: 404, body: '{"msg":"User not found"}' }]);
    let jete = false;
    try {
      await resolveMeEmail(UID);
    } catch {
      jete = true;
    }
    check("compte auth introuvable (404) -> /me échoue franchement", jete);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
}

/**
 * Turnstile (_lib/turnstile.ts) — les QUATRE classes, jamais confondues.
 * Avant ce lot, un unique `if (!response.ok) return false` les écrasait toutes
 * dans « robot » : une panne Cloudflare rejetait silencieusement chaque
 * soumission. Chaque test ci-dessous vérifie qu'une classe reste distinguable
 * des trois autres — c'est là tout l'intérêt du correctif.
 *
 * `fetch` global bouchonné (harnais hors ligne), puis restauré.
 */
async function checkTurnstile() {
  console.log("\nTurnstile — quatre classes : valide / refusé / panne / configuration");

  const secretOriginal = process.env.TURNSTILE_SECRET_KEY;
  process.env.TURNSTILE_SECRET_KEY = "cle_fixture_jamais_reelle";

  const fetchOriginal = globalThis.fetch;
  let appels = 0;

  function stubFetch(reponses: { status: number; body?: string }[]) {
    appels = 0;
    globalThis.fetch = (async () => {
      const r = reponses[Math.min(appels, reponses.length - 1)]!;
      appels++;
      return new Response(r.body ?? "", { status: r.status });
    }) as typeof globalThis.fetch;
  }

  /** Panne réseau : `fetch` jette, aucune réponse HTTP n'existe. */
  function stubFetchReseau() {
    appels = 0;
    globalThis.fetch = (async () => {
      appels++;
      throw new TypeError("fetch failed");
    }) as typeof globalThis.fetch;
  }

  try {
    // CLASSE 1 — 200 + success:true.
    stubFetch([{ status: 200, body: '{"success":true}' }]);
    const valide = await verifierTurnstile("jeton-fixture");
    check("200 + success:true -> valide", valide.verdict === "valide");
    check("valide -> un seul appel", appels === 1);

    // CLASSE 2 — 200 + success:false : Cloudflare a répondu, et il dit non.
    // C'est un verdict, pas une panne : aucun retry, aucune exception.
    stubFetch([{ status: 200, body: '{"success":false,"error-codes":["invalid-input-response"]}' }]);
    const refuse = await verifierTurnstile("jeton-fixture");
    check("200 + success:false -> refusé (jamais une exception)", refuse.verdict === "refuse");
    check(
      "refusé -> codes Cloudflare conservés pour le diagnostic",
      refuse.verdict === "refuse" && refuse.codes.includes("invalid-input-response")
    );
    check("refusé -> aucun retry (1 seul appel)", appels === 1);

    // Token absent : le widget n'a rien produit — la vérification n'a pas eu
    // lieu côté client. C'est un refus, pas une panne, et aucun appel réseau.
    stubFetch([{ status: 200, body: '{"success":true}' }]);
    const sansJeton = await verifierTurnstile(null);
    check("jeton absent -> refusé", sansJeton.verdict === "refuse");
    check(
      "jeton absent -> code missing-input-response",
      sansJeton.verdict === "refuse" && sansJeton.codes.includes("missing-input-response")
    );
    check("jeton absent -> aucun appel à Cloudflare", appels === 0);

    // Panne transitoire qui se résorbe : 500 puis 200 -> succès après retry.
    stubFetch([{ status: 500, body: "boom" }, { status: 200, body: '{"success":true}' }]);
    const apresRetry = await verifierTurnstile("jeton-fixture");
    check("500 puis 200 -> valide après retry", apresRetry.verdict === "valide");
    check("500 puis 200 -> exactement 2 appels", appels === 2);

    // CLASSE 3 — 5xx persistant : panne d'infrastructure, JAMAIS « robot ».
    stubFetch([{ status: 503, body: "indisponible" }]);
    let panne: unknown = null;
    try {
      await verifierTurnstile("jeton-fixture");
    } catch (err) {
      panne = err;
    }
    check("5xx persistant -> TurnstileIndisponibleError", panne instanceof TurnstileIndisponibleError);
    check(
      "5xx persistant -> statut réel porté par l'erreur",
      panne instanceof TurnstileIndisponibleError && panne.status === 503
    );
    check("5xx persistant -> tentatives bornées (3 appels max)", appels === 3);

    // CLASSE 3 (bis) — 429 : quota, pas une faute de l'utilisateur.
    stubFetch([{ status: 429, body: "rate limited" }]);
    let quota: unknown = null;
    try {
      await verifierTurnstile("jeton-fixture");
    } catch (err) {
      quota = err;
    }
    check("429 persistant -> TurnstileIndisponibleError (pas un refus)", quota instanceof TurnstileIndisponibleError);

    // CLASSE 3 (ter) — panne réseau : aucune réponse HTTP, status null.
    stubFetchReseau();
    let reseau: unknown = null;
    try {
      await verifierTurnstile("jeton-fixture");
    } catch (err) {
      reseau = err;
    }
    check("panne réseau -> TurnstileIndisponibleError", reseau instanceof TurnstileIndisponibleError);
    check(
      "panne réseau -> statut null (aucune réponse HTTP reçue)",
      reseau instanceof TurnstileIndisponibleError && reseau.status === null
    );
    check("panne réseau -> tentatives bornées", appels === 3);

    // CLASSE 4 — 401/403 : NOTRE clé est morte. Fail-closed, aucun retry
    // (retenter une clé révoquée ne fait que retarder le diagnostic —
    // incident du 19/07/2026).
    stubFetch([{ status: 401, body: '{"message":"invalid secret"}' }]);
    let config: unknown = null;
    try {
      await verifierTurnstile("jeton-fixture");
    } catch (err) {
      config = err;
    }
    check("401 -> TurnstileConfigError", config instanceof TurnstileConfigError);
    check("401 -> jamais confondu avec une panne", !(config instanceof TurnstileIndisponibleError));
    check("401 -> aucun retry (1 seul appel)", appels === 1);

    stubFetch([{ status: 403, body: "forbidden" }]);
    let interdit: unknown = null;
    try {
      await verifierTurnstile("jeton-fixture");
    } catch (err) {
      interdit = err;
    }
    check("403 -> TurnstileConfigError", interdit instanceof TurnstileConfigError);
    check("403 -> aucun retry", appels === 1);

    // CLASSE 4 (bis) — clé absente : misconfiguration, même classe qu'un 401.
    delete process.env.TURNSTILE_SECRET_KEY;
    stubFetch([{ status: 200, body: '{"success":true}' }]);
    let sansCle: unknown = null;
    try {
      await verifierTurnstile("jeton-fixture");
    } catch (err) {
      sansCle = err;
    }
    check("TURNSTILE_SECRET_KEY absent -> TurnstileConfigError", sansCle instanceof TurnstileConfigError);
    check("TURNSTILE_SECRET_KEY absent -> aucun appel à Cloudflare", appels === 0);
  } finally {
    globalThis.fetch = fetchOriginal;
    if (secretOriginal === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = secretOriginal;
  }
}

/**
 * Commentaires — « aucun commentaire » et « chargement impossible » sont deux
 * faits différents. Avant ce lot, `if (!response.ok) return []` affichait
 * « Commentaires (0) » sur un deal qui en avait : une panne d'API devenait une
 * affirmation fausse à l'écran.
 */
async function checkCommentaires() {
  console.log("\nCommentaires — succès / vide / échec de chargement");

  const unCommentaire = { pseudo: "Amine", couleurAvatar: "#2F6B57", contenu: "Bon plan", createdAt: "2026-07-26T10:00:00.000Z" };

  const ok = await lireCommentaires("abc123", async () => Response.json({ data: [unCommentaire] }));
  check("200 avec données -> ok", ok.ok === true);
  check("200 avec données -> liste rendue", ok.ok === true && ok.commentaires.length === 1);

  // Vide LÉGITIME : la discussion existe, elle est simplement sans message.
  const vide = await lireCommentaires("abc123", async () => Response.json({ data: [] }));
  check("200 avec liste vide -> ok (vide légitime, pas un échec)", vide.ok === true);
  check("200 avec liste vide -> aucune erreur affichée", vide.ok === true && vide.commentaires.length === 0);

  // Échec : distinguable du vide. C'est tout l'objet du correctif.
  const cinqCent = await lireCommentaires("abc123", async () => new Response("boom", { status: 500 }));
  check("500 -> échec (jamais une liste vide)", cinqCent.ok === false);

  const quatreCentQuatre = await lireCommentaires("abc123", async () => new Response("", { status: 404 }));
  check("404 -> échec", quatreCentQuatre.ok === false);

  // Le handler jette au lieu de répondre (base injoignable).
  const jete = await lireCommentaires("abc123", async () => {
    throw new Error("base injoignable");
  });
  check("handler en exception -> échec (la page reste servie)", jete.ok === false);

  // 200 mais corps inexploitable : un échec de lecture, pas une liste vide.
  const corpsCasse = await lireCommentaires("abc123", async () => Response.json({ donnees: [] }));
  check("200 sans tableau data -> échec (jamais déguisé en liste vide)", corpsCasse.ok === false);

  const jsonIllisible = await lireCommentaires("abc123", async () => new Response("pas du json", { status: 200 }));
  check("200 avec JSON illisible -> échec", jsonIllisible.ok === false);
}

console.log("\nog:image — extraction depuis HTML");
check(
  "og:image trouvé (attribut property avant content)",
  extractImageUrl('<html><head><meta property="og:image" content="https://ex.com/a.jpg"></head></html>', "https://ex.com/page") ===
    "https://ex.com/a.jpg"
);
check(
  "og:image trouvé (attribut content avant property, ordre inversé)",
  extractImageUrl('<meta content="https://ex.com/b.jpg" property="og:image">', "https://ex.com/page") ===
    "https://ex.com/b.jpg"
);
check(
  "og:image absent -> repli twitter:image",
  extractImageUrl('<meta name="twitter:image" content="https://ex.com/c.jpg">', "https://ex.com/page") ===
    "https://ex.com/c.jpg"
);
check(
  "og:image et twitter:image absents -> repli <link rel=image_src>",
  extractImageUrl('<link rel="image_src" href="https://ex.com/d.jpg">', "https://ex.com/page") === "https://ex.com/d.jpg"
);
check(
  "URL relative résolue contre l'URL de la page",
  extractImageUrl('<meta property="og:image" content="/img/e.jpg">', "https://ex.com/produit/123") ===
    "https://ex.com/img/e.jpg"
);
check(
  "aucune des trois sources -> null",
  extractImageUrl("<html><head><title>Rien ici</title></head></html>", "https://ex.com/page") === null
);
check(
  "guillemets simples acceptés",
  extractImageUrl("<meta property='og:image' content='https://ex.com/f.jpg'>", "https://ex.com/page") ===
    "https://ex.com/f.jpg"
);

console.log("\nsniffImageMime — détection par magic bytes (jamais le Content-Type déclaré)");
const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const validWebp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x00, 0x00, 0x00, 0x00]), Buffer.from("WEBP")]);
// .exe renommé .jpg — l'en-tête DOS "MZ" ne correspond à aucune signature
// image, rejeté quel que soit le nom de fichier ou le Content-Type déclaré
// par le client au moment de l'upload.
const fakeExeAsJpg = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]);
const plainText = Buffer.from("Ceci n'est pas du tout une image, juste du texte brut.");

check("JPEG valide -> image/jpeg", sniffImageMime(validJpeg) === "image/jpeg");
check("PNG valide -> image/png", sniffImageMime(validPng) === "image/png");
check("WebP valide -> image/webp", sniffImageMime(validWebp) === "image/webp");
check(".exe renommé .jpg -> rejeté (null)", sniffImageMime(fakeExeAsJpg) === null);
check("texte brut -> rejeté (null)", sniffImageMime(plainText) === null);
check("buffer vide -> rejeté (null)", sniffImageMime(Buffer.alloc(0)) === null);
check("buffer trop court pour toute signature -> rejeté (null)", sniffImageMime(Buffer.from([0xff, 0xd8])) === null);

console.log("\ndealOgDescription — incident du 20/07/2026 : jamais le titre, jamais la description produit");
check(
  "prix barré + enseigne -> \"{prix} DH au lieu de {prix barré} DH (-{remise}%) · {enseigne}\"",
  dealOgDescription({ prixPromo: 599, prixNormal: 999, enseigneNom: "Decathlon", nomVendeur: undefined }) ===
    "599 DH au lieu de 999 DH (-40%) · Decathlon"
);
check(
  "prix barré sans enseigne (ni enseigneNom ni nomVendeur) -> pas de \"·\" final",
  dealOgDescription({ prixPromo: 599, prixNormal: 999, enseigneNom: undefined, nomVendeur: undefined }) ===
    "599 DH au lieu de 999 DH (-40%)"
);
check(
  "enseigneNom absent -> repli sur nomVendeur (vendeur informel, CONTRAT-V1 §3)",
  dealOgDescription({ prixPromo: 50, prixNormal: 100, enseigneNom: undefined, nomVendeur: "Hanout Rachid" }) ===
    "50 DH au lieu de 100 DH (-50%) · Hanout Rachid"
);
check(
  "pas de prix barré + enseigne -> \"Bon plan chez {enseigne}\"",
  dealOgDescription({ prixPromo: 99, prixNormal: undefined, enseigneNom: "Marjane", nomVendeur: undefined }) ===
    "Bon plan chez Marjane"
);
check(
  "ni prix barré ni enseigne -> repli minimal \"{prix} DH\"",
  dealOgDescription({ prixPromo: 99, prixNormal: undefined, enseigneNom: undefined, nomVendeur: undefined }) === "99 DH"
);
check(
  "prixNormal <= prixPromo (donnée incohérente) -> traité comme \"pas de remise\", jamais un pourcentage négatif/nul",
  dealOgDescription({ prixPromo: 100, prixNormal: 80, enseigneNom: "Jumia", nomVendeur: undefined }) ===
    "Bon plan chez Jumia"
);

check(
  "og : remise 80,0 % -> gabarit complet",
  dealOgDescription({ prixPromo: 20, prixNormal: 100, enseigneNom: "Carrefour", nomVendeur: undefined }) === "20 DH au lieu de 100 DH (-80%) · Carrefour"
);
check(
  "og : remise 80,1 % -> repli",
  dealOgDescription({ prixPromo: 19.9, prixNormal: 100, enseigneNom: "Carrefour", nomVendeur: undefined }) === "Bon plan chez Carrefour"
);

console.log("\nnettoyerTitre — affichage uniquement (lot SEO-4a)");
check("tout en majuscules, LG, TV et 55-1-2 conservés", nettoyerTitre("TÉLÉVISEUR LG TV MODELE 55-1-2 NOIR", "Aswak Assalam") === "Téléviseur LG TV Modele 55-1-2 Noir");
check("mot contenant un chiffre conservé", nettoyerTitre("BLENDER HMBMO723 HELLMANNS 1,5L", null) === "Blender HMBMO723 Hellmanns 1,5L");
check("casse mixte inchangée, espaces doubles compris", nettoyerTitre("Clé à choc  1/2″ - Total TIW10101", "AB Maroc") === "Clé à choc  1/2″ - Total TIW10101");
check("enseigne en tête", nettoyerTitre("Carrefour - Assiette plate", "Carrefour") === "Assiette plate");
check("enseigne au milieu -> conservée", nettoyerTitre("Assiette Carrefour Home 26 cm", "Carrefour") === "Assiette Carrefour Home 26 cm");
check("enseigne au milieu, entre séparateurs -> conservée", nettoyerTitre("Assiette - Carrefour - 26 cm", "Carrefour") === "Assiette - Carrefour - 26 cm");
check("enseigne en fin", nettoyerTitre("Assiette plate | carrefour", "Carrefour") === "Assiette plate");
check("enseigne : mot entier seulement", nettoyerTitre("Carrefourette bleue", "Carrefour") === "Carrefourette bleue");
check("majuscules + enseigne en tête -> majuscule initiale", nettoyerTitre("CARREFOUR ASSIETTE PLATE", "Carrefour") === "Assiette Plate");
{
  const erreurs: unknown[] = [];
  const original = console.error;
  console.error = (...a: unknown[]) => void erreurs.push(a);
  const rendu = nettoyerTitre("CARREFOUR", "Carrefour");
  console.error = original;
  check("titre égal au nom de l'enseigne -> titre d'origine et erreur en log", rendu === "CARREFOUR" && erreurs.length === 1);
}

for (const [avant, apres, enseigne] of [
  ["MATELAS TONUS 100% MOUSSE 160*190CM DOLIDOL", "Matelas Tonus 100% Mousse 160*190CM Dolidol", "Aswak Assalam"],
  ["MATELAS KINEDORSAL ORIGINAL 190*90CM DOLIDOL", "Matelas Kinedorsal Original 190*90CM Dolidol", "Aswak Assalam"],
  ["ETENDOIR A LINGE", "Etendoir a Linge", "Aswak Assalam"],
  ["MOULIN A EPICES MKM6003/TSM6A013B NOIR180W BOSCH", "Moulin a Epices MKM6003/TSM6A013B NOIR180W Bosch", "Aswak Assalam"],
  ["LESSIVE LIQUIDE ACTIVE CLEAN 1,75L OMO", "Lessive Liquide Active Clean 1,75L Omo", "Aswak Assalam"],
  ["ISDIN LAMBDAPIL SHAMPOING ANTI CHUTE 200 ML", "Isdin Lambdapil Shampoing Anti Chute 200 ml", "Univers Para Discount"],
  ["URIAGE BEBE 1ERE SENTEUR 50 ML", "Uriage Bebe 1ERE Senteur 50 ml", "Univers Para Discount"],
  ["LCP DS+ SOIN REGULATEUR EMULTION DS+ 50 ML", "LCP DS+ Soin Regulateur Emultion DS+ 50 ml", "Univers Para Discount"],
  ["ERAYBA GAMMA COLORATION HYDRATANTE PERMANENTE 5-36 CHATAIN CLAIR DORE BRUN", "Erayba Gamma Coloration Hydratante Permanente 5-36 Chatain Clair Dore Brun", "Univers Para Discount"],
  ["ECLIN ANTI PELLICULAIRE SHAMPOING TRAITANT DS 200 ML", "Eclin Anti Pelliculaire Shampoing Traitant DS 200 ml", "Univers Para Discount"],
  ["Assiette à Dessert Blanche en Porcelaine Minos Carrefour Home 26cm", "Assiette à Dessert Blanche en Porcelaine Minos Carrefour Home 26cm", "Carrefour"],
  ["Plateau Rectangulaire 45x35x6cm Carrefour Home 1 unité", "Plateau Rectangulaire 45x35x6cm Carrefour Home 1 unité", "Carrefour"],
  ["Assiette Plate Blanche en Porcelaine Balerina Carrefour Home 26cm", "Assiette Plate Blanche en Porcelaine Balerina Carrefour Home 26cm", "Carrefour"],
  ["Compresseur d’air automatique 120PSI - Total Outillage TTAC2506", "Compresseur d’air automatique 120PSI - Total Outillage TTAC2506", "AB Maroc"],
  ["COUPE CARREAUX & MARBRE 1400W - Total Outillage TS3141102", "Coupe Carreaux & Marbre 1400W - Total Outillage TS3141102", "AB Maroc"],
  ["NUXE COFFRET LE GLOW ULTIME + GIFT OFFERT", "Nuxe Coffret le Glow Ultime + Gift Offert", "Univers Para Discount"],
  ["LE COFFRET GLOW", "Le Coffret Glow", "Univers Para Discount"],
  ["L'OREAL PARIS CREME DE JOUR", "L'Oreal Paris Creme de Jour", "Univers Para Discount"],
  ["Carrefour - Plateau Rectangulaire 45x35x6cm", "Plateau Rectangulaire 45x35x6cm", "Carrefour"],
  ["TELEVISEUR SMART OLED CABLE HDMI SAMSUNG", "Televiseur Smart OLED Cable HDMI Samsung", "Aswak Assalam"],
  ["Téléviseur OLED avec port HDMI", "Téléviseur OLED avec port HDMI", "Carrefour"],
  ["Clé KMF-34-G BOSCH Professional", "Clé KMF-34-G BOSCH Professional", "AB Maroc"],
  ["GILBERT NEUTRADERM LINIMENT OLEO CALCAIRE 3 x 250 ML", "Gilbert Neutraderm Liniment Oleo Calcaire 3 x 250 ml", "Univers Para Discount"],
  ["LOT SHAMPOING DOUX 2 * 400 ML", "Lot Shampoing Doux 2 * 400 ml", "Univers Para Discount"],
  ["COFFRET 2 L'OREAL PARIS", "Coffret 2 L'Oreal Paris", "Univers Para Discount"],
  ["RECEPTEUR HD ABONNEMENT SFR NOIR", "Recepteur HD Abonnement SFR Noir", "Aswak Assalam"],
  ["Perceuse 1010W 230V/50Hz - VLN 260 VILLAGER MAROC", "Perceuse 1010W 230V/50Hz - VLN 260 Villager Maroc", "AB Maroc"],
] as const) {
  check(`nettoyerTitre : ${avant}`, nettoyerTitre(avant, enseigne) === apres);
}

console.log("\nformatPrix (lot SEO-4a)");
check("milliers : espace insécable fine, 2 décimales", formatPrix(2079.9) === "2\u202f079,90");
check("prix entier sans décimales", formatPrix(89) === "89" && formatPrix(1000) === "1\u202f000");
check("deux décimales", formatPrix(149.95) === "149,95" && formatPrix(0.5) === "0,50");
check(
  "0,5 ; 89 ; 149,95 ; 2079,9 ; 12500",
  [0.5, 89, 149.95, 2079.9, 12500].map(formatPrix).join(" ; ") === "0,50 ; 89 ; 149,95 ; 2\u202f079,90 ; 12\u202f500"
);
check("texte de partage au format français", buildShareText(2079.9, undefined, "u") === "2\u202f079,90 DH\nu");
check("millions", formatPrix(1234567.8) === "1\u202f234\u202f567,80");

console.log("\ntitle, og:title, meta description (lot SEO-4a)");
check("suffixe : total 59 -> ajouté", avecSuffixe("a".repeat(45)).length === 59 && avecSuffixe("a".repeat(45)).endsWith(" — Fidwastafid"));
check("suffixe : total 60 -> ajouté", avecSuffixe("a".repeat(46)).length === 60);
check("suffixe : total 61 -> omis", avecSuffixe("a".repeat(47)) === "a".repeat(47));
const dealSeo = { titre: "Plat ovale", prixPromo: 20, prixNormal: 100, enseigneNom: "Carrefour", nomVendeur: undefined };
check("title", dealTitle(dealSeo) === "Plat ovale à 20 DH chez Carrefour — Fidwastafid");
check("og:title sans suffixe", dealOgTitle(dealSeo) === "Plat ovale à 20 DH chez Carrefour");
check("description à 80,0 %", dealMetaDescription(dealSeo) === "Plat ovale à 20 DH au lieu de 100 DH (-80 %) chez Carrefour.");
check("description à 80,0 % sur des centimes", dealMetaDescription({ ...dealSeo, prixPromo: 9.98, prixNormal: 49.9 }).includes("au lieu de 49,90 DH (-80 %)"));
check("description à 80,1 %", dealMetaDescription({ ...dealSeo, prixPromo: 19.9 }) === "Plat ovale à 19,90 DH chez Carrefour.");
check("description sans prix d'origine", dealMetaDescription({ ...dealSeo, prixNormal: undefined }) === "Plat ovale à 20 DH chez Carrefour.");
check("sans enseigne ni vendeur -> pas de « chez »", dealOgTitle({ ...dealSeo, enseigneNom: undefined }) === "Plat ovale à 20 DH");

console.log("\nbuildShareText — sans titre, sans préfixe \"Fidwastafid :\" (incident du 20/07/2026)");
check(
  "avec remise -> \"{prix} DH (-{remise}%)\\n{url}\"",
  buildShareText(599, 999, "https://fidwastafid.com/deal/x-abc123defg") ===
    "599 DH (-40%)\nhttps://fidwastafid.com/deal/x-abc123defg"
);
check(
  "sans prixNormal -> pas de parenthèse de remise",
  buildShareText(99, undefined, "https://fidwastafid.com/deal/y-hij456klmn") ===
    "99 DH\nhttps://fidwastafid.com/deal/y-hij456klmn"
);
check(
  "prixNormal <= prixPromo (incohérent) -> traité comme sans remise",
  buildShareText(100, 80, "https://fidwastafid.com/deal/z") === "100 DH\nhttps://fidwastafid.com/deal/z"
);
check("jamais \"Fidwastafid :\" dans le texte", !buildShareText(599, 999, "https://fidwastafid.com/deal/x").includes("Fidwastafid"));

console.log("\ndealJsonLd — Product/Offer schema.org (lot GEO du 21/07/2026, constats curl prod)");
const dealJsonLdBase: Deal = {
  publicId: "abc23456de",
  titre: "Deal test JSON-LD",
  categorie: "Autre",
  type: "en_ligne",
  prixPromo: 100,
  statut: "publie",
  score: 0,
  submitterPublicId: null,
  submitterPseudo: null,
  submitterCouleurAvatar: null,
  commentairesCount: 0,
  createdAt: "2026-07-21T00:00:00.000Z",
  updatedAt: "2026-07-21T00:00:00.000Z",
};

const avecPhoto = dealJsonLd({ ...dealJsonLdBase, imageKey: "deals/abc23456de.webp" }, "/deal/x-abc23456de");
check(
  "deal avec imageKey -> image = URL absolue /img/deals/{publicId} (jamais opengraph-image générique, jamais Supabase)",
  avecPhoto.image === "https://fidwastafid.com/img/deals/abc23456de"
);

const sansPhoto = dealJsonLd(dealJsonLdBase, "/deal/x-abc23456de");
check(
  "deal sans imageKey -> repli sur l'image générique du site",
  sansPhoto.image === "https://fidwastafid.com/opengraph-image"
);

const publie = dealJsonLd({ ...dealJsonLdBase, statut: "publie" }, "/deal/x-abc23456de");
check("statut publie -> availability InStock", publie.offers.availability === "https://schema.org/InStock");

check("expiré -> offre terminée (pas de Product)", offreTerminee({ statut: "expire", dateFin: undefined }));
check("promo terminée encore publiée -> offre terminée", offreTerminee({ statut: "publie", dateFin: "2026-01-01" }));
check("publié sans date de fin -> offre active", !offreTerminee({ statut: "publie", dateFin: undefined }));
check(
  "Product.description = meta description",
  dealJsonLd({ ...dealJsonLdBase, prixNormal: 200, description: "Longue description", enseigneNom: "Carrefour", enseigneSlug: "carrefour" }, "/deal/x-abc23456de").description ===
    "Deal test JSON-LD à 100 DH au lieu de 200 DH (-50 %) chez Carrefour."
);
check(
  "Product.name = titre nettoyé",
  dealJsonLd({ ...dealJsonLdBase, titre: "PLAT OVALE CARREFOUR", enseigneNom: "Carrefour" }, "/deal/x-abc23456de").name === "Plat Ovale"
);

const sansDateFin = dealJsonLd(dealJsonLdBase, "/deal/x-abc23456de");
check("pas de dateFin -> pas de priceValidUntil", !("priceValidUntil" in sansDateFin.offers));

const avecEnseigne = dealJsonLd({ ...dealJsonLdBase, enseigneNom: "Carrefour" }, "/deal/x-abc23456de");
check(
  "enseigneNom présent -> offers.seller Organization (constat : \"chez carrefour\" visible en description mais absent du JSON-LD avant ce lot)",
  JSON.stringify(avecEnseigne.offers.seller) === JSON.stringify({ "@type": "Organization", name: "Carrefour" })
);

const sansEnseigne = dealJsonLd(dealJsonLdBase, "/deal/x-abc23456de");
check("enseigneNom absent -> pas de champ seller inventé", !("seller" in sansEnseigne.offers));

check("offers.priceCurrency toujours MAD", publie.offers.priceCurrency === "MAD");
check("offers.price est un nombre (pas une chaîne, pas de symbole)", typeof publie.offers.price === "number" && publie.offers.price === 100);
check(
  "JSON-LD sérialisable et re-parsable (forme réellement injectée dans le <script>)",
  JSON.parse(JSON.stringify(publie))["@type"] === "Product" && JSON.parse(JSON.stringify(publie)).offers["@type"] === "Offer"
);

/**
 * Pagination du feed — incident du 26/07/2026 : 57 des 81 deals publiés
 * invisibles, `nextCursor` typé mais jamais consommé. Ces cas verrouillent les
 * trois propriétés qui font qu'une pagination par curseur reste correcte :
 * elle accumule, elle ne duplique pas, elle s'arrête.
 */
console.log("\nPagination du feed — accumulation, doublons, arrêt");

function dealFictif(publicId: string): Deal {
  return { ...dealJsonLdBase, publicId };
}

// -- Construction des paramètres : le curseur part VERBATIM.
// « Partout » est l'ABSENCE de filtre de disponibilité, et se représente par
// la chaîne vide depuis le lot 7 (avant : la valeur sentinelle "tous", qui
// ressemblait à une valeur d'enum sans en être une).
const paramsSansCurseur = construireParamsFeed({ tri: "tendance", type: "" });
check("params : limit = taille de page", paramsSansCurseur.get("limit") === String(TAILLE_PAGE));
check("params : « partout » n'est pas transmis (absence de filtre)", paramsSansCurseur.get("type") === null);
check("params : pas de cursor sur la première page", paramsSansCurseur.get("cursor") === null);

const curseurOpaque = "eyJ0cmkiOiJ0ZW5kYW5jZSIsImFzT2YiOiIyMDI2LTA3LTI2VDE4OjQ2OjE4LjQyMloifQ";
const paramsAvecCurseur = construireParamsFeed({
  tri: "tendance",
  ville: "Casablanca",
  categorie: "Mode",
  type: "physique",
  cursor: curseurOpaque,
});
check("params : curseur retransmis tel quel (asOf/publicId préservés)", paramsAvecCurseur.get("cursor") === curseurOpaque);
check("params : filtres actifs transmis", paramsAvecCurseur.get("ville") === "Casablanca" && paramsAvecCurseur.get("type") === "physique");

// -- Accumulation sur plusieurs pages.
const page1 = [dealFictif("aaaaaaaaa1"), dealFictif("aaaaaaaaa2"), dealFictif("aaaaaaaaa3")];
const page2 = [dealFictif("bbbbbbbbb1"), dealFictif("bbbbbbbbb2")];
let accumule = fusionnerSansDoublon([], page1);
accumule = fusionnerSansDoublon(accumule, page2);
check("2 pages -> les deux sont accumulées", accumule.length === 5);
check("2 pages -> l'ordre de service est conservé", accumule[0]!.publicId === "aaaaaaaaa1" && accumule[4]!.publicId === "bbbbbbbbb2");

// -- Doublon entre pages (curseur mal départagé) : écarté en silence, jamais rendu deux fois.
const page3AvecRepetition = [dealFictif("bbbbbbbbb2"), dealFictif("ccccccccc1")];
const apresPage3 = fusionnerSansDoublon(accumule, page3AvecRepetition);
check("doublon inter-pages écarté", apresPage3.length === 6);
check(
  "aucun publicId présent deux fois",
  new Set(apresPage3.map((d) => d.publicId)).size === apresPage3.length
);

// -- Doublon INTERNE à une même page.
const pageAvecDoublonInterne = [dealFictif("ddddddddd1"), dealFictif("ddddddddd1"), dealFictif("ddddddddd2")];
const apresInterne = fusionnerSansDoublon([], pageAvecDoublonInterne);
check("doublon interne à une page écarté", apresInterne.length === 2);

// -- Page vide (fin de liste) : ne casse rien, ne duplique rien.
check("page vide -> liste inchangée", fusionnerSansDoublon(apresPage3, []).length === apresPage3.length);

// -- Simulation complète : 81 deals, pages de 24, arrêt quand nextCursor = null.
{
  const total = 81;
  const tous = Array.from({ length: total }, (_, i) => dealFictif(`deal${String(i).padStart(6, "0")}`));
  let charges: Deal[] = [];
  let offset = 0;
  let cursor: string | null = "debut";
  let pages = 0;
  while (cursor !== null && pages < 20) {
    const lot = tous.slice(offset, offset + TAILLE_PAGE);
    offset += lot.length;
    charges = fusionnerSansDoublon(charges, lot);
    cursor = offset < total ? `curseur-${offset}` : null; // l'API renvoie null en fin de liste
    pages++;
  }
  check("parcours complet -> 81 deals chargés", charges.length === total);
  check("parcours complet -> 4 pages (24+24+24+9)", pages === 4);
  check("parcours complet -> arrêt sur nextCursor null", cursor === null);
  check("parcours complet -> aucun doublon", new Set(charges.map((d) => d.publicId)).size === total);
}

// -- Messages d'erreur : jamais un silence.
check("erreur 429 -> message spécifique", messageErreurFeed(429).includes("Trop de requêtes"));
check("erreur 5xx -> message serveur", messageErreurFeed(503).includes("serveur"));
check("erreur réseau -> message générique non vide", messageErreurFeed().length > 0);

// ---------------------------------------------------------------------------
// Journal d'audit — un diff qui ne mentionne QUE ce qui a changé.
//
// Fait générateur : entrée journal_audit #240 du 27/07/2026. Un enregistrement
// du formulaire d'édition sans aucun changement a produit
// `prixPromo: "100.00" -> 100` (colonne numeric renvoyée en chaîne par pg,
// comparée à un nombre JS) et quatre autres champs identiques de part et
// d'autre. Un journal qui enregistre de faux changements perd sa valeur
// probante.
// ---------------------------------------------------------------------------
console.log("\nJournal d'audit — normalisation avant comparaison");

// Le cas exact de l'entrée #240.
check(
  'numeric "100.00" vs nombre 100 -> aucun changement',
  Object.keys(champsModifies({ prixPromo: { avant: "100.00", apres: 100, sorte: "nombre" } })).length === 0
);
check(
  'numeric "119.99" vs nombre 119.99 -> aucun changement',
  Object.keys(champsModifies({ prixNormal: { avant: "119.99", apres: 119.99, sorte: "nombre" } })).length === 0
);
// bigint : même écart de type, sur enseigne_id (le typer `number` le masquait).
check(
  'bigint "3" vs nombre 3 -> aucun changement',
  Object.keys(champsModifies({ enseigneSlug: { avant: "3", apres: 3, sorte: "nombre" } })).length === 0
);

// Un vrai changement doit toujours ressortir — et en forme normalisée.
{
  const diff = champsModifies({ prixPromo: { avant: "100.00", apres: 89.9, sorte: "nombre" } });
  check("changement réel de prix -> retenu", "prixPromo" in diff);
  check("valeur avant normalisée en nombre", diff.prixPromo?.avant === 100);
  check("valeur après conservée", diff.prixPromo?.apres === 89.9);
}

// Texte, booléen, null/undefined.
check(
  "texte identique -> aucun changement",
  Object.keys(champsModifies({ titre: { avant: "Test turn", apres: "Test turn", sorte: "texte" } })).length === 0
);
check(
  "texte modifié -> retenu",
  "titre" in champsModifies({ titre: { avant: "Test turn", apres: "Test tour", sorte: "texte" } })
);
check(
  "booléen identique -> aucun changement",
  Object.keys(champsModifies({ whatsappPublic: { avant: false, apres: false, sorte: "booleen" } })).length === 0
);
check(
  "booléen modifié -> retenu",
  "whatsappPublic" in champsModifies({ whatsappPublic: { avant: false, apres: true, sorte: "booleen" } })
);
check(
  "null en base vs undefined dans le patch -> aucun changement",
  Object.keys(champsModifies({ ville: { avant: null, apres: undefined, sorte: "texte" } })).length === 0
);
check(
  "null en base vs valeur fournie -> retenu",
  "ville" in champsModifies({ ville: { avant: null, apres: "Casablanca", sorte: "texte" } })
);

// Le cas complet de #240 : cinq champs renvoyés à l'identique -> diff vide.
check(
  "enregistrement sans modification -> diff vide (cas de l'entrée #240)",
  Object.keys(
    champsModifies({
      titre: { avant: "Test turn", apres: "Test turn", sorte: "texte" },
      type: { avant: "physique", apres: "physique", sorte: "texte" },
      categorie: { avant: "Alimentaire", apres: "Alimentaire", sorte: "texte" },
      prixPromo: { avant: "100.00", apres: 100, sorte: "nombre" },
      prixNormal: { avant: "119.99", apres: 119.99, sorte: "nombre" },
      whatsappPublic: { avant: false, apres: false, sorte: "booleen" },
    })
  ).length === 0
);

// Valeur non convertible : ni NaN (qui différerait de lui-même à chaque
// écriture), ni null (qui confondrait deux valeurs distinctes).
check("nombre illisible -> chaîne brute conservée", normaliserValeurAudit("abc", "nombre") === "abc");
check(
  "deux valeurs illisibles différentes -> changement détecté",
  "prixPromo" in champsModifies({ prixPromo: { avant: "abc", apres: "def", sorte: "nombre" } })
);

// ---------------------------------------------------------------------------
// Motif de rejet obligatoire — CONTRAT-V1 §3, sur l'état RÉSULTANT.
// ---------------------------------------------------------------------------
console.log("\nMotif de rejet — obligation sur l'état résultant");
check("rejet sans motif -> manquant", motifRejetManquant("rejete", null));
check("rejet avec motif vide -> manquant", motifRejetManquant("rejete", ""));
check("rejet avec motif d'espaces -> manquant", motifRejetManquant("rejete", "   "));
check("rejet motivé -> conforme", !motifRejetManquant("rejete", "Doublon"));
check(
  "édition d'un deal déjà rejeté, motif déjà en base -> conforme (pas de renvoi exigé)",
  !motifRejetManquant("rejete", "Prix erroné")
);
check("publication sans motif -> conforme", !motifRejetManquant("publie", null));
check("mise en attente sans motif -> conforme", !motifRejetManquant("en_attente", null));
check("motif exigé seulement pour rejete", !motifRejetManquant("expire", null));

// ---------------------------------------------------------------------------
// Lot 7 — filtres du feed.
//
// Ces vérifications sont HORS LIGNE : elles portent sur la construction des
// prédicats et sur la logique d'interface, pas sur le résultat d'une requête.
// L'égalité empiriquement mesurée « compteur == lignes réellement renvoyées »
// exige une vraie base et vit dans tests/integration.ts ; ici on verrouille
// ce qui la rend structurellement vraie : les deux endpoints construisent
// leurs conditions avec LES MÊMES fonctions.
// ---------------------------------------------------------------------------

function rechercheDe(q: string) {
  return { niveau: "a" as const, morceaux: planMots(motsDeSaisie(q), indexParDefaut()), vide: false };
}

function filtres(partiel: Partial<Parameters<typeof signatureFiltres>[0]> = {}) {
  return { statut: "publie", enseigne: null, ville: null, categorie: null, type: null, q: null, ...partiel };
}

console.log("\nFiltres — ville et deals en ligne (CONTRAT-V1 §3, lot 7)");
{
  const l: Lieur = { values: [] };
  const sql = conditionVille(filtres({ ville: "Casablanca" }), l, "d");
  check("choisir une ville lie la ville en paramètre", l.values[0] === "Casablanca");
  check("… et retient les deals de cette ville", sql.includes("d.ville = $1"));
  check("… PLUS les deals nationaux", sql.includes("d.ville = 'National'"));
  check("… PLUS les deals disponibles en ligne", sql.includes("d.type in ('en_ligne', 'les_deux')"));
  check("aucune ville choisie -> aucune restriction", conditionVille(filtres(), { values: [] }, "d") === "true");
}

// « En boutique »/« En ligne » se lisent en DISPONIBILITÉ : un deal
// `les_deux` appartient aux deux ensembles, il ne doit disparaître d'aucun.
check(
  "« en boutique » retient aussi les deals disponibles des deux façons",
  conditionType(filtres({ type: "physique" }), { values: [] }, "d") === "d.type in ('physique', 'les_deux')"
);
check(
  "« en ligne » retient aussi les deals disponibles des deux façons",
  conditionType(filtres({ type: "en_ligne" }), { values: [] }, "d") === "d.type in ('en_ligne', 'les_deux')"
);

// La ville est SANS OBJET quand « en ligne » est demandé : normalisée à
// l'entrée, côté serveur comme côté client. Sans ça, une URL fabriquée à la
// main produirait une liste et un compteur qui ne se ressemblent pas.
{
  const lu = lireFiltres(new URLSearchParams("type=en_ligne&ville=Casablanca"));
  check("« en ligne » + ville -> la ville est effacée côté serveur", lu.ville === null);
  check(
    "… et la signature est celle de « en ligne » seul",
    signatureFiltres(lu) === signatureFiltres(lireFiltres(new URLSearchParams("type=en_ligne")))
  );
}
check(
  "une ville hors de la liste fermée est ignorée",
  lireFiltres(new URLSearchParams("ville=Tombouctou")).ville === null
);

console.log("\nTotal de résultats — mêmes prédicats que la liste");
{
  const f = filtres({ ville: "Rabat", categorie: "Mode", type: "physique", q: "tv", recherche: rechercheDe("tv") });
  const { text } = requeteTotal(f);

  // Chaque fragment que la LISTE utilisera doit apparaître tel quel dans la
  // requête de comptage — c'est ce qui interdit au total d'annoncer autre
  // chose que ce que le filtre renverra. Mêmes alias et même ORDRE de
  // liaison : les `$n` reconstruits ici doivent coïncider avec ceux de la
  // requête réelle.
  const lListe: Lieur = { values: [] };
  const base = conditionsBase(f, lListe).join(" and ");
  const ville = conditionVille(f, lListe);
  const categorie = conditionCategorie(f, lListe);
  const type = conditionType(f, lListe);

  check("le total porte le même filtre de statut/enseigne/recherche", text.includes(base.split(" and ")[0] ?? ""));
  check("… le même prédicat de ville", text.includes(ville));
  check("… le même prédicat de catégorie", text.includes(categorie));
  check("… le même prédicat de disponibilité", text.includes(type));
  check("la recherche est bien un filtre SERVEUR", base.includes("rech.w") && text.includes("cross join lateral"));
  const hostile = requeteTotal(filtres({ q: "x'; drop table deals; --", recherche: rechercheDe("x'; drop table deals; --") }));
  check("la saisie passe en paramètre lié, jamais dans le SQL", !/drop|--/i.test(hostile.text) && hostile.values.some((v) => Array.isArray(v)));
  let sansResolution = false;
  try {
    requeteTotal(filtres({ q: "tv" }));
  } catch {
    sansResolution = true;
  }
  check("une recherche non résolue est une erreur franche, pas un repli", sansResolution);

  // Plus aucune agrégation croisée : elle ne servait qu'aux compteurs par
  // option et à leur grisé, tous deux retirés. Un seul `count(*)` subsiste.
  check("aucune agrégation par dimension ne subsiste", !/unnest|with ordinality|group by/i.test(text));
  check("un seul comptage", (text.match(/count\(\*\)/g) ?? []).length === 1);
}

check(
  "le total est demandé avec exactement les filtres de la liste, sans pagination",
  construireParamsCompte({ tri: "recent", ville: "Rabat", q: "tv", cursor: "abc" }).toString() === "ville=Rabat&q=tv"
);

console.log("\nCurseur — réinitialisation au changement de filtre (étape 8)");
{
  const aRabat = signatureFiltres(lireFiltres(new URLSearchParams("ville=Rabat")));
  const aCasa = signatureFiltres(lireFiltres(new URLSearchParams("ville=Casablanca")));
  check("deux jeux de filtres différents ont des signatures différentes", aRabat !== aCasa);
  check(
    "deux URL équivalentes ont la même signature (pagination non cassée pour rien)",
    signatureFiltres(lireFiltres(new URLSearchParams("ville=Rabat&limit=24"))) === aRabat
  );

}

/**
 * Refus vérifié sur le VRAI handler : il tranche AVANT toute requête SQL,
 * donc sans base de données — c'est justement ce qui rend la garantie
 * testable ici plutôt qu'en intégration seulement.
 */
async function checkCurseurFiltres() {
  console.log("\nCurseur — refus par le handler (aucune requête SQL atteinte)");
  const aRabat = signatureFiltres(lireFiltres(new URLSearchParams("ville=Rabat")));
  const curseurPerime = encodeCursor({ tri: "tendance", value: "1", publicId: "abcdefghij", filtres: aRabat });

  const res = await getDeals(
    new Request(`http://localhost/api/v1/deals?ville=Casablanca&cursor=${encodeURIComponent(curseurPerime)}`)
  );
  const body = (await res.json()) as { error?: { code: string } };
  check("un curseur d'un autre jeu de filtres est refusé (400)", res.status === 400);
  check("… avec le code d'erreur du contrat", body.error?.code === "VALIDATION_ERROR");

  // Un curseur d'avant ce lot (sans signature) n'est plus décodable : il est
  // rejeté au lieu d'être appliqué à l'aveugle sur un jeu inconnu.
  const ancienFormat = Buffer.from(JSON.stringify({ tri: "tendance", value: "1", publicId: "abcdefghij" })).toString(
    "base64url"
  );
  const resAncien = await getDeals(new Request(`http://localhost/api/v1/deals?cursor=${ancienFormat}`));
  check("un curseur sans signature de filtres est refusé", resAncien.status === 400);
}

// Le grisé des options sans deal est retiré (et avec lui `optionDesactivee`)
// : sept catégories pâles sur douze, sans compteur pour les expliquer,
// donnaient une colonne à moitié morte. C'est l'ÉTAT VIDE du feed qui prend
// le relais — vérifié ci-dessous par le rappel en clair, qui nomme ce qui a
// été filtré.

console.log("\nÉtat des filtres — URL et rappel en clair");
{
  const etat: EtatFiltres = { categorie: "Mode", ville: "Rabat", type: "physique", tri: "recent", q: "tv" };
  check("l'état s'écrit dans l'URL", ecrireFiltresUrl(etat) === "?categorie=Mode&ville=Rabat&type=physique&tri=recent&q=tv");
  check("… et se relit à l'identique (partage et retour arrière)", ecrireFiltresUrl(lireFiltresUrl(new URLSearchParams(ecrireFiltresUrl(etat).slice(1)))) === ecrireFiltresUrl(etat));
  check("l'état par défaut ne pollue pas l'URL", ecrireFiltresUrl(FILTRES_PAR_DEFAUT) === "");
  check("« en ligne » efface la ville côté client aussi", normaliserFiltres({ ...etat, type: "en_ligne" }).ville === "");
}
check("le tri n'est pas compté comme un filtre", nbFiltresActifs({ ...FILTRES_PAR_DEFAUT, tri: "score" }) === 0);
check("la recherche n'est pas comptée (elle a son propre champ)", nbFiltresActifs({ ...FILTRES_PAR_DEFAUT, q: "tv" }) === 0);
check("trois filtres actifs -> pastille à 3", nbFiltresActifs({ categorie: "Mode", ville: "Rabat", type: "physique", tri: "tendance", q: "" }) === 3);
check(
  "le rappel en clair énumère les filtres, jamais le tri",
  resumeFiltres({ categorie: "Mode", ville: "Rabat", type: "en_ligne", tri: "score", q: "tv" }).join(" · ") ===
    "Mode · En ligne · « tv »"
);

// ---------------------------------------------------------------------------
// Fixtures d'intégration — conformité des public_id, VÉRIFIÉE HORS LIGNE.
//
// Fait générateur (28/07/2026, PR #59) : quatre fixtures ajoutées à la main
// portaient le chiffre `1`, absent de PUBLIC_ID_ALPHABET. Les `insert`
// échouaient sur `deals_public_id_check` (SQLSTATE 23514), quatre fois
// d'affilée — et uniquement dans le job `integration`, qui n'est pas bloquant
// parce que dependabot n'a pas les secrets, pas pour laisser passer une
// régression.
//
// Ces vérifications sont ICI, dans le test hors ligne, pour que la faute tombe
// dans `quality` : elle n'a besoin ni de base, ni de JWT, ni de secrets. Un
// identifiant écrit à la main est une donnée de test comme une autre — rien ne
// justifie d'attendre Postgres pour apprendre qu'il est malformé.
// ---------------------------------------------------------------------------
console.log("\nFixtures — public_id conformes à l'alphabet (CONTRAT-V1 §1)");
for (const [nom, id] of Object.entries(PUBLIC_IDS_FIXTURES)) {
  check(`fixture ${nom} (${id}) conforme`, publicIdSchema.safeParse(id).success);
}
check(
  `identifiant « introuvable » (${PUBLIC_ID_INEXISTANT}) de forme VALIDE`,
  publicIdSchema.safeParse(PUBLIC_ID_INEXISTANT).success
);
check("aucun doublon entre fixtures", new Set(TOUS_LES_PUBLIC_IDS).size === TOUS_LES_PUBLIC_IDS.length);

// Contrôle négatif : sans lui, ces vérifications passeraient tout aussi bien
// avec un schéma cassé. Ce sont les quatre valeurs réellement rejetées par
// Postgres le 28/07 qui servent de témoin.
for (const rejete of ["itgen1qa2a", "itgnat1qa2", "itgcas1qa2", "itgrab1qa2"]) {
  check(`témoin — ${rejete} (chiffre « 1 ») bien refusé`, !publicIdSchema.safeParse(rejete).success);
}
check("l'alphabet exclut 0, 1, l et o", !/[01lo]/.test(PUBLIC_ID_ALPHABET));

// ---------------------------------------------------------------------------
// Diffusion communautaire (docs/IDEES.md) — lien UTM, légende Telegram, et
// résolution de la destination. Aucun réseau, aucun jeton réel.
//
// Le dernier bloc est le plus important : c'est le point où une erreur coûte
// le plus cher. Un envoi de test qui part dans le canal public ne se rattrape
// pas — on ne « dé-poste » pas devant des abonnés.
// ---------------------------------------------------------------------------
console.log("\nDiffusion — lien UTM (convention docs/IDEES.md)");
{
  const url = new URL(lienDiffusion("Chaise de bureau", "abcdefghij", "telegram", "https://fidwastafid.com"));
  check("chemin canonique /deal/<slug>-<publicId>", url.pathname.startsWith("/deal/") && url.pathname.endsWith("-abcdefghij"));
  check("utm_source = canal", url.searchParams.get("utm_source") === "telegram");
  check("utm_medium = social", url.searchParams.get("utm_medium") === UTM_MEDIUM && UTM_MEDIUM === "social");
  check("utm_campaign = diffusion", url.searchParams.get("utm_campaign") === UTM_CAMPAIGN && UTM_CAMPAIGN === "diffusion");
  const discord = new URL(lienDiffusion("T", "abcdefghij", "discord", "https://x.io"));
  check("un autre canal change utm_source, et lui seul", discord.searchParams.get("utm_source") === "discord");
}

console.log("\nDiffusion — légende Telegram : jamais de remise devinée");
{
  const avecRemise = buildLegendeTelegram({
    titre: "Chaise",
    prixPromo: 300,
    prixNormal: 600,
    enseigneNom: "Kiabi",
    lien: "https://x.io/d",
  });
  check("titre en gras", avecRemise.includes("<b>Chaise</b>"));
  check("enseigne présente", avecRemise.includes("Kiabi"));
  check("prix barré et pourcentage réel", avecRemise.includes("<s>600 DH</s>") && avecRemise.includes("50%"));
  check("lien présent", avecRemise.includes("https://x.io/d"));

  const sansNormal = buildLegendeTelegram({ titre: "Chaise", prixPromo: 300, prixNormal: null, lien: "https://x.io/d" });
  check("sans prix normal : aucun pourcentage inventé", !sansNormal.includes("%") && !sansNormal.includes("<s>"));

  const incoherent = buildLegendeTelegram({ titre: "Chaise", prixPromo: 300, prixNormal: 200, lien: "https://x.io/d" });
  check("prix normal sous le promo : aucune remise affichée", !incoherent.includes("%"));

  const injection = buildLegendeTelegram({ titre: "Chaise <b>&</b>", prixPromo: 10, lien: "https://x.io/d" });
  check("HTML du titre échappé (parse_mode HTML)", injection.includes("&lt;b&gt;&amp;&lt;/b&gt;"));
}

console.log("\nDiffusion — légende WhatsApp : syntaxe légère, jamais de remise devinée");
{
  const avecRemise = buildLegendeWhatsapp({
    titre: "Chaise",
    prixPromo: 300,
    prixNormal: 600,
    enseigneNom: "Kiabi",
    lien: "https://x.io/d",
  });
  check("titre en *gras* (syntaxe WhatsApp, pas HTML)", avecRemise.includes("*Chaise*") && !avecRemise.includes("<b>"));
  check("enseigne présente", avecRemise.includes("Kiabi"));
  check("prix ~barré~ et pourcentage réel", avecRemise.includes("~600 DH~") && avecRemise.includes("50%"));
  check("lien présent, brut (pas de lien markdown)", avecRemise.includes("https://x.io/d") && !avecRemise.includes("["));

  const sansNormal = buildLegendeWhatsapp({ titre: "Chaise", prixPromo: 300, prixNormal: null, lien: "https://x.io/d" });
  check("sans prix normal : aucun pourcentage inventé", !sansNormal.includes("%") && !sansNormal.includes("~"));

  const incoherent = buildLegendeWhatsapp({ titre: "Chaise", prixPromo: 300, prixNormal: 200, lien: "https://x.io/d" });
  check("prix normal sous le promo : aucune remise affichée", !incoherent.includes("%"));

  // Un titre portant lui-même les caractères de syntaxe casserait la mise
  // en forme du reste du message (astérisque non refermé) — retirés, pas
  // échappés (WhatsApp n'a pas d'échappement).
  const casse = buildLegendeWhatsapp({ titre: "Combo * 3 ~promo~ _spéciale_", prixPromo: 10, lien: "https://x.io/d" });
  check(
    "caractères de syntaxe retirés du titre, jamais échappés",
    casse.startsWith("*Combo  3 promo spéciale*") && !casse.includes("\\*")
  );
}

console.log("\nDiffusion — destination : mode EXPLICITE, jamais un repli (CONTRAT-V1 §4, dix-septième amendement)");
{
  const avant = {
    test: process.env.TELEGRAM_CHAT_ID_TEST,
    prod: process.env.TELEGRAM_CHAT_ID,
    token: process.env.TELEGRAM_BOT_TOKEN,
  };

  // mode=production lit TOUJOURS la variable de production, que _TEST
  // existe ou non — c'est exactement le point du dix-septième amendement :
  // plus aucune lecture ambiante de _TEST sur ce chemin.
  delete process.env.TELEGRAM_CHAT_ID_TEST;
  process.env.TELEGRAM_CHAT_ID = "-100public";
  check("mode=production, _TEST absente : canal public", lireChatId("production").chatId === "-100public");
  check("et l'envoi n'est PAS marqué test", lireChatId("production").test === false);

  process.env.TELEGRAM_CHAT_ID_TEST = "-100test";
  check(
    "mode=production, _TEST présente quand même : IGNORÉE, toujours le canal public",
    lireChatId("production").chatId === "-100public" && lireChatId("production").test === false
  );

  // mode=test lit TOUJOURS _TEST, jamais un repli vers la production.
  check("mode=test, _TEST présente : canal de test", lireChatId("test").chatId === "-100test");
  check("et l'envoi est marqué test", lireChatId("test").test === true);

  delete process.env.TELEGRAM_CHAT_ID;
  delete process.env.TELEGRAM_CHAT_ID_TEST;
  let leveProd = false;
  try {
    lireChatId("production");
  } catch (err) {
    leveProd = err instanceof DiffusionConfigError;
  }
  check("mode=production sans TELEGRAM_CHAT_ID : erreur de config, jamais un envoi au hasard", leveProd);

  // LE CAS CENTRAL DE CE LOT : mode=test demandé, _TEST absente — refus
  // explicite, JAMAIS un repli silencieux vers la production (même si
  // TELEGRAM_CHAT_ID, lui, est configuré).
  process.env.TELEGRAM_CHAT_ID = "-100public";
  let leveTest = false;
  let messageTest = "";
  try {
    lireChatId("test");
  } catch (err) {
    leveTest = err instanceof DiffusionConfigError;
    messageTest = err instanceof Error ? err.message : "";
  }
  check("mode=test sans TELEGRAM_CHAT_ID_TEST : refus explicite, MÊME si le canal public est configuré", leveTest);
  check("le message nomme la variable manquante", messageTest.includes("TELEGRAM_CHAT_ID_TEST"));

  process.env.TELEGRAM_BOT_TOKEN = "jeton-de-test";
  process.env.TELEGRAM_CHAT_ID = "-100public";
  check(
    "canalTelegram.estConfigure(\"production\") vraie avec jeton + destination prod",
    canalTelegram.estConfigure("production") === true
  );
  check(
    "canalTelegram.estConfigure(\"test\") fausse sans TELEGRAM_CHAT_ID_TEST, même prod configurée",
    canalTelegram.estConfigure("test") === false
  );
  delete process.env.TELEGRAM_BOT_TOKEN;
  check("canalTelegram.estConfigure(\"production\") fausse sans jeton", canalTelegram.estConfigure("production") === false);

  if (avant.test === undefined) delete process.env.TELEGRAM_CHAT_ID_TEST;
  else process.env.TELEGRAM_CHAT_ID_TEST = avant.test;
  if (avant.prod === undefined) delete process.env.TELEGRAM_CHAT_ID;
  else process.env.TELEGRAM_CHAT_ID = avant.prod;
  if (avant.token === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
  else process.env.TELEGRAM_BOT_TOKEN = avant.token;
}

// ---------------------------------------------------------------------------
// Canal Discord — webhook. Deux points gardés, et ce sont les deux façons
// dont une diffusion Discord peut devenir indélébile ou taper à côté :
//  - le découpage (id, token) de l'URL de webhook, nécessaire pour SUPPRIMER
//    un message (l'URL brute ne sait que publier) ;
//  - l'embed, qui ne doit jamais inventer de remise.
// ---------------------------------------------------------------------------
console.log("\nDiffusion Discord — découpage de l'URL de webhook");
{
  const { id, token, base } = decouperWebhook("https://discord.com/api/webhooks/123456789/aBcD-eF_gH");
  check("id extrait", id === "123456789");
  check("token extrait", token === "aBcD-eF_gH");
  check("origine conservée", base === "https://discord.com");

  const avecSlash = decouperWebhook("https://discord.com/api/webhooks/42/tok/");
  check("slash final toléré", avecSlash.id === "42" && avecSlash.token === "tok");

  for (const mauvaise of ["pas-une-url", "https://discord.com/api/webhooks/", "https://example.com/autre"]) {
    let leve = false;
    try {
      decouperWebhook(mauvaise);
    } catch (err) {
      leve = err instanceof DiffusionConfigError;
    }
    check(`URL invalide rejetée : ${mauvaise.slice(0, 40)}`, leve);
  }
}

console.log("\nDiffusion Discord — embed : jamais de remise devinée");
{
  const base = { titre: "Chaise", photoUrl: null, enseigneNom: null, lien: "https://x.io/d" };
  const avec = buildEmbedDiscord({ ...base, prixPromo: 300, prixNormal: 600 });
  check("prix barré et pourcentage réel", String(avec.description).includes("~~600 DH~~") && String(avec.description).includes("50%"));
  check("titre et lien portés par l'embed", avec.title === "Chaise" && avec.url === "https://x.io/d");
  check("couleur = accent de la charte (#2F6B57)", avec.color === 0x2f6b57);

  const sans = buildEmbedDiscord({ ...base, prixPromo: 300, prixNormal: null });
  check("sans prix normal : aucun pourcentage inventé", !String(sans.description).includes("%"));
  check("sans image : pas de champ image vide", sans.image === undefined);

  const incoherent = buildEmbedDiscord({ ...base, prixPromo: 300, prixNormal: 200 });
  check("prix normal sous le promo : aucune remise affichée", !String(incoherent.description).includes("%"));

  const complet = buildEmbedDiscord({
    ...base,
    prixPromo: 10,
    prixNormal: 20,
    enseigneNom: "Kiabi",
    photoUrl: "https://x.io/i.webp",
  });
  check("enseigne en auteur", (complet.author as { name?: string })?.name === "Kiabi");
  check("image portée", (complet.image as { url?: string })?.url === "https://x.io/i.webp");
}

console.log("\nDiffusion Discord — configuration et mode explicite (dix-septième amendement)");
{
  const avant = { url: process.env.DISCORD_WEBHOOK_URL, test: process.env.DISCORD_WEBHOOK_URL_TEST };
  delete process.env.DISCORD_WEBHOOK_URL;
  delete process.env.DISCORD_WEBHOOK_URL_TEST;
  check("non configuré sans variable (production)", canalDiscord.estConfigure("production") === false);
  check("non configuré sans variable (test)", canalDiscord.estConfigure("test") === false);

  process.env.DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/1/t";
  check("configuré avec l'URL de prod (mode production)", canalDiscord.estConfigure("production") === true);
  check("mode test reste FAUX même si la prod est configurée", canalDiscord.estConfigure("test") === false);
  check("les deux canaux ont des noms distincts", canalDiscord.nom === "discord" && canalTelegram.nom === "telegram");

  // Le cas central : mode=test demandé, DISCORD_WEBHOOK_URL_TEST absente —
  // refus explicite, même avec DISCORD_WEBHOOK_URL configuré.
  let leveTest = false;
  let messageTest = "";
  try {
    await canalDiscord.publier(
      { titre: "x", prixPromo: 1, prixNormal: null, enseigneNom: null, photoUrl: null, lien: "https://x.io" },
      "test"
    );
  } catch (err) {
    leveTest = err instanceof DiffusionConfigError;
    messageTest = err instanceof Error ? err.message : "";
  }
  check("publier(mode=test) sans DISCORD_WEBHOOK_URL_TEST : refus explicite, jamais un envoi vers la prod", leveTest);
  check("le message nomme la variable manquante", messageTest.includes("DISCORD_WEBHOOK_URL_TEST"));

  if (avant.url === undefined) delete process.env.DISCORD_WEBHOOK_URL;
  else process.env.DISCORD_WEBHOOK_URL = avant.url;
  if (avant.test === undefined) delete process.env.DISCORD_WEBHOOK_URL_TEST;
  else process.env.DISCORD_WEBHOOK_URL_TEST = avant.test;
}

void runAsyncChecks();

/**
 * Pages hub (lot SEO-3, CONTRAT-V1 §3 vingt-deuxième amendement) — règles
 * pures : résolution des slugs (404), seuil d'indexation, fenêtre Black
 * Friday, sitemap index.
 */
function checkHubs() {
  console.log("\nContenu exclu — alcool et porc (mêmes cas en SQL, tests/integration.ts)");
  for (const c of CAS_CONTENU_EXCLU) {
    check(`${c.exclu ? "exclu" : "admis"} : ${c.titre}${c.origine ? ` [${c.origine}]` : ""} (${c.categorie ?? "-"})`, contenuExclu(c.titre, c.origine, c.categorie) === c.exclu);
  }
  check("terme déclencheur", termeExclu("Verre à Bierre Dunkel", null, "Maison") === "bierre" && termeExclu("Produit", "Vins", null) === "origine : vins");
  check("titre, origine et catégorie absents → admis", !contenuExclu(null, undefined, null));
  console.log("\nPages hub — slugs, seuil d'indexation, fenêtre Black Friday, sitemap index");

  check("/categorie/inconnu → aucun hub (404)", hubParSlug("inconnu") === null);
  check("/categorie/autre → aucun hub (404, « Autre » n'a pas de page)", hubParSlug("autre") === null);
  check("/categorie/electromenager → hub Électroménager (200)", hubParSlug("electromenager")?.categorie === "Électroménager");
  check("13 slugs de catégorie", HUBS_CATEGORIES.length === 13);
  check(
    "chaque slug de hub = CATEGORIE_SLUGS de l'enum (source unique des slugs)",
    HUBS_CATEGORIES.every((h) => CATEGORIE_SLUGS[h.categorie] === h.slug)
  );
  check("catégorie « Autre » → pas de maillon catégorie dans le fil d'Ariane", hubParCategorie("Autre") === null);

  check("7 deals actifs → noindex, follow", JSON.stringify(robotsCategorie(7)) === JSON.stringify({ robots: { index: false, follow: true } }));
  check("8 deals actifs → indexable (pas de directive robots)", JSON.stringify(robotsCategorie(8)) === "{}");
  check("0 deal actif → noindex", estCategorieIndexable(0) === false);

  const hubElec = hubParSlug("electromenager")!;
  check("title catégorie imposé (SEO-10)", titreCategorie(hubElec) === "Promos électroménager au Maroc : prix du jour");
  check("title enseigne imposé (SEO-10)", titreEnseigne("Biougnach") === "Promos Biougnach Maroc : prix et remises du jour");
  check("title accueil imposé (SEO-10)", TITRE_ACCUEIL === "Promos et prix au Maroc aujourd'hui | Fidwastafid");
  {
    const entrees = entreesAccueil("2026-12-16T10:00:00.000Z");
    const xml = urlsetXml(entrees);
    check("sitemap-hubs : /ar présent (amendement 59)", xml.includes("<loc>https://fidwastafid.com/ar</loc>"));
    check("sitemap-hubs : /ar a le même lastmod que l'accueil", entrees[0]!.lastmod === "2026-12-16T10:00:00.000Z" && entrees[1]!.lastmod === entrees[0]!.lastmod);
  }
  check(
    "meta description catégorie",
    descriptionCategorie(hubElec, 54) ===
      "54 promos électroménager en cours au Maroc, avec prix d'origine et remise. Mis à jour chaque jour."
  );

  check("/bons-plans/inconnu → aucun événement (404)", evenementParSlug("inconnu") === null);
  const bf = evenementParSlug("black-friday")!;
  check("Black Friday avant la fenêtre (31/10) → hors saison", etatEvenement(bf, "2026-10-31").edition === null);
  check("Black Friday premier jour (01/11) → édition 2026", etatEvenement(bf, "2026-11-01").edition?.debut === "2026-11-01");
  check("Black Friday jour J (27/11) → édition 2026", etatEvenement(bf, "2026-11-27").edition?.debut === "2026-11-01");
  check("Black Friday dernier jour (30/11) → édition 2026", etatEvenement(bf, "2026-11-30").edition?.debut === "2026-11-01");
  check("Black Friday après la fenêtre (01/12) → hors saison", etatEvenement(bf, "2026-12-01").edition === null);
  check("Black Friday indexable en et hors fenêtre", etatEvenement(bf, "2026-12-01").indexable && etatEvenement(bf, "2026-11-15").indexable);
  const ramadan = evenementParSlug("ramadan")!;
  check("Ramadan sans édition configurée → noindex", etatEvenement(ramadan, "2026-11-22").indexable === false);
  const editionBf = etatEvenement(bf, "2026-11-22").edition!;
  check("{année} : 29/11/2026 → 2026", anneeEdition(etatEvenement(bf, "2026-11-29").edition!) === 2026);
  check(
    "{année} : 01/12/2026 et 15/01/2027 → aucune édition en cours",
    ["2026-12-01", "2027-01-15"].every((j) => etatEvenement(bf, j).edition === null)
  );
  check("{année suivante} : 29/11/2026 → 2026", anneeProchaineEdition(bf, "2026-11-29") === 2026);
  check("{année suivante} : 01/12/2026 → 2027", anneeProchaineEdition(bf, "2026-12-01") === 2027);
  check("{année suivante} : 15/01/2027 → 2027", anneeProchaineEdition(bf, "2027-01-15") === 2027);
  const enSaison = textesEvenement(bf, "2026-11-29");
  check("Black Friday en saison : title et H1", enSaison.titre === "Black Friday Maroc 2026 : les meilleures promos");
  check(
    "Black Friday en saison : meta description et intro",
    enSaison.intro ===
      "Maison, électroménager, high-tech, mode : les offres Black Friday repérées chez les enseignes au Maroc, mises à jour chaque jour."
  );
  for (const jour of ["2026-12-01", "2027-01-15"]) {
    const t = textesEvenement(bf, jour);
    check(`Black Friday hors saison (${jour}) : title et H1`, t.titre === "Black Friday Maroc");
    check(
      `Black Friday hors saison (${jour}) : meta description et intro`,
      t.intro === "Le prochain Black Friday aura lieu fin novembre 2027. En attendant, voici les meilleures promos du moment."
    );
  }
  check("Ramadan : textes génériques inchangés", textesEvenement(ramadan, "2026-11-22").titre === "Bons plans Ramadan au Maroc");

  const maintenant = Date.parse("2026-11-30T12:00:00Z");
  const age = (minutes: number) => ageVuLe(new Date(maintenant - minutes * 60000).toISOString(), maintenant);
  check("âge vu_le : 59 min", age(59) === "vu chez l'enseigne il y a moins d'une heure");
  check("âge vu_le : 1 h", age(60) === "vu chez l'enseigne il y a 1 h");
  check("âge vu_le : 23 h 59", age(23 * 60 + 59) === "vu chez l'enseigne il y a 23 h");
  check("âge vu_le : 24 h", age(24 * 60) === "vu chez l'enseigne il y a 1 j");
  check("âge vu_le : 47 h", age(47 * 60) === "vu chez l'enseigne il y a 1 j");

  check(
    "Black Friday sous 8 deals → phrase d'attente",
    noteEdition(editionBf, 7) === "Les offres arrivent au fil du mois : revenez avant le 27 novembre."
  );
  check("Black Friday à 8 deals → pas de phrase", noteEdition(editionBf, 8) === null);
  check("enseigne à 7 deals actifs → noindex, follow", JSON.stringify(robotsEnseigne(7)) === JSON.stringify({ robots: { index: false, follow: true } }));
  check("enseigne à 8 deals actifs → indexable", JSON.stringify(robotsEnseigne(8)) === "{}");

  const ariane = breadcrumbJsonLd([{ nom: "Accueil", chemin: "/" }, { nom: "Maison", chemin: "/categorie/maison" }, { nom: "Un deal" }]);
  check("BreadcrumbList : 3 maillons numérotés 1..3", ariane.itemListElement.map((m) => m.position).join(",") === "1,2,3");
  check("BreadcrumbList : dernier maillon sans URL", !("item" in ariane.itemListElement[2]!));

  const index = indexXml([
    { loc: "https://fidwastafid.com/sitemap-hubs.xml", lastmod: "2026-11-22T10:00:00.000Z" },
    { loc: "https://fidwastafid.com/sitemap-deals.xml" },
  ]);
  check("sitemap index : balise sitemapindex", index.includes("<sitemapindex xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">"));
  check("sitemap index : renvoie vers les deux sous-sitemaps", index.includes("/sitemap-hubs.xml</loc>") && index.includes("/sitemap-deals.xml</loc>"));
  check("sitemap index : lastmod seulement quand il existe", (index.match(/<lastmod>/g) ?? []).length === 1);
  check(
    "plusRecent : date maximale, ignore les absentes",
    plusRecent(["2026-11-01T00:00:00Z", undefined, "2026-11-20T00:00:00Z"]) === "2026-11-20T00:00:00.000Z"
  );
}

/** Export CSV admin (lot DATA-1) : séparateur, virgule décimale, échappement, accents. */
function checkExportCsv() {
  console.log("\nExport CSV — format");
  const colonnes: ColonneExport[] = [
    { cle: "titre", entete: "Produit", type: "texte" },
    { cle: "prix", entete: "Prix (MAD)", type: "nombre" },
    { cle: "disponible", entete: "Disponible", type: "booleen" },
    { cle: "jour", entete: "Dernier relevé", type: "date" },
  ];
  check("BOM UTF-8", BOM === "﻿");
  check("en-têtes en français, séparés par « ; »", ligneEntetes(colonnes) === "Produit;Prix (MAD);Disponible;Dernier relevé\r\n");
  check(
    "ligne : accents gardés, virgule décimale, oui/non, date JJ/MM/AAAA",
    ligneCsv({ titre: "Crème hydratante", prix: "1299.50", disponible: true, jour: "02/12/2026" }, colonnes) ===
      "Crème hydratante;1299,50;oui;02/12/2026\r\n"
  );
  check("cellule avec « ; » ou guillemets → entre guillemets, guillemets doublés", cellule('Lot "2" ; noir') === '"Lot ""2"" ; noir"');
  check("cellule avec retour à la ligne → entre guillemets", cellule("a\nb") === '"a\nb"');
  check("valeur nulle → cellule vide", formaterValeur(null, "nombre") === "" && formaterValeur(undefined, "texte") === "");
  check("booléen faux → non", formaterValeur(false, "booleen") === "non");
}

/** analytique.calendrier_evenements (migration 0045) = éditions et jours J de content/hubs.ts, rien d'inventé. */
function checkCalendrierAnalytique() {
  console.log("\nCalendrier analytique — concordance avec content/hubs.ts");
  const sql = readFileSync(new URL("../../../packages/db/migrations/0045_analytique.sql", import.meta.url), "utf8");
  const bloc = sql.split("insert into analytique.calendrier_evenements")[1]!.split(";")[0]!;
  const lignes = [...bloc.matchAll(/\('((?:[^']|'')*)', '([^']+)', '(\d{4}-\d{2}-\d{2})', '(\d{4}-\d{2}-\d{2})', (true|false), (\d{4})\)/g)]
    .map((m) => [m[1]!.replace(/''/g, "'"), m[2], m[3], m[4], m[5], m[6]].join("|"))
    .sort();
  const attendu: string[] = [];
  for (const ev of HUBS_EVENEMENTS) {
    const lunaire = ev.joursJ[0]?.lunaire ?? false;
    for (const ed of ev.editions) attendu.push([ev.nom, ev.slug, ed.debut, ed.fin, String(lunaire), ed.debut.slice(0, 4)].join("|"));
    for (const j of ev.joursJ) attendu.push([j.nom ?? ev.nom, ev.slug, j.date, j.date, String(j.lunaire), j.date.slice(0, 4)].join("|"));
  }
  attendu.sort();
  check(`${attendu.length} lignes, identiques à hubs.ts`, lignes.length === attendu.length && lignes.join("\n") === attendu.join("\n"));
}

/** analytique.runs_doublons (migration 0047) = RUNS_DOUBLONS de apps/pipeline/_lib/seriesSources.mjs. */
function checkRunsDoublons() {
  console.log("\nRuns doublons — concordance SQL et pipeline");
  const sql = readFileSync(new URL("../../../packages/db/migrations/0047_indicateurs_fiabilite.sql", import.meta.url), "utf8");
  const bloc = sql.split("insert into analytique.runs_doublons")[1]!.split(";")[0]!;
  const enSql = [...bloc.matchAll(/\((\d+), '(\d{4}-\d{2}-\d{2})', '((?:[^']|'')*)'\)/g)]
    .map((m) => [m[1], m[2], m[3]!.replace(/''/g, "'")].join("|"))
    .sort();
  const mjs = readFileSync(new URL("../../pipeline/_lib/seriesSources.mjs", import.meta.url), "utf8");
  const enJs = [...mjs.matchAll(/runId: "(\d+)",\s*jour: "(\d{4}-\d{2}-\d{2})",\s*motif:\s*"([^"]*)"/g)]
    .map((m) => [m[1], m[2], m[3]].join("|"))
    .sort();
  check(`${enJs.length} run(s), identiques des deux côtés`, enJs.length > 0 && enSql.join("\n") === enJs.join("\n"));
}
