import { withTransaction, closePool, query, getPool, type PoolClient } from "@fidwastafid/db";
import { CAS_CONTENU_EXCLU, CATEGORIES, contenuExclu, generatePublicId, jourMaroc, MOTIF_CONTENU_EXCLU, type Deal } from "@fidwastafid/schemas";
import { purgerImages, DELAI_JOURS_PURGE_IMAGES, UTILISATEUR_SYSTEME_ID } from "../../pipeline/purger-images.mjs";
import { purgerLignes, DELAI_JOURS_PURGE_LIGNES } from "../../pipeline/purger-lignes.mjs";
import { expirerPublies } from "../../pipeline/_lib/expirerPublies.mjs";
import { appliquer as appliquerDisparus, chargerCandidats } from "../../pipeline/_lib/verifierDisparus.mjs";
import { chargerEnLigne } from "@fidwastafid/ingestion";
import { marquerReleves } from "../../pipeline/_lib/vuLe.mjs";
import { appliquerPublicationAuto, VERSION_REGLES } from "../../pipeline/_lib/publicationAuto.mjs";
import { ligneARattraper, rattraperImage } from "../../pipeline/_lib/rattrapageImage.mjs";
import { ecrireArchiveEtTrace } from "../../pipeline/_lib/traceScraper.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { lienCanoniqueSql } from "../../pipeline/_lib/lienCarrefour.mjs";
import { lireResume } from "../../pipeline/_lib/resumeRun.mjs";
import { enregistrerRun } from "../../pipeline/_lib/pipelineRuns.mjs";
import { GET as getSitemapIndex } from "../src/app/sitemap.xml/route.js";
import { GET as getSitemapHubs } from "../src/app/sitemap-hubs.xml/route.js";
import { GET as getSitemapDeals } from "../src/app/sitemap-deals.xml/route.js";
import { fetchDealsEvenement, categoriesFiltre, compterCategories, compterEnseignes } from "../src/app/api/v1/_lib/hubs.js";
import { fetchDealsLies, fetchPromosMemeCategorie, LIMITE_PROMOS_MEME_CATEGORIE } from "../src/app/api/v1/_lib/dealsLies.js";
import { DEAL_FROM, DEAL_SELECT, fetchCibleDoublon, fetchCibleFusion } from "../src/app/api/v1/_lib/deals.js";
import { CONDITION_ACTIF } from "../src/app/api/v1/_lib/hubs.js";
import { resolveDealImageKey } from "../src/app/img/deals/_lib/lookup.js";
import { annuler, diffuser } from "../src/app/api/v1/_lib/diffusion.js";
import { PUBLIC_IDS_FIXTURES, PUBLIC_ID_INEXISTANT } from "./fixtures.js";
import { POST as postDeal, GET as getDealsList } from "../src/app/api/v1/deals/route.js";
import { GET as getCompte } from "../src/app/api/v1/deals/compte/route.js";
import { reglerDureeCorpus } from "../src/lib/recherche/corpus.js";
import { GET as getDeal } from "../src/app/api/v1/deals/[publicId]/route.js";
import { POST as postVote, DELETE as deleteVote } from "../src/app/api/v1/deals/[publicId]/votes/route.js";
import { GET as getMesVotes } from "../src/app/api/v1/deals/mes-votes/route.js";
import {
  POST as postComment,
  GET as getComments,
} from "../src/app/api/v1/deals/[publicId]/commentaires/route.js";
import { GET as getMe, PATCH as patchMe } from "../src/app/api/v1/me/route.js";
import { PATCH as patchAdminDeal, DELETE as deleteAdminDeal } from "../src/app/api/v1/admin/deals/[publicId]/route.js";
import { POST as postRestaurer } from "../src/app/api/v1/admin/deals/[publicId]/restaurer/route.js";
import { GET as getMemoireCuration } from "../src/app/api/v1/admin/memoire-curation/route.js";
import { POST as postLeverMemoire } from "../src/app/api/v1/admin/memoire-curation/[id]/lever/route.js";
import { GET as getAdminDeals } from "../src/app/api/v1/admin/deals/route.js";
import { GET as getAdminDealsCompte } from "../src/app/api/v1/admin/deals/compte/route.js";
import { GET as getAdminExport } from "../src/app/api/v1/admin/export/route.js";
import { exporterCsv, PLAFOND_EXPORT } from "../src/app/api/v1/_lib/export.js";
import { POST as postBulk } from "../src/app/api/v1/admin/deals/bulk/route.js";
import { POST as postImageDepuisLien } from "../src/app/api/v1/admin/deals/[publicId]/image-depuis-lien/route.js";
import { GET as getDealImage, POST as postDealImage } from "../src/app/api/v1/admin/deals/[publicId]/image/route.js";
import { GET as getImgProxy } from "../src/app/img/deals/[publicId]/route.js";
import { GET as getOgImage } from "../src/app/img/deals/[publicId]/[version]/og.jpg/route.js";
import { fetchRelevesDeal } from "../src/app/api/v1/_lib/historiquePrix.js";
import { calculerHistorique } from "../src/lib/historiquePrix.js";
import { installerStockageSimule } from "./stockageSimule.js";

/**
 * Tests d'intégration (plan v2, Phase 3 : "soumission, validation, vote") —
 * contre un vrai Postgres (service CI) et un vrai JWT Supabase (projet de
 * dev). Appelle les handlers de route directement (pas de serveur HTTP à
 * démarrer) : nos routes ne touchent que `Request`/`NextResponse`, aucune
 * API liée au contexte de requête Next.js (cookies()/headers()) — portable
 * hors du runtime Next.
 *
 * Job CI séparé de "quality" (voir .github/workflows/ci.yml) : si Supabase
 * dev est en pause (free tier), ce script échoue avec un message explicite
 * plutôt qu'une erreur réseau opaque.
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

function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} manquant — requis pour les tests d'intégration.`);
  return value;
}

/**
 * Suffixe de diagnostic pour les assertions sur l'e-mail de /me.
 *
 * Avant le correctif du 24/07/2026 (docs/INCIDENTS.md), une indisponibilité de
 * l'API admin Supabase faisait planter TOUT le script sur un opaque « Email
 * introuvable via l'API admin Supabase. » — sans statut HTTP, sans savoir
 * combien de fois on avait réessayé, ni à quelle étape du scénario.
 *
 * Désormais /me se dégrade (200 + `emailIndisponible`), la suite du scénario
 * s'exécute, et l'échec dit : l'étape, le statut HTTP de la réponse /me, et où
 * lire le statut amont réel + le nombre de tentatives (lignes `[supabase-admin]`
 * du wrapper, juste au-dessus dans ce même log).
 *
 * On ne masque PAS l'échec pour autant : l'assertion reste rouge. Masquer un
 * flake est la version CI du fallback silencieux qu'on vient de supprimer.
 */
function diagnosticEmail(
  etape: string,
  statutHttp: number,
  body: { email?: string; emailIndisponible?: boolean }
): string {
  if (typeof body.email === "string" && body.email.length > 0) return "";
  if (body.emailIndisponible) {
    return (
      ` [ÉCHEC AMONT — étape « ${etape} » : /me a répondu ${statutHttp} avec emailIndisponible=true.` +
      ` L'API admin Supabase était indisponible ; statut amont réel + nombre de tentatives dans les lignes` +
      ` "[supabase-admin]" ci-dessus. Le profil a bien été rendu sans l'e-mail (dégradation voulue).]`
    );
  }
  return ` [ÉCHEC — étape « ${etape} » : /me a répondu ${statutHttp}, e-mail absent SANS emailIndisponible —` +
    ` ce n'est donc pas une panne amont, mais une régression du contrat /me.]`;
}

async function getRealAccessToken(): Promise<{ token: string; userId: string }> {
  const supabaseUrl = readEnv("SUPABASE_URL");
  // Migration clés API Supabase terminée (19/07/2026,
  // docs/MIGRATION-CLES-SUPABASE.md) — plus de fallback vers l'ancienne clé
  // anon, désactivée côté Dashboard Supabase.
  const projectKey = readEnv("SUPABASE_PUBLISHABLE_KEY");
  const email = readEnv("TEST_USER_EMAIL");
  const password = readEnv("TEST_USER_PASSWORD");

  // Deux causes d'échec bien distinctes à ce stade, longtemps confondues
  // sous le même message générique (incident CI du 19/07/2026 : 18 runs
  // rouges d'affilée, diagnostiqués à coup de fouille de logs faute de
  // distinguer les deux) :
  // - le `fetch` lui-même échoue (DNS/connexion/timeout) -> le projet
  //   Supabase de dev est probablement en pause (free tier) ;
  // - le `fetch` aboutit mais renvoie 401/403 -> la clé API elle-même est
  //   absente, invalide ou révoquée (ex. secret GitHub manquant après une
  //   migration de clés, ou clé legacy désactivée côté Dashboard) — un
  //   redémarrage du projet ne change rien, il faut vérifier les secrets.
  const SUPABASE_DOWN_MESSAGE =
    "Supabase dev inaccessible : projet probablement en pause, le réveiller sur supabase.com.";

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: projectKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch (err) {
    throw new Error(`${SUPABASE_DOWN_MESSAGE} (${(err as Error).message})`);
  }

  if (!response.ok) {
    let detail = "";
    try {
      const errBody = (await response.json()) as { message?: string; error?: string; error_description?: string };
      detail = errBody.message || errBody.error_description || errBody.error || "";
    } catch {
      // Corps d'erreur non-JSON — le statut HTTP seul reste informatif.
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `Clé API Supabase rejetée (HTTP ${response.status}${detail ? ` — ${detail}` : ""}) : ` +
          "SUPABASE_PUBLISHABLE_KEY est absente, invalide ou révoquée côté secrets GitHub " +
          "— vérifie Settings > Secrets and variables > Actions, pas la peine de réveiller le projet Supabase."
      );
    }
    throw new Error(`${SUPABASE_DOWN_MESSAGE} (HTTP ${response.status}${detail ? ` — ${detail}` : ""})`);
  }

  const data = (await response.json()) as { access_token?: string; user?: { id?: string } };
  if (!data.access_token || !data.user?.id) {
    throw new Error(
      `${SUPABASE_DOWN_MESSAGE} Ou identifiants de test invalides (réponse sans access_token/user.id).`
    );
  }
  return { token: data.access_token, userId: data.user.id };
}

function authedRequest(url: string, token: string | null, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  return new Request(url, { ...init, headers });
}

/**
 * Distinct de authedRequest() : un corps FormData a besoin que fetch/undici
 * pose lui-même le Content-Type multipart avec boundary — authedRequest()
 * forcerait "application/json" dès qu'un corps est présent sans en-tête
 * explicite, ce qui casserait le parsing multipart côté route.
 */
function authedFormRequest(url: string, token: string, formData: FormData, extraHeaders: HeadersInit = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, ...extraHeaders },
    body: formData,
  });
}

/** Fixtures du lot 7 — les quatre situations de localisation d'un deal.
 *  Catégorie isolée : les vérifications restent vraies quel que soit le
 *  contenu réel de la base. */
const CATEGORIE_LOCALISATION = "Gaming";
const DEAL_EN_LIGNE = PUBLIC_IDS_FIXTURES.dealEnLigne;
const DEAL_NATIONAL = PUBLIC_IDS_FIXTURES.dealNational;
const DEAL_CASA = PUBLIC_IDS_FIXTURES.dealCasablanca;
const DEAL_RABAT = PUBLIC_IDS_FIXTURES.dealRabat;
const DEALS_LOCALISATION: [string, string | null, string][] = [
  [DEAL_EN_LIGNE, null, "en_ligne"],
  [DEAL_NATIONAL, "National", "physique"],
  [DEAL_CASA, "Casablanca", "physique"],
  [DEAL_RABAT, "Rabat", "physique"],
];

const ENSEIGNE_SLUG = "test-integration";
const DEAL_PUBLIC_ID = PUBLIC_IDS_FIXTURES.dealPrincipal;

// 1x1 PNG transparent minimal — juste assez pour que sharp le décode et que
// le sniffing magic bytes le reconnaisse comme un vrai PNG. Module-scope :
// réutilisé par la soumission publique avec photo (POST /api/v1/deals) et
// par l'upload manuel admin (POST /api/v1/admin/deals/:publicId/image).
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const TINY_PNG_BUFFER = Buffer.from(TINY_PNG_BASE64, "base64");
// Fixture pure DB, jamais authentifié — sert uniquement à occuper un pseudo
// pour tester le rejet d'un doublon (contrainte unique users.pseudo, migration 0006).
const AUTRE_USER_ID = "00000000-0000-4000-8000-000000000042";
const AUTRE_PSEUDO = "PseudoDejaPris";

async function seedFixtures(userId: string): Promise<void> {
  await withTransaction(async (client) => {
    await client.query(
      `insert into users (id, public_id, pseudo) values ($1, $2, 'IntegrationTest')
       on conflict (id) do nothing`,
      [userId, PUBLIC_IDS_FIXTURES.utilisateurTest]
    );
    await client.query(
      `insert into users (id, public_id, pseudo) values ($1, $2, $3)
       on conflict (id) do nothing`,
      [AUTRE_USER_ID, PUBLIC_IDS_FIXTURES.utilisateurAutre, AUTRE_PSEUDO]
    );
    await client.query(`insert into enseignes (slug, nom) values ($1, 'Test Integration') on conflict (slug) do nothing`, [
      ENSEIGNE_SLUG,
    ]);
    // Projet de dev/test uniquement — nécessaire pour exercer PATCH
    // /api/v1/admin/deals/:publicId (motifRejet, édition curateur des
    // champs terrain) avec le même utilisateur/JWT que le reste du fichier.
    await client.query(`insert into admins (id) values ($1) on conflict (id) do nothing`, [userId]);
    // Ce fichier soumet plus de deals authentifiés (6) que la limite de
    // RATE_LIMITS.soumission (5/heure, apps/web/_lib/rateLimit.ts) — sans
    // ce reset, une ré-exécution locale rapprochée (ou un run précédent
    // dans la même fenêtre) fait échouer la soumission valide avec un faux
    // 429 sans rapport avec ce qui est testé ici.
    await client.query(`delete from rate_limits where cle like 'soumission:%'`);
  });

  const enseigneRows = await query<{ id: number }>("select id from enseignes where slug = $1", [ENSEIGNE_SLUG]);
  const enseigneId = enseigneRows[0]?.id;
  if (!enseigneId) throw new Error("Fixture enseigne introuvable après insertion.");

  await query(
    `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, submitter_id, score)
     values ($1, 'Deal test intégration', $2, 'Autre', 'physique', 1, 'publie', $3, 0)
     on conflict (public_id) do update set score = 0`,
    [DEAL_PUBLIC_ID, enseigneId, userId]
  );

  // Quatre deals publiés couvrant les quatre situations de localisation
  // (lot 7) : en ligne sans ville, national, et deux villes distinctes. Ils
  // partagent une catégorie à part pour ne pas dépendre du contenu réel de
  // la base — les vérifications ci-dessous portent sur l'APPARTENANCE de ces
  // quatre-là, jamais sur des totaux absolus.
  for (const [publicId, ville, type] of DEALS_LOCALISATION) {
    await query(
      `insert into deals (public_id, titre, enseigne_id, ville, categorie, type, prix_promo, statut, submitter_id, score)
       values ($1, $2, $3, $4, $5, $6, 1, 'publie', $7, 0)
       on conflict (public_id) do update set ville = excluded.ville, type = excluded.type, statut = 'publie'`,
      [publicId, `Localisation ${publicId}`, enseigneId, ville, CATEGORIE_LOCALISATION, type, userId]
    );
  }
}

async function main() {
  // Recherche en mémoire (RECH-1b) : ces tests insèrent des offres puis les cherchent aussitôt ;
  // le corpus est donc relu à chaque recherche (en production : au plus toutes les 60 secondes).
  reglerDureeCorpus(0);
  const { token, userId } = await getRealAccessToken();
  console.log(`JWT Supabase dev obtenu (user ${userId}).`);

  // Stockage simulé en mémoire (DATA-3a) : la connexion ci-dessus reste réelle, mais plus aucune écriture ni lecture
  // n'atteint le bucket deals-images. Un appel de stockage non servi par la simulation fait échouer l'essai.
  const stockage = installerStockageSimule(readEnv("SUPABASE_URL"));

  await seedFixtures(userId);

  // Next.js appelle toujours les routes avec un contexte, même sans segment
  // dynamique — { params: Promise<{}> } (cf. .next/types générés).
  const noParams = { params: Promise.resolve({}) };

  console.log("\nsoumission — POST /api/v1/deals");
  const submitRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", token, {
      method: "POST",
      headers: { "x-turnstile-token": "test" },
      body: JSON.stringify({
        titre: "Deal soumis par le test d'intégration",
        enseigneSlug: ENSEIGNE_SLUG,
        categorie: "Autre",
        type: "physique",
        prixPromo: 42,
      }),
    }),
    noParams
  );
  const submitBody = (await submitRes.json()) as {
    statut?: string;
    enseigneNom?: string;
    submitterPseudo?: string | null;
  };
  check("soumission valide -> 201", submitRes.status === 201);
  check("soumission valide -> statut en_attente", submitBody.statut === "en_attente");
  check("soumission valide -> enseigneNom résolu depuis la table enseignes", submitBody.enseigneNom === "Test Integration");
  check("soumission valide -> submitterPseudo résolu depuis la table users", submitBody.submitterPseudo === "IntegrationTest");

  console.log("\nvalidation — corps invalide et absence d'authentification");
  const invalidRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", token, {
      method: "POST",
      headers: { "x-turnstile-token": "test" },
      body: JSON.stringify({
        titre: "Deal en ligne sans lien",
        enseigneSlug: ENSEIGNE_SLUG,
        categorie: "Autre",
        type: "en_ligne",
        prixPromo: 10,
      }),
    }),
    noParams
  );
  check("soumission en_ligne sans lien -> 400 VALIDATION_ERROR", invalidRes.status === 400);

  const noAuthRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", null, {
      method: "POST",
      body: JSON.stringify({
        titre: "Deal sans auth",
        enseigneSlug: ENSEIGNE_SLUG,
        categorie: "Autre",
        type: "physique",
        prixPromo: 10,
      }),
    }),
    noParams
  );
  check("soumission sans token -> 401 UNAUTHENTICATED", noAuthRes.status === 401);

  // Ce bloc soumet à lui seul 4 deals authentifiés, en plus des 2 du bloc
  // précédent — un deuxième reset garde chaque bloc sous la limite de
  // RATE_LIMITS.soumission (5/heure) sans avoir à fusionner des scénarios
  // de validation distincts en un seul appel.
  await query(`delete from rate_limits where cle like 'soumission:%'`);

  console.log("\nsoumission terrain — nomVendeur/adresse/lienMaps/whatsapp (CONTRAT-V1 §3/§4, amendement 18/07/2026)");

  const terrainRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", token, {
      method: "POST",
      headers: { "x-turnstile-token": "test" },
      body: JSON.stringify({
        titre: "Hanout test intégration",
        categorie: "Autre",
        type: "physique",
        prixPromo: 15,
        nomVendeur: "Hanout Test",
        adresse: "12 Rue Test, Casablanca",
        lienMaps: "https://www.google.com/maps/place/Hanout+Test",
        // Format humain réel (espaces), pas la forme déjà propre — bug prod
        // du 19/07/2026 : ce format faisait échouer toute la soumission.
        whatsappContact: "06 12 34 56 78",
        whatsappPublic: true,
      }),
    }),
    noParams
  );
  const terrainBody = (await terrainRes.json()) as {
    publicId?: string;
    nomVendeur?: string;
    adresse?: string;
    lienMaps?: string;
    whatsappContact?: string;
  };
  check("soumission terrain valide -> 201", terrainRes.status === 201);
  check("soumission terrain -> nomVendeur conservé", terrainBody.nomVendeur === "Hanout Test");
  check("soumission terrain -> adresse conservée", terrainBody.adresse === "12 Rue Test, Casablanca");
  check(
    "soumission terrain -> lienMaps conservé",
    terrainBody.lienMaps === "https://www.google.com/maps/place/Hanout+Test"
  );
  check("soumission terrain -> whatsappContact normalisé en +212", terrainBody.whatsappContact === "+212612345678");
  const terrainPublicId = terrainBody.publicId;
  if (!terrainPublicId) throw new Error("publicId du deal terrain manquant après soumission.");

  const lienMapsInvalideRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", token, {
      method: "POST",
      headers: { "x-turnstile-token": "test" },
      body: JSON.stringify({
        titre: "Deal lienMaps invalide",
        categorie: "Autre",
        type: "physique",
        prixPromo: 15,
        lienMaps: "https://example.com/maps/place/Faux",
      }),
    }),
    noParams
  );
  const lienMapsInvalideBody = (await lienMapsInvalideRes.json()) as { error?: { fields?: Record<string, string> } };
  check("lienMaps hors liste blanche -> 400 VALIDATION_ERROR", lienMapsInvalideRes.status === 400);
  check(
    "lienMaps invalide -> détail du champ fautif fourni (fields)",
    typeof lienMapsInvalideBody.error?.fields?.lienMaps === "string"
  );

  const whatsappSansNumeroRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", token, {
      method: "POST",
      headers: { "x-turnstile-token": "test" },
      body: JSON.stringify({
        titre: "Deal whatsappPublic sans numéro",
        categorie: "Autre",
        type: "physique",
        prixPromo: 15,
        whatsappPublic: true,
      }),
    }),
    noParams
  );
  check("whatsappPublic=true sans whatsappContact -> 400 VALIDATION_ERROR", whatsappSansNumeroRes.status === 400);

  // Troisième reset — ce bloc ajoute encore 2 soumissions authentifiées
  // (normalisation whatsapp + variante lienMaps), au-delà des 4 déjà faites
  // dans le bloc "soumission terrain" ci-dessus (limite 5/heure).
  await query(`delete from rate_limits where cle like 'soumission:%'`);

  console.log("\nnormalisation whatsapp — tirets, points, format international espacé");
  const whatsappTiretsRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", token, {
      method: "POST",
      headers: { "x-turnstile-token": "test" },
      body: JSON.stringify({
        titre: "Deal whatsapp tirets",
        categorie: "Autre",
        type: "physique",
        prixPromo: 15,
        whatsappContact: "0612-345-678",
        whatsappPublic: true,
      }),
    }),
    noParams
  );
  const whatsappTiretsBody = (await whatsappTiretsRes.json()) as { whatsappContact?: string };
  check(
    "whatsapp avec tirets -> normalisé en +212612345678",
    whatsappTiretsBody.whatsappContact === "+212612345678"
  );

  const lienMapsGoogleComRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", token, {
      method: "POST",
      headers: { "x-turnstile-token": "test" },
      body: JSON.stringify({
        titre: "Deal lienMaps maps.google.com",
        categorie: "Autre",
        type: "physique",
        prixPromo: 15,
        lienMaps: "https://maps.google.com/maps?q=Test&ll=33.5,-7.6",
      }),
    }),
    noParams
  );
  check("lienMaps maps.google.com -> 201 (variante réelle de partage)", lienMapsGoogleComRes.status === 201);

  // Quatrième reset — le bloc "soumission avec photo" ci-dessous ajoute 3
  // soumissions authentifiées (1 valide + 2 rejetées), au-delà de celles
  // déjà comptabilisées dans les blocs précédents (limite 5/heure).
  await query(`delete from rate_limits where cle like 'soumission:%'`);

  console.log("\nsoumission avec photo — multipart/form-data (CONTRAT-V1 §4/§6)");

  const photoForm = new FormData();
  photoForm.append("titre", "Deal avec photo test intégration");
  photoForm.append("categorie", "Autre");
  photoForm.append("type", "physique");
  photoForm.append("prixPromo", "42");
  photoForm.append("image", new File([TINY_PNG_BUFFER], "photo.png", { type: "image/png" }));

  const photoRes = await postDeal(
    authedFormRequest("http://localhost/api/v1/deals", token, photoForm, { "x-turnstile-token": "test" }),
    noParams
  );
  const photoBody = (await photoRes.json()) as { publicId?: string; imageKey?: string; statut?: string };
  check("soumission avec photo valide -> 201", photoRes.status === 201);
  check("soumission avec photo valide -> statut en_attente", photoBody.statut === "en_attente");
  const photoPublicId = photoBody.publicId;
  if (!photoPublicId) throw new Error("publicId manquant après soumission avec photo.");
  check("soumission avec photo valide -> imageKey peuplé", photoBody.imageKey === `deals/${photoPublicId}.webp`);

  const photoPublique = await getImgProxy(new Request(`http://localhost/img/deals/${photoPublicId}`), {
    params: Promise.resolve({ publicId: photoPublicId }),
  });
  check("photo d'une soumission en attente : non exposée par /img -> 404", photoPublique.status === 404);
  const photoProxyRes = await getDealImage(authedRequest(`http://localhost/api/v1/admin/deals/${photoPublicId}/image`, token), {
    params: Promise.resolve({ publicId: photoPublicId }),
  });
  check("photo soumise servie à l'admin -> 200", photoProxyRes.status === 200);
  check(
    "photo soumise servie à l'admin -> content-type webp",
    photoProxyRes.headers.get("content-type") === "image/webp"
  );

  console.log("\nsoumission avec photo — cas d'erreur (rouge -> vert : aucun deal créé)");

  const TITRE_PHOTO_INVALIDE = "Deal photo invalide test intégration";
  const invalidPhotoForm = new FormData();
  invalidPhotoForm.append("titre", TITRE_PHOTO_INVALIDE);
  invalidPhotoForm.append("categorie", "Autre");
  invalidPhotoForm.append("type", "physique");
  invalidPhotoForm.append("prixPromo", "10");
  invalidPhotoForm.append(
    "image",
    new File([Buffer.from("pas une image, juste du texte.")], "malware.jpg", { type: "image/jpeg" })
  );
  const invalidPhotoRes = await postDeal(
    authedFormRequest("http://localhost/api/v1/deals", token, invalidPhotoForm, { "x-turnstile-token": "test" }),
    noParams
  );
  check("soumission photo magic bytes invalides -> 400 VALIDATION_ERROR", invalidPhotoRes.status === 400);
  const dealsPhotoInvalide = await query<{ id: string }>("select id from deals where titre = $1", [
    TITRE_PHOTO_INVALIDE,
  ]);
  check("photo invalide -> aucun deal créé", dealsPhotoInvalide.length === 0);

  const TITRE_PHOTO_TROP_GROSSE = "Deal photo trop grosse test intégration";
  const oversizedPhotoForm = new FormData();
  oversizedPhotoForm.append("titre", TITRE_PHOTO_TROP_GROSSE);
  oversizedPhotoForm.append("categorie", "Autre");
  oversizedPhotoForm.append("type", "physique");
  oversizedPhotoForm.append("prixPromo", "10");
  oversizedPhotoForm.append(
    "image",
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], "trop-gros.png", { type: "image/png" })
  );
  const oversizedPhotoRes = await postDeal(
    authedFormRequest("http://localhost/api/v1/deals", token, oversizedPhotoForm, { "x-turnstile-token": "test" }),
    noParams
  );
  check("soumission photo > 5 Mo -> 400 VALIDATION_ERROR", oversizedPhotoRes.status === 400);
  const dealsPhotoTropGrosse = await query<{ id: string }>("select id from deals where titre = $1", [
    TITRE_PHOTO_TROP_GROSSE,
  ]);
  check("photo trop volumineuse -> aucun deal créé", dealsPhotoTropGrosse.length === 0);

  console.log("\nexposition whatsapp — absente en public si non consentie, présente si consentie");

  const dealPriveRes = await postDeal(
    authedRequest("http://localhost/api/v1/deals", token, {
      method: "POST",
      headers: { "x-turnstile-token": "test" },
      body: JSON.stringify({
        titre: "Deal whatsapp non public",
        categorie: "Autre",
        type: "physique",
        prixPromo: 15,
        whatsappContact: "+212612345678",
        whatsappPublic: false,
      }),
    }),
    noParams
  );
  const dealPriveBody = (await dealPriveRes.json()) as { publicId?: string };
  const dealPrivePublicId = dealPriveBody.publicId;
  if (!dealPrivePublicId) throw new Error("publicId du deal privé manquant après soumission.");

  // Publie les deux deals — statut en_attente n'est jamais visible sans auth
  // (GET /api/v1/deals/:publicId public exige publie|expire).
  await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie" }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${dealPrivePublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie" }),
    }),
    { params: Promise.resolve({ publicId: dealPrivePublicId }) }
  );

  const lectureConsentieRes = await getDeal(new Request(`http://localhost/api/v1/deals/${terrainPublicId}`), {
    params: Promise.resolve({ publicId: terrainPublicId }),
  });
  const lectureConsentieBody = (await lectureConsentieRes.json()) as { whatsappContact?: string };
  check(
    "lecture publique -> whatsappContact présent quand whatsappPublic=true",
    lectureConsentieBody.whatsappContact === "+212612345678"
  );

  const lectureNonConsentieRes = await getDeal(new Request(`http://localhost/api/v1/deals/${dealPrivePublicId}`), {
    params: Promise.resolve({ publicId: dealPrivePublicId }),
  });
  const lectureNonConsentieBody = (await lectureNonConsentieRes.json()) as Record<string, unknown>;
  check(
    "lecture publique -> whatsappContact absent (pas null) quand whatsappPublic=false",
    !("whatsappContact" in lectureNonConsentieBody)
  );

  console.log("\nPATCH admin — motifRejet + édition curateur des champs terrain");
  const patchRejetRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${dealPrivePublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "rejete", motifRejet: "Photo manquante" }),
    }),
    { params: Promise.resolve({ publicId: dealPrivePublicId }) }
  );
  const patchRejetBody = (await patchRejetRes.json()) as { statut?: string; motifRejet?: string };
  check("PATCH admin motifRejet -> 200", patchRejetRes.status === 200);
  check("PATCH admin motifRejet -> statut rejete", patchRejetBody.statut === "rejete");
  check("PATCH admin motifRejet -> motifRejet conservé", patchRejetBody.motifRejet === "Photo manquante");

  const meAvecRejetRes = await getMe(authedRequest("http://localhost/api/v1/me", token), noParams);
  const meAvecRejetBody = (await meAvecRejetRes.json()) as {
    mesDeals?: { publicId?: string; motifRejet?: string | null }[];
  };
  const dealRejeteDansMe = (meAvecRejetBody.mesDeals ?? []).find((d) => d.publicId === dealPrivePublicId);
  check("GET /me -> motifRejet du deal rejeté visible", dealRejeteDansMe?.motifRejet === "Photo manquante");

  // Motif obligatoire (CONTRAT-V1 §3) — la garantie est côté serveur, le
  // formulaire ne fait que la doubler. Fait générateur : premier rejet réel en
  // prod le 27/07/2026, motif resté NULL.
  console.log("\nPATCH admin — un rejet sans motif est refusé");
  const rejetSansMotifRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "rejete" }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  const rejetSansMotifBody = (await rejetSansMotifRes.json()) as { error?: { fields?: Record<string, string> } };
  check("rejet sans motif -> 400 VALIDATION_ERROR", rejetSansMotifRes.status === 400);
  check(
    "rejet sans motif -> champ fautif désigné (fields.motifRejet)",
    typeof rejetSansMotifBody.error?.fields?.motifRejet === "string"
  );

  const motifVideRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "rejete", motifRejet: "  " }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  check("rejet avec motif vide -> 400 (plancher min(3) du schéma)", motifVideRes.status === 400);

  // L'obligation porte sur l'état RÉSULTANT : un deal déjà rejeté ET déjà
  // motivé n'a pas à renvoyer son motif à chaque édition ultérieure.
  const rejetDejaMotiveRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${dealPrivePublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "rejete" }),
    }),
    { params: Promise.resolve({ publicId: dealPrivePublicId }) }
  );
  const rejetDejaMotiveBody = (await rejetDejaMotiveRes.json()) as { motifRejet?: string };
  check("deal déjà rejeté et motivé, PATCH sans motif -> 200", rejetDejaMotiveRes.status === 200);
  check("motif existant préservé", rejetDejaMotiveBody.motifRejet === "Photo manquante");

  console.log("\nbulk — un rejet groupé sans motif est refusé (l'endpoint n'est pas une porte de sortie)");
  const bulkSansMotifRes = await postBulk(
    authedRequest("http://localhost/api/v1/admin/deals/bulk", token, {
      method: "POST",
      body: JSON.stringify({ publicIds: [dealPrivePublicId], statut: "rejete" }),
    }),
    noParams
  );
  check("bulk rejete sans motif -> 400", bulkSansMotifRes.status === 400);

  const bulkAvecMotifRes = await postBulk(
    authedRequest("http://localhost/api/v1/admin/deals/bulk", token, {
      method: "POST",
      body: JSON.stringify({ publicIds: [dealPrivePublicId], statut: "rejete", motifRejet: "Doublon" }),
    }),
    noParams
  );
  const bulkAvecMotifBody = (await bulkAvecMotifRes.json()) as { updated?: string[] };
  check("bulk rejete avec motif -> 200", bulkAvecMotifRes.status === 200);
  check("bulk rejete avec motif -> deal traité", (bulkAvecMotifBody.updated ?? []).includes(dealPrivePublicId));
  const motifApresBulk = await query<{ motif_rejet: string | null }>(
    "select motif_rejet from deals where public_id = $1",
    [dealPrivePublicId]
  );
  check("bulk rejete -> motif écrit en base", motifApresBulk[0]?.motif_rejet === "Doublon");

  const bulkPublieRes = await postBulk(
    authedRequest("http://localhost/api/v1/admin/deals/bulk", token, {
      method: "POST",
      body: JSON.stringify({ publicIds: [dealPrivePublicId], statut: "publie" }),
    }),
    noParams
  );
  check("bulk publie sans motif -> 200 (l'obligation ne vaut que pour rejete)", bulkPublieRes.status === 200);

  console.log(
    "\nPATCH admin — édition curateur complète (CONTRAT-V1 §3/§4, troisième amendement conscient du 19/07/2026)"
  );
  const editRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({
        statut: "publie",
        titre: "Hanout test intégration modifié",
        description: "Nouvelle description du test d'intégration",
        prixPromo: 20,
        prixNormal: 30,
        categorie: "Maison",
        dateFin: "2026-12-31",
        ville: "Rabat",
      }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  const editBody = (await editRes.json()) as {
    titre?: string;
    description?: string;
    prixPromo?: number;
    prixNormal?: number;
    categorie?: string;
    dateFin?: string;
    ville?: string;
  };
  check("édition complète -> 200", editRes.status === 200);
  check("édition complète -> titre modifié", editBody.titre === "Hanout test intégration modifié");
  check("édition complète -> description modifiée", editBody.description === "Nouvelle description du test d'intégration");
  check("édition complète -> prixPromo modifié", editBody.prixPromo === 20);
  check("édition complète -> prixNormal modifié", editBody.prixNormal === 30);
  check("édition complète -> categorie modifiée", editBody.categorie === "Maison");
  check("édition complète -> dateFin modifiée", editBody.dateFin === "2026-12-31");
  check("édition complète -> ville modifiée", editBody.ville === "Rabat");

  const auditRows = await query<{ details: unknown }>(
    "select details from journal_audit where cible_id = $1 and action = 'update_deal' order by created_at desc limit 1",
    [terrainPublicId]
  );
  check("journal_audit -> édition admin tracée (action update_deal)", auditRows.length > 0);

  // Diff fidèle : rejouer le MÊME corps ne doit produire aucun champ modifié.
  // Reproduction exacte de l'entrée #240 du 27/07/2026, mais sur de vrais types
  // pg — ce que le test unitaire de auditDiff.ts ne peut pas faire : les
  // colonnes numeric reviennent en chaîne ("20.00") et sont comparées aux
  // nombres du corps JSON (20).
  console.log("\njournal d'audit — un enregistrement sans changement ne consigne aucun champ");
  const corpsIdentique = JSON.stringify({
    statut: "publie",
    titre: "Hanout test intégration modifié",
    description: "Nouvelle description du test d'intégration",
    prixPromo: 20,
    prixNormal: 30,
    categorie: "Maison",
    dateFin: "2026-12-31",
    ville: "Rabat",
  });
  const rejeuRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: corpsIdentique,
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  check("rejeu à l'identique -> 200", rejeuRes.status === 200);
  const rejeuAudit = await query<{ details: { champs?: Record<string, unknown> } }>(
    "select details from journal_audit where cible_id = $1 and action = 'update_deal' order by created_at desc limit 1",
    [terrainPublicId]
  );
  const champsRejeu = rejeuAudit[0]?.details?.champs ?? {};
  check(
    "rejeu à l'identique -> aucun champ dans le journal (plus de diff fantôme)",
    Object.keys(champsRejeu).length === 0
  );

  // La correction ne doit pas rendre le journal muet, seulement exact.
  const changementReelRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie", prixPromo: 18.5 }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  check("changement réel de prix -> 200", changementReelRes.status === 200);
  const auditChangement = await query<{ details: { champs?: Record<string, { avant?: unknown; apres?: unknown }> } }>(
    "select details from journal_audit where cible_id = $1 and action = 'update_deal' order by created_at desc limit 1",
    [terrainPublicId]
  );
  const champsChangement = auditChangement[0]?.details?.champs ?? {};
  check("changement réel -> prixPromo consigné", "prixPromo" in champsChangement);
  check('changement réel -> avant normalisé en nombre (20, pas "20.00")', champsChangement.prixPromo?.avant === 20);
  check("changement réel -> après consigné", champsChangement.prixPromo?.apres === 18.5);

  console.log("\nédition complète — cohérence physique/en_ligne vérifiée sur l'état résultant (patch + existant)");
  const coherenceViolationRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie", type: "en_ligne" }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  const coherenceViolationBody = (await coherenceViolationRes.json()) as { error?: { fields?: Record<string, string> } };
  check(
    "type en_ligne sans lien existant ni fourni -> 400 VALIDATION_ERROR",
    coherenceViolationRes.status === 400
  );
  check(
    "cohérence violée -> détail du champ fautif fourni (fields.lien)",
    typeof coherenceViolationBody.error?.fields?.lien === "string"
  );

  const typeAvecLienRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie", type: "en_ligne", lien: "https://exemple.ma/produit" }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  const typeAvecLienBody = (await typeAvecLienRes.json()) as { type?: string; lien?: string };
  check("type en_ligne avec lien fourni -> 200", typeAvecLienRes.status === 200);
  check("type en_ligne avec lien fourni -> type modifié", typeAvecLienBody.type === "en_ligne");
  check("type en_ligne avec lien fourni -> lien conservé", typeAvecLienBody.lien === "https://exemple.ma/produit");

  const prixIncoherentRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie", prixPromo: 100, prixNormal: 50 }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  const prixIncoherentBody = (await prixIncoherentRes.json()) as { error?: { fields?: Record<string, string> } };
  check("prixNormal < prixPromo -> 400 VALIDATION_ERROR", prixIncoherentRes.status === 400);
  check(
    "prix incohérent -> détail du champ fautif fourni (fields.prixNormal)",
    typeof prixIncoherentBody.error?.fields?.prixNormal === "string"
  );

  console.log("\nédition complète — enseigneSlug : résolution, déliaison explicite (null), slug inconnu");
  const enseigneSetRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie", enseigneSlug: ENSEIGNE_SLUG }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  const enseigneSetBody = (await enseigneSetRes.json()) as { enseigneSlug?: string; enseigneNom?: string };
  check("enseigneSlug résolu -> 200", enseigneSetRes.status === 200);
  check("enseigneSlug résolu -> enseigneNom peuplé", enseigneSetBody.enseigneNom === "Test Integration");

  const enseigneClearRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie", enseigneSlug: null }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  const enseigneClearBody = (await enseigneClearRes.json()) as Record<string, unknown>;
  check("enseigneSlug: null -> 200 (déliaison explicite)", enseigneClearRes.status === 200);
  check("enseigneSlug déliée -> enseigneSlug absent", !("enseigneSlug" in enseigneClearBody) || enseigneClearBody.enseigneSlug === undefined);

  const enseigneInconnueRes = await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie", enseigneSlug: "slug-qui-nexiste-pas" }),
    }),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  check("enseigneSlug inconnu -> 400 VALIDATION_ERROR", enseigneInconnueRes.status === 400);

  console.log("\nimage-depuis-lien — garde SSRF et cas d'erreur (CONTRAT-V1 §4, troisième amendement conscient)");
  const imgSansLienRes = await postImageDepuisLien(
    authedRequest(`http://localhost/api/v1/admin/deals/${DEAL_PUBLIC_ID}/image-depuis-lien`, token, {
      method: "POST",
    }),
    { params: Promise.resolve({ publicId: DEAL_PUBLIC_ID }) }
  );
  check("image-depuis-lien sur un deal sans lien -> 400", imgSansLienRes.status === 400);

  await patchAdminDeal(
    authedRequest(`http://localhost/api/v1/admin/deals/${DEAL_PUBLIC_ID}`, token, {
      method: "PATCH",
      body: JSON.stringify({ statut: "publie", lien: "http://127.0.0.1:9/produit" }),
    }),
    { params: Promise.resolve({ publicId: DEAL_PUBLIC_ID }) }
  );
  const imgSsrfRes = await postImageDepuisLien(
    authedRequest(`http://localhost/api/v1/admin/deals/${DEAL_PUBLIC_ID}/image-depuis-lien`, token, {
      method: "POST",
    }),
    { params: Promise.resolve({ publicId: DEAL_PUBLIC_ID }) }
  );
  const imgSsrfBody = (await imgSsrfRes.json()) as { error?: { message?: string } };
  check("image-depuis-lien vers une IP privée -> 400 (SSRF bloqué)", imgSsrfRes.status === 400);
  check("image-depuis-lien SSRF -> message d'erreur clair", typeof imgSsrfBody.error?.message === "string");

  const imgNotFoundRes = await postImageDepuisLien(
    authedRequest(`http://localhost/api/v1/admin/deals/${PUBLIC_ID_INEXISTANT}/image-depuis-lien`, token, { method: "POST" }),
    { params: Promise.resolve({ publicId: PUBLIC_ID_INEXISTANT }) }
  );
  check("image-depuis-lien deal inconnu -> 404", imgNotFoundRes.status === 404);

  console.log("\nupload manuel d'image — POST /api/v1/admin/deals/:publicId/image (fallback Jumia)");

  const uploadForm = new FormData();
  uploadForm.append("image", new File([TINY_PNG_BUFFER], "test.png", { type: "image/png" }));
  const uploadRes = await postDealImage(
    authedFormRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}/image`, token, uploadForm),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  const uploadBody = (await uploadRes.json()) as { imageKey?: string };
  check("upload image valide -> 200", uploadRes.status === 200);
  check("upload image valide -> imageKey peuplé", uploadBody.imageKey === `deals/${terrainPublicId}.webp`);

  const proxyRes = await getDealImage(authedRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}/image`, token), {
    params: Promise.resolve({ publicId: terrainPublicId }),
  });
  check("image uploadée servie par le proxy -> 200", proxyRes.status === 200);
  check("image uploadée servie par le proxy -> content-type webp", proxyRes.headers.get("content-type") === "image/webp");

  console.log("\nupload manuel d'image — cas d'erreur (rouge -> vert : chaque cas rejeté distinctement)");

  const oversizedForm = new FormData();
  oversizedForm.append(
    "image",
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], "trop-gros.png", { type: "image/png" })
  );
  const oversizedRes = await postDealImage(
    authedFormRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}/image`, token, oversizedForm),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  check("upload > 5 Mo -> 400 VALIDATION_ERROR", oversizedRes.status === 400);

  const invalidMimeForm = new FormData();
  invalidMimeForm.append(
    "image",
    new File([Buffer.from("MZ ceci n'est pas une image, juste du texte.")], "malware.jpg", { type: "image/jpeg" })
  );
  const invalidMimeRes = await postDealImage(
    authedFormRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}/image`, token, invalidMimeForm),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  check(
    "upload type non reconnu par magic bytes (malgré Content-Type: image/jpeg déclaré) -> 400",
    invalidMimeRes.status === 400
  );

  const missingFileForm = new FormData();
  const missingFileRes = await postDealImage(
    authedFormRequest(`http://localhost/api/v1/admin/deals/${terrainPublicId}/image`, token, missingFileForm),
    { params: Promise.resolve({ publicId: terrainPublicId }) }
  );
  check("upload sans fichier -> 400 VALIDATION_ERROR", missingFileRes.status === 400);

  const uploadNotFoundRes = await postDealImage(
    authedFormRequest(`http://localhost/api/v1/admin/deals/${PUBLIC_ID_INEXISTANT}/image`, token, new FormData()),
    { params: Promise.resolve({ publicId: PUBLIC_ID_INEXISTANT }) }
  );
  check("upload deal inconnu -> 404", uploadNotFoundRes.status === 404);

  // Le cas "bon jeton -> 200" de POST /api/revalidate n'est PAS testable ici :
  // revalidatePath() exige le contexte interne de Next.js ("static generation
  // store"), absent quand le handler est appelé directement comme une
  // fonction (constaté empiriquement — Invariant levée). Ce fichier appelle
  // les handlers directement partout ailleurs (cf. commentaire en tête de
  // fichier), sans serveur réel — non applicable à cette route précise. Les
  // cas 401 (sans jeton / mauvais jeton) restent couverts offline dans
  // tests/unit.ts (n'atteignent jamais revalidatePath). Le cas 200 est
  // vérifié manuellement contre le serveur Docker réel (rapport de
  // vérification), pas simulé ici.

  console.log("\nvote — recalcul de score synchrone");
  const context = { params: Promise.resolve({ publicId: DEAL_PUBLIC_ID }) };

  const voteChaud = await postVote(
    authedRequest(`http://localhost/api/v1/deals/${DEAL_PUBLIC_ID}/votes`, token, {
      method: "POST",
      body: JSON.stringify({ sens: "chaud" }),
    }),
    context
  );
  const voteChaudBody = (await voteChaud.json()) as { score?: number };
  check("vote chaud -> 200", voteChaud.status === 200);
  check("vote chaud -> score = 1", voteChaudBody.score === 1);

  const voteFroid = await postVote(
    authedRequest(`http://localhost/api/v1/deals/${DEAL_PUBLIC_ID}/votes`, token, {
      method: "POST",
      body: JSON.stringify({ sens: "froid" }),
    }),
    context
  );
  const voteFroidBody = (await voteFroid.json()) as { score?: number };
  check("upsert vote -> froid, score = -1", voteFroidBody.score === -1);

  const voteDelete = await deleteVote(authedRequest(`http://localhost/api/v1/deals/${DEAL_PUBLIC_ID}/votes`, token), context);
  const voteDeleteBody = (await voteDelete.json()) as { score?: number };
  check("delete vote -> score = 0", voteDeleteBody.score === 0);

  // ---------------------------------------------------------------------
  // Retrait de vote — reclic sur la flèche déjà active (lot dédié,
  // CardVote.onClicVote/retirer()). L'API le supportait déjà (DELETE
  // ci-dessus, jamais appelé côté client jusqu'ici) : ce qui manquait était
  // le chemin client, pas l'endpoint. Ici : le cas "vote inexistant" ne doit
  // produire ni erreur visible ni ligne fantôme.
  // ---------------------------------------------------------------------
  console.log("\nretrait de vote — sur un vote déjà inexistant, aucune erreur, aucune ligne fantôme");

  const ligneAvant = await query<{ id: string }>(
    "select id from votes where deal_id = (select id from deals where public_id = $1) and user_id = $2",
    [DEAL_PUBLIC_ID, userId]
  );
  check("avant retrait redondant -> aucune ligne votes pour ce deal/utilisateur", ligneAvant.length === 0);

  const voteDeleteRedondant = await deleteVote(
    authedRequest(`http://localhost/api/v1/deals/${DEAL_PUBLIC_ID}/votes`, token),
    context
  );
  const voteDeleteRedondantBody = (await voteDeleteRedondant.json()) as { score?: number };
  check("retrait sur un vote inexistant -> 200, jamais une erreur visible", voteDeleteRedondant.status === 200);
  check("retrait redondant -> score reste 0, pas de décrément fantôme", voteDeleteRedondantBody.score === 0);

  const ligneApres = await query<{ id: string }>(
    "select id from votes where deal_id = (select id from deals where public_id = $1) and user_id = $2",
    [DEAL_PUBLIC_ID, userId]
  );
  check("retrait redondant -> toujours aucune ligne votes (pas de ligne fantôme créée)", ligneApres.length === 0);

  // ---------------------------------------------------------------------
  // État voté persistant (CONTRAT-V1 §4, seizième amendement conscient) —
  // GET /api/v1/deals/mes-votes. Couvre explicitement le vote RETIRÉ, pas
  // seulement émis : le deal ci-dessus vient d'être dévoté (ligne
  // précédente) — mes-votes doit déjà le refléter avant même un nouveau
  // vote.
  // ---------------------------------------------------------------------
  console.log("\nmes-votes — vote émis puis retiré, les deux reflétés");

  const mesVotesApresRetrait = await getMesVotes(
    authedRequest(`http://localhost/api/v1/deals/mes-votes?ids=${DEAL_PUBLIC_ID}`, token),
    {}
  );
  const mesVotesApresRetraitBody = (await mesVotesApresRetrait.json()) as { votes?: Record<string, string> };
  check("mes-votes après retrait -> 200", mesVotesApresRetrait.status === 200);
  check(
    "mes-votes après retrait -> deal ABSENT de la réponse (pas de vote)",
    !(DEAL_PUBLIC_ID in (mesVotesApresRetraitBody.votes ?? {}))
  );

  await postVote(
    authedRequest(`http://localhost/api/v1/deals/${DEAL_PUBLIC_ID}/votes`, token, {
      method: "POST",
      body: JSON.stringify({ sens: "chaud" }),
    }),
    context
  );

  const mesVotesApresVote = await getMesVotes(
    authedRequest(`http://localhost/api/v1/deals/mes-votes?ids=${DEAL_PUBLIC_ID},${PUBLIC_ID_INEXISTANT}`, token),
    {}
  );
  const mesVotesApresVoteBody = (await mesVotesApresVote.json()) as { votes?: Record<string, string> };
  check("mes-votes après vote -> deal présent avec sens=chaud", mesVotesApresVoteBody.votes?.[DEAL_PUBLIC_ID] === "chaud");
  check(
    "mes-votes -> un id inconnu demandé en plus n'apparaît simplement pas (pas d'erreur)",
    !(PUBLIC_ID_INEXISTANT in (mesVotesApresVoteBody.votes ?? {}))
  );

  await deleteVote(authedRequest(`http://localhost/api/v1/deals/${DEAL_PUBLIC_ID}/votes`, token), context);
  const mesVotesRetireDeNouveau = await getMesVotes(
    authedRequest(`http://localhost/api/v1/deals/mes-votes?ids=${DEAL_PUBLIC_ID}`, token),
    {}
  );
  const mesVotesRetireDeNouveauBody = (await mesVotesRetireDeNouveau.json()) as { votes?: Record<string, string> };
  check(
    "mes-votes -> retiré à nouveau, redevient absent (jamais un historique)",
    !(DEAL_PUBLIC_ID in (mesVotesRetireDeNouveauBody.votes ?? {}))
  );

  const mesVotesSansAuth = await getMesVotes(new Request(`http://localhost/api/v1/deals/mes-votes?ids=${DEAL_PUBLIC_ID}`), {});
  check("mes-votes sans authentification -> 401", mesVotesSansAuth.status === 401);

  const mesVotesSansIds = await getMesVotes(authedRequest("http://localhost/api/v1/deals/mes-votes", token), {});
  check("mes-votes sans paramètre ids -> 400 VALIDATION_ERROR", mesVotesSansIds.status === 400);

  const mesVotesIdInvalide = await getMesVotes(
    authedRequest("http://localhost/api/v1/deals/mes-votes?ids=pas-un-id-valide", token),
    {}
  );
  check("mes-votes avec un identifiant mal formé -> 400 VALIDATION_ERROR", mesVotesIdInvalide.status === 400);

  const tropDIds = Array.from({ length: 51 }, () => generatePublicId()).join(",");
  const mesVotesTropDIds = await getMesVotes(authedRequest(`http://localhost/api/v1/deals/mes-votes?ids=${tropDIds}`, token), {});
  check("mes-votes avec plus de 50 identifiants -> 400 VALIDATION_ERROR", mesVotesTropDIds.status === 400);

  console.log("\ncommentaires — pseudo exposé en plus de auteurPublicId");
  const postCommentRes = await postComment(
    authedRequest(`http://localhost/api/v1/deals/${DEAL_PUBLIC_ID}/commentaires`, token, {
      method: "POST",
      body: JSON.stringify({ contenu: "Commentaire du test d'intégration" }),
    }),
    context
  );
  const postCommentBody = (await postCommentRes.json()) as { pseudo?: string; auteurPublicId?: string };
  check("POST commentaire -> 201", postCommentRes.status === 201);
  check("POST commentaire -> pseudo = IntegrationTest", postCommentBody.pseudo === "IntegrationTest");
  check("POST commentaire -> auteurPublicId toujours présent", typeof postCommentBody.auteurPublicId === "string");

  const listCommentsRes = await getComments(
    new Request(`http://localhost/api/v1/deals/${DEAL_PUBLIC_ID}/commentaires`),
    context
  );
  const listCommentsBody = (await listCommentsRes.json()) as { data?: { pseudo?: string }[] };
  check(
    "GET commentaires -> pseudo présent sur au moins une ligne",
    (listCommentsBody.data ?? []).some((c) => c.pseudo === "IntegrationTest")
  );

  console.log("\nespace membre — GET/PATCH /api/v1/me");
  const meRes = await getMe(authedRequest("http://localhost/api/v1/me", token), noParams);
  const meBody = (await meRes.json()) as {
    publicId?: string;
    pseudo?: string;
    email?: string;
    emailIndisponible?: boolean;
    couleurAvatar?: string;
    dealsCount?: number;
    votesCount?: number;
    commentairesCount?: number;
  };
  check("GET /me -> 200", meRes.status === 200);
  check("GET /me -> pseudo = IntegrationTest", meBody.pseudo === "IntegrationTest");
  check(`GET /me -> email présent${diagnosticEmail("GET /me", meRes.status, meBody)}`,
    typeof meBody.email === "string" && meBody.email.length > 0);
  check("GET /me -> couleurAvatar présente", typeof meBody.couleurAvatar === "string");
  // Le contrat rend l'absence d'e-mail EXPLICITE : plus besoin de deviner
  // entre « pas d'e-mail » et « e-mail pas récupéré » (correctif 24/07/2026).
  check("GET /me -> emailIndisponible explicite (booléen toujours présent)", typeof meBody.emailIndisponible === "boolean");
  check(
    "GET /me -> profil utilisable même si l'e-mail manque (dégradation gracieuse, jamais un 500)",
    meRes.status === 200 && typeof meBody.pseudo === "string"
  );
  check(
    "GET /me -> compteurs numériques",
    typeof meBody.dealsCount === "number" &&
      typeof meBody.votesCount === "number" &&
      typeof meBody.commentairesCount === "number"
  );

  const meNoAuthRes = await getMe(new Request("http://localhost/api/v1/me"), noParams);
  check("GET /me sans token -> 401 UNAUTHENTICATED", meNoAuthRes.status === 401);

  const patchOkRes = await patchMe(
    authedRequest("http://localhost/api/v1/me", token, {
      method: "PATCH",
      body: JSON.stringify({ pseudo: "IntegrationTest", couleurAvatar: "bleu" }),
    }),
    noParams
  );
  const patchOkBody = (await patchOkRes.json()) as { couleurAvatar?: string };
  check("PATCH /me valide -> 200", patchOkRes.status === 200);
  check("PATCH /me valide -> couleurAvatar mise à jour", patchOkBody.couleurAvatar === "bleu");

  const patchDupRes = await patchMe(
    authedRequest("http://localhost/api/v1/me", token, {
      method: "PATCH",
      body: JSON.stringify({ pseudo: AUTRE_PSEUDO }),
    }),
    noParams
  );
  check("PATCH /me pseudo déjà pris -> 400 VALIDATION_ERROR", patchDupRes.status === 400);

  const patchBadColorRes = await patchMe(
    authedRequest("http://localhost/api/v1/me", token, {
      method: "PATCH",
      body: JSON.stringify({ couleurAvatar: "fuchsia" }),
    }),
    noParams
  );
  check("PATCH /me couleur hors enum -> 400 VALIDATION_ERROR", patchBadColorRes.status === 400);

  // -------------------------------------------------------------------------
  // Lot 7 — ville, deals en ligne et compteurs, mesurés sur la VRAIE base.
  //
  // Les tests hors ligne verrouillent le partage des prédicats entre la liste
  // et les compteurs. Ici on vérifie ce que ce partage est censé produire :
  // le compteur annoncé est le nombre de lignes réellement servies.
  // -------------------------------------------------------------------------
  console.log("\nlot 7 — ville + deals en ligne, et total de résultats");

  /** Épuise la pagination : le total annoncé se compare au nombre RÉEL de
   *  deals servis, pas à une première page. */
  async function listerTout(qs: string): Promise<string[]> {
    const ids: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 50; page++) {
      const url = `http://localhost/api/v1/deals?${qs}&limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
      const res = await getDealsList(new Request(url));
      if (res.status !== 200) throw new Error(`GET /deals ${qs} -> ${res.status}`);
      const body = (await res.json()) as { data: { publicId: string }[]; nextCursor: string | null };
      ids.push(...body.data.map((d) => d.publicId));
      cursor = body.nextCursor;
      if (!cursor) break;
    }
    return ids;
  }

  async function total(qs: string): Promise<number> {
    const res = await getCompte(new Request(`http://localhost/api/v1/deals/compte?${qs}`));
    const body = (await res.json()) as { total: number };
    return body.total;
  }

  const qsRabat = `categorie=${CATEGORIE_LOCALISATION}&ville=Rabat`;
  const idsRabat = await listerTout(qsRabat);
  check("ville choisie -> les deals de cette ville", idsRabat.includes(DEAL_RABAT));
  check("ville choisie -> PLUS les deals nationaux", idsRabat.includes(DEAL_NATIONAL));
  check("ville choisie -> PLUS les deals en ligne", idsRabat.includes(DEAL_EN_LIGNE));
  check("ville choisie -> jamais ceux d'une AUTRE ville", !idsRabat.includes(DEAL_CASA));
  check("total == nombre de deals réellement renvoyés (ville)", (await total(qsRabat)) === idsRabat.length);

  const qsEnLigne = `categorie=${CATEGORIE_LOCALISATION}&type=en_ligne`;
  const idsEnLigne = await listerTout(qsEnLigne);
  check("« en ligne » -> le deal en ligne", idsEnLigne.includes(DEAL_EN_LIGNE));
  check("« en ligne » -> aucun deal de boutique", !idsEnLigne.includes(DEAL_CASA) && !idsEnLigne.includes(DEAL_NATIONAL));
  check("total == nombre réellement renvoyé (en ligne)", (await total(qsEnLigne)) === idsEnLigne.length);
  check(
    "« en ligne » rend la ville sans objet : même résultat avec ou sans ville",
    (await total(`${qsEnLigne}&ville=Casablanca`)) === idsEnLigne.length
  );

  const qsBoutique = `categorie=${CATEGORIE_LOCALISATION}&type=physique`;
  const idsBoutique = await listerTout(qsBoutique);
  check("« en boutique » -> jamais le deal en ligne", !idsBoutique.includes(DEAL_EN_LIGNE));
  check("total == nombre réellement renvoyé (en boutique)", (await total(qsBoutique)) === idsBoutique.length);

  // L'agrégation par dimension est supprimée avec les compteurs par option :
  // il n'y a plus qu'un total à vérifier. On l'éprouve donc sur PLUSIEURS
  // jeux de filtres plutôt que sur plusieurs dimensions d'un seul.
  let totauxJustes = true;
  for (const qs of [
    `categorie=${CATEGORIE_LOCALISATION}`,
    `categorie=${CATEGORIE_LOCALISATION}&ville=Casablanca`,
    `categorie=${CATEGORIE_LOCALISATION}&ville=National`,
    `categorie=${CATEGORIE_LOCALISATION}&type=physique&ville=Rabat`,
    `q=${encodeURIComponent("Localisation")}`,
  ]) {
    const annonce = await total(qs);
    const reels = await listerTout(qs);
    if (annonce !== reels.length) {
      totauxJustes = false;
      console.log(`      ${qs} : total ${annonce} != ${reels.length} deals servis`);
    }
  }
  check("le total annoncé == le nombre de deals réellement servis, sur cinq jeux de filtres", totauxJustes);

  // Un curseur d'un autre jeu de filtres ne peut pas être rejoué (étape 8).
  const premierePage = await getDealsList(new Request("http://localhost/api/v1/deals?ville=Rabat&limit=1"));
  const { nextCursor } = (await premierePage.json()) as { nextCursor: string | null };
  if (nextCursor) {
    const rejoue = await getDealsList(
      new Request(`http://localhost/api/v1/deals?ville=Casablanca&limit=1&cursor=${encodeURIComponent(nextCursor)}`)
    );
    check("curseur d'un autre jeu de filtres -> 400, jamais une page silencieusement fausse", rejoue.status === 400);
  } else {
    check("curseur d'un autre jeu de filtres -> 400 (non exercé : une seule page)", true);
  }

  // -------------------------------------------------------------------------
  // File admin — filtre serveur, compte exact, dernière ligne atteignable
  // (docs/INCIDENTS.md, 04/08/2026 : une soumission en_attente restait
  // invisible derrière un LIMIT global partagé par tous les statuts).
  //
  // `expire` est un statut qu'aucun autre test de ce fichier ne touche —
  // isolé exprès, pour que ce bloc ne dépende ni n'interfère avec le reste
  // de la suite. Auto-nettoyé en fin de bloc (DELETE), la base d'intégration
  // étant un projet persistant, pas un conteneur jetable.
  // -------------------------------------------------------------------------
  console.log("\nfile admin — filtre par statut, compte exact, dernière ligne atteignable");

  const PAGE_TEST_LIMIT = 30; // DEFAULT_LIMIT, admin/deals/route.ts
  const N_SYNTHETIQUES = PAGE_TEST_LIMIT + 5; // > une page, sans dépendre d'un ordre précis
  const idsSynthetiques = Array.from({ length: N_SYNTHETIQUES }, () => generatePublicId());

  async function compteAdmin(statut: string): Promise<number> {
    const res = await getAdminDealsCompte(authedRequest("http://localhost/api/v1/admin/deals/compte", token), noParams);
    const body = (await res.json()) as { comptes: Record<string, number> };
    if (res.status !== 200) throw new Error(`GET /admin/deals/compte -> ${res.status}`);
    return body.comptes[statut] ?? 0;
  }

  async function listerToutAdmin(statut: string): Promise<{ ids: string[]; pages: number }> {
    const ids: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    for (let page = 0; page < 50; page++) {
      const url = `http://localhost/api/v1/admin/deals?statut=${statut}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
      const res = await getAdminDeals(authedRequest(url, token), noParams);
      if (res.status !== 200) throw new Error(`GET /admin/deals?statut=${statut} -> ${res.status}`);
      pages++;
      const body = (await res.json()) as { data: { publicId: string }[]; nextCursor: string | null };
      ids.push(...body.data.map((d) => d.publicId));
      cursor = body.nextCursor;
      if (!cursor) break;
    }
    return { ids, pages };
  }

  try {
    for (const publicId of idsSynthetiques) {
      await query(
        `insert into deals (public_id, titre, categorie, type, prix_promo, statut, submitter_id, score)
         values ($1, 'Deal test pagination admin', 'Autre', 'physique', 1, 'expire', $2, 0)
         on conflict (public_id) do nothing`,
        [publicId, userId]
      );
    }

    const verite = await query<{ total: number }>("select count(*)::int as total from deals where statut = 'expire'");
    const compteAttendu = verite[0]?.total ?? -1;
    const compteApi = await compteAdmin("expire");
    check(
      "GET /admin/deals/compte — compte exact (identique à un count(*) direct), pas la taille d'une liste tronquée",
      compteApi === compteAttendu
    );

    const { ids: idsServis, pages } = await listerToutAdmin("expire");
    check("file admin — plus d'une page réellement parcourue", pages > 1);
    check(
      "file admin — toutes les lignes synthétiques sont atteignables par pagination, y compris la dernière insérée",
      idsSynthetiques.every((id) => idsServis.includes(id))
    );
    check("file admin — la pagination ne sert aucune ligne en double", new Set(idsServis).size === idsServis.length);
  } finally {
    await query("delete from deals where statut = 'expire' and public_id = any($1::text[])", [idsSynthetiques]);
  }

  // -------------------------------------------------------------------------
  // Suppression douce (lot 1, plan « suppression administrative des deals »).
  // Un deal supprimé n'apparaît dans AUCUNE lecture ; restauré, il revient à
  // l'identique — dans son statut D'ORIGINE, jamais un statut par défaut.
  // Deal synthétique dédié (statut publie, soumis par le compte de test, un
  // vote réel dessus) : isolé du reste de la suite, auto-nettoyé.
  // -------------------------------------------------------------------------
  console.log("\nsuppression douce — invisible partout, restauration à l'identique");

  const SUPPR_PUBLIC_ID = generatePublicId();
  const enseigneRow = await query<{ id: string }>("select id from enseignes where slug = $1", [ENSEIGNE_SLUG]);
  const enseigneIdSuppr = enseigneRow[0]?.id;
  if (!enseigneIdSuppr) throw new Error("Fixture enseigne introuvable pour le test de suppression douce.");

  try {
    const inserted = await query<{ id: string }>(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, submitter_id, score)
       values ($1, 'Deal test suppression douce', $2, 'Autre', 'physique', 20, 'publie', $3, 0)
       returning id`,
      [SUPPR_PUBLIC_ID, enseigneIdSuppr, userId]
    );
    const dealIdSuppr = inserted[0]?.id;
    if (!dealIdSuppr) throw new Error("Deal de test (suppression douce) non inséré.");

    const voteRes = await postVote(
      authedRequest(`http://localhost/api/v1/deals/${SUPPR_PUBLIC_ID}/votes`, token, {
        method: "POST",
        body: JSON.stringify({ sens: "chaud" }),
      }),
      { params: Promise.resolve({ publicId: SUPPR_PUBLIC_ID }) }
    );
    check("suppression douce — vote de départ posé -> 200/201", voteRes.status === 200 || voteRes.status === 201);

    // --- Avant suppression : visible partout ---
    const detailAvant = await getDeal(new Request(`http://localhost/api/v1/deals/${SUPPR_PUBLIC_ID}`), {
      params: Promise.resolve({ publicId: SUPPR_PUBLIC_ID }),
    });
    check("avant suppression -> fiche publique 200", detailAvant.status === 200);

    const meAvant = await getMe(authedRequest("http://localhost/api/v1/me", token), noParams);
    const meAvantBody = (await meAvant.json()) as { mesDeals?: { publicId?: string }[] };
    check(
      "avant suppression -> présent dans /me mesDeals",
      (meAvantBody.mesDeals ?? []).some((d) => d.publicId === SUPPR_PUBLIC_ID)
    );

    const adminAvant = await getAdminDeals(authedRequest("http://localhost/api/v1/admin/deals?statut=publie&limit=200", token), noParams);
    const adminAvantBody = (await adminAvant.json()) as { data: { publicId: string }[] };
    check(
      "avant suppression -> présent dans l'onglet admin publie",
      adminAvantBody.data.some((d) => d.publicId === SUPPR_PUBLIC_ID)
    );

    // --- Suppression ---
    const suppRes = await deleteAdminDeal(authedRequest(`http://localhost/api/v1/admin/deals/${SUPPR_PUBLIC_ID}`, token, { method: "DELETE" }), {
      params: Promise.resolve({ publicId: SUPPR_PUBLIC_ID }),
    });
    check("DELETE admin -> 200", suppRes.status === 200);

    const suppRejoueRes = await deleteAdminDeal(
      authedRequest(`http://localhost/api/v1/admin/deals/${SUPPR_PUBLIC_ID}`, token, { method: "DELETE" }),
      { params: Promise.resolve({ publicId: SUPPR_PUBLIC_ID }) }
    );
    check("DELETE sur un deal déjà supprimé -> 409 CONFLICT", suppRejoueRes.status === 409);

    // --- Après suppression : invisible PARTOUT, sauf l'onglet dédié ---
    const detailApres = await getDeal(new Request(`http://localhost/api/v1/deals/${SUPPR_PUBLIC_ID}`), {
      params: Promise.resolve({ publicId: SUPPR_PUBLIC_ID }),
    });
    check("après suppression -> fiche publique 404", detailApres.status === 404);

    const meApres = await getMe(authedRequest("http://localhost/api/v1/me", token), noParams);
    const meApresBody = (await meApres.json()) as { mesDeals?: { publicId?: string }[] };
    check(
      "après suppression -> absent de /me mesDeals",
      !(meApresBody.mesDeals ?? []).some((d) => d.publicId === SUPPR_PUBLIC_ID)
    );

    const adminApres = await getAdminDeals(authedRequest("http://localhost/api/v1/admin/deals?statut=publie&limit=200", token), noParams);
    const adminApresBody = (await adminApres.json()) as { data: { publicId: string }[] };
    check(
      "après suppression -> absent de l'onglet admin publie",
      !adminApresBody.data.some((d) => d.publicId === SUPPR_PUBLIC_ID)
    );

    const compteApres = await getAdminDealsCompte(authedRequest("http://localhost/api/v1/admin/deals/compte", token), noParams);
    const compteApresBody = (await compteApres.json()) as { supprimes: number };
    check("après suppression -> compte « supprimes » >= 1", compteApresBody.supprimes >= 1);

    const trashRes = await getAdminDeals(authedRequest("http://localhost/api/v1/admin/deals?supprime=true&limit=200", token), noParams);
    const trashBody = (await trashRes.json()) as {
      data: { publicId: string; statut: string; supprimeLe: string | null }[];
    };
    const enCorbeille = trashBody.data.find((d) => d.publicId === SUPPR_PUBLIC_ID);
    check("après suppression -> présent dans l'onglet Supprimés", Boolean(enCorbeille));
    check("onglet Supprimés -> conserve le statut d'origine (publie)", enCorbeille?.statut === "publie");
    check("onglet Supprimés -> supprimeLe renseigné", typeof enCorbeille?.supprimeLe === "string");

    const auditSuppr = await query<{ action: string }>(
      "select action from journal_audit where cible_type = 'deal' and cible_id = $1 and action = 'supprimer_deal'",
      [SUPPR_PUBLIC_ID]
    );
    check("suppression tracée dans journal_audit", auditSuppr.length === 1);

    const votesApresSuppr = await query<{ total: string }>("select count(*)::int as total from votes where deal_id = $1", [
      dealIdSuppr,
    ]);
    check(
      "le vote réel survit à la suppression douce (CASCADE neutralisé)",
      Number(votesApresSuppr[0]?.total ?? 0) === 1
    );

    // --- Restauration : revient à l'identique ---
    const restRejoueRes = await postRestaurer(
      authedRequest(`http://localhost/api/v1/admin/deals/${SUPPR_PUBLIC_ID}/restaurer`, token, { method: "POST" }),
      { params: Promise.resolve({ publicId: "zzzzzzzzzz" }) }
    );
    check(
      "restauration d'un deal jamais supprimé -> 404 (public_id inexistant)",
      restRejoueRes.status === 404
    );

    const restRes = await postRestaurer(
      authedRequest(`http://localhost/api/v1/admin/deals/${SUPPR_PUBLIC_ID}/restaurer`, token, { method: "POST" }),
      { params: Promise.resolve({ publicId: SUPPR_PUBLIC_ID }) }
    );
    const restBody = (await restRes.json()) as { statut?: string; supprimeLe?: string | null };
    check("POST restaurer -> 200", restRes.status === 200);
    check("restauré -> statut d'ORIGINE (publie), pas un statut par défaut", restBody.statut === "publie");
    check("restauré -> supprimeLe redevenu null", restBody.supprimeLe === null || restBody.supprimeLe === undefined);

    const restRejoue2Res = await postRestaurer(
      authedRequest(`http://localhost/api/v1/admin/deals/${SUPPR_PUBLIC_ID}/restaurer`, token, { method: "POST" }),
      { params: Promise.resolve({ publicId: SUPPR_PUBLIC_ID }) }
    );
    check("restaurer un deal déjà restauré -> 409 CONFLICT", restRejoue2Res.status === 409);

    const detailRestaure = await getDeal(new Request(`http://localhost/api/v1/deals/${SUPPR_PUBLIC_ID}`), {
      params: Promise.resolve({ publicId: SUPPR_PUBLIC_ID }),
    });
    const detailRestaureBody = (await detailRestaure.json()) as { titre?: string; prixPromo?: number };
    check("restauré -> fiche publique 200 de nouveau", detailRestaure.status === 200);
    check(
      "restauré -> identique à l'original (titre, prix)",
      detailRestaureBody.titre === "Deal test suppression douce" && detailRestaureBody.prixPromo === 20
    );

    const meRestaure = await getMe(authedRequest("http://localhost/api/v1/me", token), noParams);
    const meRestaureBody = (await meRestaure.json()) as { mesDeals?: { publicId?: string }[] };
    check(
      "restauré -> de nouveau présent dans /me mesDeals",
      (meRestaureBody.mesDeals ?? []).some((d) => d.publicId === SUPPR_PUBLIC_ID)
    );

    const trashApresRestore = await getAdminDeals(
      authedRequest("http://localhost/api/v1/admin/deals?supprime=true&limit=200", token),
      noParams
    );
    const trashApresRestoreBody = (await trashApresRestore.json()) as { data: { publicId: string }[] };
    check(
      "restauré -> disparu de l'onglet Supprimés",
      !trashApresRestoreBody.data.some((d) => d.publicId === SUPPR_PUBLIC_ID)
    );

    const auditRest = await query<{ action: string }>(
      "select action from journal_audit where cible_type = 'deal' and cible_id = $1 and action = 'restaurer_deal'",
      [SUPPR_PUBLIC_ID]
    );
    check("restauration tracée dans journal_audit", auditRest.length === 1);
  } finally {
    await query("delete from votes where deal_id = (select id from deals where public_id = $1)", [SUPPR_PUBLIC_ID]);
    await query("delete from journal_audit where cible_type = 'deal' and cible_id = $1", [SUPPR_PUBLIC_ID]);
    await query("delete from deals where public_id = $1", [SUPPR_PUBLIC_ID]);
  }

  // -------------------------------------------------------------------------
  // Mémoire de curation (lot 2) — corrige un bug actif : l'ancien
  // dédoublonnage du pipeline (titre+enseigne+prix_promo) laissait revenir
  // un deal rejeté dès que le prix changeait. L'empreinte ne regarde jamais
  // le prix ; le pipeline la consulte avant d'insérer ; une décision se
  // lève, elle ne se supprime jamais.
  // -------------------------------------------------------------------------
  console.log("\nmémoire de curation — empreinte sans prix, blocage pipeline, levée d'une décision");

  const MEM_PUBLIC_ID = generatePublicId();
  const MEM_LIEN = `https://exemple-test.invalid/produit/${MEM_PUBLIC_ID}`;

  try {
    const inserted = await query<{ id: string }>(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, lien, statut, score)
       values ($1, 'Deal test mémoire curation', $2, 'Autre', 'en_ligne', 50, $3, 'auto_draft', 0)
       returning id`,
      [MEM_PUBLIC_ID, enseigneIdSuppr, MEM_LIEN]
    );
    if (!inserted[0]) throw new Error("Deal de test (mémoire curation) non inséré.");

    // --- Rejet -> écrit la mémoire ---
    const rejetRes = await patchAdminDeal(
      authedRequest(`http://localhost/api/v1/admin/deals/${MEM_PUBLIC_ID}`, token, {
        method: "PATCH",
        body: JSON.stringify({ statut: "rejete", motifRejet: "Test mémoire de curation" }),
      }),
      { params: Promise.resolve({ publicId: MEM_PUBLIC_ID }) }
    );
    check("rejet -> 200", rejetRes.status === 200);

    const empreinteAttendue = await query<{ empreinte: string }>(
      "select empreinte_curation($1, $2, $3) as empreinte",
      [MEM_LIEN, "Deal test mémoire curation", Number(enseigneIdSuppr)]
    );
    const empreinte = empreinteAttendue[0]?.empreinte;
    if (!empreinte) throw new Error("empreinte_curation n'a rien renvoyé.");

    const memRow = await query<{ id: string; empreinte: string; decision: string; levee_le: string | null }>(
      "select id, empreinte, decision, levee_le from memoire_curation where deal_origine_public_id = $1",
      [MEM_PUBLIC_ID]
    );
    check("rejet -> une entrée de mémoire écrite", memRow.length === 1);
    check("mémoire -> empreinte basée sur le lien (jamais le prix)", memRow[0]?.empreinte === empreinte);
    check("mémoire -> décision active (non levée)", memRow[0]?.levee_le === null);
    const memId = memRow[0]?.id;
    if (!memId) throw new Error("id de l'entrée de mémoire introuvable.");

    // --- Ré-éditer un deal déjà rejeté ne duplique PAS la mémoire ---
    await patchAdminDeal(
      authedRequest(`http://localhost/api/v1/admin/deals/${MEM_PUBLIC_ID}`, token, {
        method: "PATCH",
        body: JSON.stringify({ statut: "rejete", motifRejet: "Motif corrigé, même décision" }),
      }),
      { params: Promise.resolve({ publicId: MEM_PUBLIC_ID }) }
    );
    const memApresReedit = await query<{ id: string }>(
      "select id from memoire_curation where deal_origine_public_id = $1",
      [MEM_PUBLIC_ID]
    );
    check("réédition d'un deal déjà rejeté -> aucune entrée dupliquée", memApresReedit.length === 1);

    // --- Le pipeline bloquerait un re-scrape au MÊME lien, prix DIFFÉRENT ---
    const bloqueAutrePrix = await query<{ bloque: boolean }>(
      `select exists(
         select 1 from memoire_curation
         where empreinte = empreinte_curation($1, $2, $3)
           and decision = 'rejete' and levee_le is null
       ) as bloque`,
      [MEM_LIEN, "Deal test mémoire curation", Number(enseigneIdSuppr)]
    );
    check(
      "empreinte insensible au prix -> un re-scrape à prix différent resterait bloqué",
      bloqueAutrePrix[0]?.bloque === true
    );

    // --- Visible dans la liste admin des décisions actives ---
    const listeRes = await getMemoireCuration(authedRequest("http://localhost/api/v1/admin/memoire-curation", token), noParams);
    const listeBody = (await listeRes.json()) as { data: { id: string; dealOriginePublicId: string | null }[] };
    check(
      "GET /admin/memoire-curation -> présent parmi les décisions actives",
      listeBody.data.some((e) => e.dealOriginePublicId === MEM_PUBLIC_ID)
    );

    // --- Lever un id inconnu -> 404 ---
    const leverInconnuRes = await postLeverMemoire(
      authedRequest("http://localhost/api/v1/admin/memoire-curation/999999999/lever", token, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "999999999" }) }
    );
    check("lever un id inconnu -> 404", leverInconnuRes.status === 404);

    // --- Lever la décision : le deal rejeté a été légitimement republié ---
    const leverRes = await postLeverMemoire(
      authedRequest(`http://localhost/api/v1/admin/memoire-curation/${memId}/lever`, token, {
        method: "POST",
        body: JSON.stringify({ motif: "Republié légitimement par l'enseigne, prix à jour." }),
      }),
      { params: Promise.resolve({ id: memId }) }
    );
    check("lever -> 200", leverRes.status === 200);

    const leverRejoueRes = await postLeverMemoire(
      authedRequest(`http://localhost/api/v1/admin/memoire-curation/${memId}/lever`, token, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: memId }) }
    );
    check("lever une décision déjà levée -> 409 CONFLICT", leverRejoueRes.status === 409);

    const bloqueApresLevee = await query<{ bloque: boolean }>(
      `select exists(
         select 1 from memoire_curation
         where empreinte = $1 and decision = 'rejete' and levee_le is null
       ) as bloque`,
      [empreinte]
    );
    check("après levée -> le pipeline ne serait plus bloqué (levee_le renseigné)", bloqueApresLevee[0]?.bloque === false);

    const listeApresLevee = await getMemoireCuration(
      authedRequest("http://localhost/api/v1/admin/memoire-curation", token),
      noParams
    );
    const listeApresLeveeBody = (await listeApresLevee.json()) as { data: { dealOriginePublicId: string | null }[] };
    check(
      "après levée -> disparu des décisions actives",
      !listeApresLeveeBody.data.some((e) => e.dealOriginePublicId === MEM_PUBLIC_ID)
    );

    // --- empreinte_curation() : lien prioritaire, jamais le prix ---
    const empreintesLien = await query<{ e1: string; e2: string }>(
      `select empreinte_curation('https://x.test/p', 'Titre A', 1) as e1,
              empreinte_curation('https://x.test/p', 'Titre B', 2) as e2`
    );
    check(
      "empreinte_curation -> même lien = même empreinte, même si titre/enseigne diffèrent",
      empreintesLien[0]?.e1 === empreintesLien[0]?.e2
    );
    const empreintesReplis = await query<{ e1: string; e2: string }>(
      `select empreinte_curation(null, 'Même Titre', 7) as e1,
              empreinte_curation(null, '  même titre  ', 7) as e2`
    );
    check(
      "empreinte_curation -> repli titre+enseigne insensible à la casse/aux espaces",
      empreintesReplis[0]?.e1 === empreintesReplis[0]?.e2
    );
  } finally {
    await query("delete from memoire_curation where deal_origine_public_id = $1", [MEM_PUBLIC_ID]);
    await query("delete from journal_audit where cible_type = 'deal' and cible_id = $1", [MEM_PUBLIC_ID]);
    await query("delete from deals where public_id = $1", [MEM_PUBLIC_ID]);
  }

  // -------------------------------------------------------------------------
  // Critère de protection contre la purge (lot 3) — lecture seule côté
  // production, mais éprouvé ici en écriture sur des deals synthétiques :
  // protégé si trace de publication (ou diffusion) au journal d'audit ;
  // repli protecteur sur toute action d'un type non reconnu (doute).
  // -------------------------------------------------------------------------
  console.log("\ncritère de protection — trace de publication, résistance au contournement, repli protecteur");

  const PROT_JAMAIS_PUBLIE = generatePublicId();
  const PROT_PUBLIE_PUIS_AUTO_DRAFT = generatePublicId();
  const PROT_REJETE_SEUL = generatePublicId();
  const PROT_ACTION_INCONNUE = generatePublicId();

  try {
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
       values ($1, 'Protection — jamais publié', $2, 'Autre', 'physique', 10, 'auto_draft', 0)`,
      [PROT_JAMAIS_PUBLIE, enseigneIdSuppr]
    );

    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
       values ($1, 'Protection — publié puis rétrogradé', $2, 'Autre', 'physique', 10, 'auto_draft', 0)`,
      [PROT_PUBLIE_PUIS_AUTO_DRAFT, enseigneIdSuppr]
    );
    // Publie, PUIS rétrograde en auto_draft — tentative de contournement :
    // si le critère regardait le statut COURANT plutôt que l'historique,
    // ce deal redeviendrait purgeable après le second PATCH.
    await patchAdminDeal(
      authedRequest(`http://localhost/api/v1/admin/deals/${PROT_PUBLIE_PUIS_AUTO_DRAFT}`, token, {
        method: "PATCH",
        body: JSON.stringify({ statut: "publie" }),
      }),
      { params: Promise.resolve({ publicId: PROT_PUBLIE_PUIS_AUTO_DRAFT }) }
    );
    await patchAdminDeal(
      authedRequest(`http://localhost/api/v1/admin/deals/${PROT_PUBLIE_PUIS_AUTO_DRAFT}`, token, {
        method: "PATCH",
        body: JSON.stringify({ statut: "auto_draft" }),
      }),
      { params: Promise.resolve({ publicId: PROT_PUBLIE_PUIS_AUTO_DRAFT }) }
    );

    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
       values ($1, 'Protection — rejeté seulement', $2, 'Autre', 'physique', 10, 'en_attente', 0)`,
      [PROT_REJETE_SEUL, enseigneIdSuppr]
    );
    await patchAdminDeal(
      authedRequest(`http://localhost/api/v1/admin/deals/${PROT_REJETE_SEUL}`, token, {
        method: "PATCH",
        body: JSON.stringify({ statut: "rejete", motifRejet: "Test critère de protection" }),
      }),
      { params: Promise.resolve({ publicId: PROT_REJETE_SEUL }) }
    );

    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
       values ($1, 'Protection — action future inconnue', $2, 'Autre', 'physique', 10, 'auto_draft', 0)`,
      [PROT_ACTION_INCONNUE, enseigneIdSuppr]
    );
    // Simule une action journal_audit d'un type que cette classification
    // ne connaît pas encore (ex. une fonctionnalité future non anticipée
    // par la vue deals_protection) — le repli protecteur doit s'appliquer.
    await query(
      `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
       values ($1, 'action_future_inconnue', 'deal', $2, '{}')`,
      [userId, PROT_ACTION_INCONNUE]
    );

    const classification = await query<{ public_id: string; protege: boolean; statut: string }>(
      `select public_id, protege, statut from deals_protection
       where public_id = any($1::text[])`,
      [[PROT_JAMAIS_PUBLIE, PROT_PUBLIE_PUIS_AUTO_DRAFT, PROT_REJETE_SEUL, PROT_ACTION_INCONNUE]]
    );
    const par_id = Object.fromEntries(classification.map((r) => [r.public_id, r]));

    check("jamais publié -> PURGEABLE (protege = false)", par_id[PROT_JAMAIS_PUBLIE]?.protege === false);
    check(
      "publié puis rétrogradé en auto_draft -> reste PROTÉGÉ (contournement résisté)",
      par_id[PROT_PUBLIE_PUIS_AUTO_DRAFT]?.protege === true
    );
    check(
      "rétrogradé -> statut COURANT bien auto_draft (le critère ignore le statut, pas l'historique)",
      par_id[PROT_PUBLIE_PUIS_AUTO_DRAFT]?.statut === "auto_draft"
    );
    check("rejeté seulement, jamais publié -> PURGEABLE", par_id[PROT_REJETE_SEUL]?.protege === false);
    check(
      "action journal_audit d'un type inconnu -> repli protecteur, PROTÉGÉ",
      par_id[PROT_ACTION_INCONNUE]?.protege === true
    );
  } finally {
    const ids = [PROT_JAMAIS_PUBLIE, PROT_PUBLIE_PUIS_AUTO_DRAFT, PROT_REJETE_SEUL, PROT_ACTION_INCONNUE];
    await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [ids]);
    await query("delete from deals where public_id = any($1::text[])", [ids]);
  }

  // -------------------------------------------------------------------------
  // Purge d'images (lot 4) — apps/pipeline/purger-images.mjs appelé
  // directement (même client pg que le reste de ce fichier), en mode à blanc
  // uniquement : aucun test automatisé n'efface de fichier réel sur le
  // Storage (`actif: true` déclenche un vrai DELETE Storage, cf. en-tête du
  // script — jamais exercé ici). Ce qui est éprouvé : la sélection des
  // candidats (double condition + délai) et le comportement d'une ligne
  // purgée puis restaurée côté lecture (toDeal()/toDealAdmin()/lookup.ts).
  // -------------------------------------------------------------------------
  console.log("\npurge d'images — double condition, délai, comportement après restauration");

  const PURGE_VIEUX_PURGEABLE = generatePublicId();
  const PURGE_VIEUX_PROTEGE = generatePublicId();
  const PURGE_RECENT = generatePublicId();
  const PURGE_RESTAURE = generatePublicId();

  try {
    // Vieux (>90j), jamais publié, image présente -> CANDIDAT.
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, image_key, supprime_le)
       values ($1, 'Purge — vieux, purgeable', $2, 'Autre', 'physique', 10, 'expire', 0, 'deals/fixture-purge-1.webp', now() - interval '100 days')`,
      [PURGE_VIEUX_PURGEABLE, enseigneIdSuppr]
    );

    // Vieux (>90j) mais déjà publié un jour (protégé, lot 3) -> jamais candidat,
    // même supprimé depuis longtemps et avec une image.
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, image_key, supprime_le)
       values ($1, 'Purge — vieux mais protégé', $2, 'Autre', 'physique', 10, 'expire', 0, 'deals/fixture-purge-2.webp', now() - interval '100 days')`,
      [PURGE_VIEUX_PROTEGE, enseigneIdSuppr]
    );
    await query(
      `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
       values ($1, 'update_statut', 'deal', $2, '{"apres":"publie"}')`,
      [userId, PURGE_VIEUX_PROTEGE]
    );

    // Supprimé récemment (10j) -> pas encore assez vieux pour 90j, mais le
    // serait pour un délai simulé à 0j ("qu'est-ce qui serait purgé aujourd'hui").
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, image_key, supprime_le)
       values ($1, 'Purge — récent', $2, 'Autre', 'physique', 10, 'expire', 0, 'deals/fixture-purge-3.webp', now() - interval '10 days')`,
      [PURGE_RECENT, enseigneIdSuppr]
    );

    const pool = getPool();

    const auDelaiDefaut = await purgerImages({ client: pool, delaiJours: DELAI_JOURS_PURGE_IMAGES, actif: false });
    const idsDefaut = auDelaiDefaut.traites.map((t) => t.publicId);
    check("délai 90j -> le vieux purgeable est candidat", idsDefaut.includes(PURGE_VIEUX_PURGEABLE));
    check("délai 90j -> le vieux mais protégé N'EST PAS candidat", !idsDefaut.includes(PURGE_VIEUX_PROTEGE));
    check("délai 90j -> le récent (10j) N'EST PAS candidat", !idsDefaut.includes(PURGE_RECENT));

    const auDelaiZero = await purgerImages({ client: pool, delaiJours: 0, actif: false });
    const idsZero = auDelaiZero.traites.map((t) => t.publicId);
    check("délai 0j (simulation) -> le récent devient candidat", idsZero.includes(PURGE_RECENT));
    check("délai 0j (simulation) -> le protégé reste exclu même à délai nul", !idsZero.includes(PURGE_VIEUX_PROTEGE));

    // Mode à blanc : aucune écriture, ni sur les lignes candidates ni au journal.
    const apresSimulation = await query<{ image_purgee_le: string | null }>(
      "select image_purgee_le from deals where public_id = $1",
      [PURGE_VIEUX_PURGEABLE]
    );
    check("mode à blanc -> image_purgee_le reste null après simulation", apresSimulation[0]?.image_purgee_le === null);
    const journalApresSimulation = await query(
      "select 1 from journal_audit where action = 'purger_images' and admin_id = $1",
      [UTILISATEUR_SYSTEME_ID]
    );
    check("mode à blanc -> aucune ligne journal_audit écrite", journalApresSimulation.length === 0);

    // --- Comportement d'une ligne purgée puis restaurée (question posée à
    // la conception du lot) : image_purgee_le n'est JAMAIS effacé par une
    // restauration (seul supprime_le l'est) -> la fiche revient SANS image,
    // jamais avec un lien mort. Purge simulée directement en base (pas de
    // vrai DELETE Storage dans ce test) : c'est exactement l'état dans
    // lequel purgerImages({actif:true}) laisserait la ligne.
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, image_key, supprime_le, image_purgee_le)
       values ($1, 'Purge — restauré après purge', $2, 'Autre', 'physique', 10, 'expire', 0, 'deals/fixture-purge-4.webp', now() - interval '100 days', now())`,
      [PURGE_RESTAURE, enseigneIdSuppr]
    );

    const restauration = await postRestaurer(
      authedRequest(`http://localhost/api/v1/admin/deals/${PURGE_RESTAURE}/restaurer`, token, { method: "POST" }),
      { params: Promise.resolve({ publicId: PURGE_RESTAURE }) }
    );
    check("restauration d'une ligne purgée -> 200", restauration.status === 200);

    // `expire` est un statut public (CONTRAT-V1 §1, URL vivante à vie) : la
    // fiche reste servie normalement, seule l'image doit avoir disparu.
    const ficheApresRestauration = await getDeal(new Request(`http://localhost/api/v1/deals/${PURGE_RESTAURE}`), {
      params: Promise.resolve({ publicId: PURGE_RESTAURE }),
    });
    const ficheBody = (await ficheApresRestauration.json()) as { imageKey?: string };
    check("restauration -> la fiche publique reste servie (200, statut expire)", ficheApresRestauration.status === 200);
    check("restauration -> imageKey absent de la fiche publique (image purgée)", ficheBody.imageKey === undefined);

    const adminApresRestauration = await query<{ image_key: string | null; image_purgee_le: string | null; supprime_le: string | null }>(
      "select image_key, image_purgee_le, supprime_le from deals where public_id = $1",
      [PURGE_RESTAURE]
    );
    check("restauration -> supprime_le redevient null", adminApresRestauration[0]?.supprime_le === null);
    check(
      "restauration -> image_purgee_le N'EST PAS effacé (jamais annulé par une restauration)",
      adminApresRestauration[0]?.image_purgee_le !== null
    );
    check(
      "restauration -> image_key reste en base comme trace historique (non effacé)",
      adminApresRestauration[0]?.image_key === "deals/fixture-purge-4.webp"
    );

    const clePubliqueApresRestauration = await getImgProxy(new Request(`http://localhost/img/deals/${PURGE_RESTAURE}`), {
      params: Promise.resolve({ publicId: PURGE_RESTAURE }),
    });
    check(
      "restauration -> la route image publique ne sert plus le fichier purgé (404, pas l'ancien fichier)",
      clePubliqueApresRestauration.status === 404
    );
  } finally {
    const ids = [PURGE_VIEUX_PURGEABLE, PURGE_VIEUX_PROTEGE, PURGE_RECENT, PURGE_RESTAURE];
    await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [ids]);
    await query("delete from journal_audit where action = 'purger_images' and admin_id = $1", [
      UTILISATEUR_SYSTEME_ID,
    ]);
    await query("delete from deals where public_id = any($1::text[])", [ids]);
  }

  // -------------------------------------------------------------------------
  // Purge automatique des lignes (lot 5) — apps/pipeline/purger-lignes.mjs
  // appelé directement. En suppression DOUCE uniquement (jamais un DELETE) :
  // contrairement au lot 4, aucun risque d'irréversibilité ici, donc pas de
  // client-façade pour un « pire cas » — un vrai appel actif suffit.
  // -------------------------------------------------------------------------
  console.log("\npurge automatique des lignes — double condition, dormance, périmètre restreint (pas expire/en_attente)");

  const LIGNE_REJETE_VIEUX = generatePublicId();
  const LIGNE_REJETE_RECENT = generatePublicId();
  const LIGNE_REJETE_PROTEGE = generatePublicId();
  const LIGNE_EXPIRE_VIEUX = generatePublicId();
  const LIGNE_EN_ATTENTE_VIEUX = generatePublicId();

  try {
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, created_at)
       values ($1, 'Ligne — rejeté, vieux', $2, 'Autre', 'physique', 10, 'rejete', 0, now() - interval '100 days')`,
      [LIGNE_REJETE_VIEUX, enseigneIdSuppr]
    );
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, created_at)
       values ($1, 'Ligne — rejeté, récent', $2, 'Autre', 'physique', 10, 'rejete', 0, now() - interval '10 days')`,
      [LIGNE_REJETE_RECENT, enseigneIdSuppr]
    );
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, created_at)
       values ($1, 'Ligne — rejeté mais protégé', $2, 'Autre', 'physique', 10, 'rejete', 0, now() - interval '100 days')`,
      [LIGNE_REJETE_PROTEGE, enseigneIdSuppr]
    );
    await query(
      `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
       values ($1, 'update_statut', 'deal', $2, '{"apres":"publie"}')`,
      [userId, LIGNE_REJETE_PROTEGE]
    );
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, created_at)
       values ($1, 'Ligne — expire, vieux (hors périmètre)', $2, 'Autre', 'physique', 10, 'expire', 0, now() - interval '365 days')`,
      [LIGNE_EXPIRE_VIEUX, enseigneIdSuppr]
    );
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score, created_at)
       values ($1, 'Ligne — en_attente, vieux (hors périmètre)', $2, 'Autre', 'physique', 10, 'en_attente', 0, now() - interval '365 days')`,
      [LIGNE_EN_ATTENTE_VIEUX, enseigneIdSuppr]
    );

    const pool = getPool();

    const auDelaiDefaut = await purgerLignes({ client: pool, delaiJours: DELAI_JOURS_PURGE_LIGNES, actif: false });
    const idsDefaut = auDelaiDefaut.traites.map((t) => t.publicId);
    check("délai 60j -> rejeté vieux est candidat", idsDefaut.includes(LIGNE_REJETE_VIEUX));
    check("délai 60j -> rejeté récent N'EST PAS candidat", !idsDefaut.includes(LIGNE_REJETE_RECENT));
    check("délai 60j -> rejeté mais protégé N'EST PAS candidat", !idsDefaut.includes(LIGNE_REJETE_PROTEGE));
    check("délai 60j -> expire JAMAIS candidat, même vieux et jamais publié (hors périmètre)", !idsDefaut.includes(LIGNE_EXPIRE_VIEUX));
    check(
      "délai 60j -> en_attente JAMAIS candidat, même vieux et jamais publié (hors périmètre)",
      !idsDefaut.includes(LIGNE_EN_ATTENTE_VIEUX)
    );

    const auDelaiZero = await purgerLignes({ client: pool, delaiJours: 0, actif: false });
    const idsZero = auDelaiZero.traites.map((t) => t.publicId);
    check("délai 0j (simulation) -> le rejeté récent devient candidat", idsZero.includes(LIGNE_REJETE_RECENT));
    check("délai 0j (simulation) -> expire reste exclu même à délai nul (périmètre, pas dormance)", !idsZero.includes(LIGNE_EXPIRE_VIEUX));

    // Mode à blanc : aucune écriture.
    const apresSimulation = await query<{ supprime_le: string | null }>("select supprime_le from deals where public_id = $1", [
      LIGNE_REJETE_VIEUX,
    ]);
    check("mode à blanc -> supprime_le reste null après simulation", apresSimulation[0]?.supprime_le === null);

    // --- Mode actif : suppression douce réelle + journal_audit réutilisant
    // l'action 'supprimer_deal' (déjà classée non-probante par deals_protection,
    // migration 0015) avec automatise:true — pas une action distincte.
    const resultatActif = await purgerLignes({ client: pool, delaiJours: DELAI_JOURS_PURGE_LIGNES, actif: true });
    check("mode actif -> le rejeté vieux traité", resultatActif.traites.some((t) => t.publicId === LIGNE_REJETE_VIEUX));

    const apresActif = await query<{ supprime_le: string | null }>("select supprime_le from deals where public_id = $1", [
      LIGNE_REJETE_VIEUX,
    ]);
    check("mode actif -> supprime_le posé pour de vrai", apresActif[0]?.supprime_le !== null);

    const journalActif = await query<{ action: string; admin_id: string; details: { automatise?: boolean } }>(
      "select action, admin_id, details from journal_audit where cible_type = 'deal' and cible_id = $1 order by created_at desc limit 1",
      [LIGNE_REJETE_VIEUX]
    );
    check("mode actif -> journal_audit réutilise l'action 'supprimer_deal'", journalActif[0]?.action === "supprimer_deal");
    check("mode actif -> journal_audit attribué à l'utilisateur système", journalActif[0]?.admin_id === UTILISATEUR_SYSTEME_ID);
    check("mode actif -> details.automatise = true (distingue du geste manuel)", journalActif[0]?.details?.automatise === true);

    // Symétrie avec le lot 1 : une ligne soft-supprimée automatiquement se
    // restaure exactement comme une ligne soft-supprimée à la main.
    const restaurationAuto = await postRestaurer(
      authedRequest(`http://localhost/api/v1/admin/deals/${LIGNE_REJETE_VIEUX}/restaurer`, token, { method: "POST" }),
      { params: Promise.resolve({ publicId: LIGNE_REJETE_VIEUX }) }
    );
    check("restauration d'une ligne auto-supprimée -> 200, même chemin que le geste manuel", restaurationAuto.status === 200);
  } finally {
    const ids = [LIGNE_REJETE_VIEUX, LIGNE_REJETE_RECENT, LIGNE_REJETE_PROTEGE, LIGNE_EXPIRE_VIEUX, LIGNE_EN_ATTENTE_VIEUX];
    await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [ids]);
    await query("delete from deals where public_id = any($1::text[])", [ids]);
  }

  // -------------------------------------------------------------------------
  // Recherche insensible aux accents (migration 0017, extension `unaccent`).
  // Deux fixtures délibérément construites CHACUNE dans un seul sens, pour
  // que le test ne puisse pas réussir par coïncidence : ACCENTUE porte les
  // accents dans le TITRE (requête sans accent doit quand même le trouver) ;
  // NON_ACCENTUE porte les accents dans la REQUÊTE (contenu sans accent doit
  // quand même être trouvé). Un seul mot testé dans un seul sens ne
  // prouverait que la moitié de la symétrie.
  // -------------------------------------------------------------------------
  console.log("\nrecherche sans accents — symétrie dans les deux sens, cas réels (café, crêpière)");

  const ACCENT_ACCENTUE = generatePublicId();
  const ACCENT_NON_ACCENTUE = generatePublicId();

  try {
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
       values ($1, 'Réfrigérateur Électroménager Premium', $2, 'Électroménager', 'physique', 10, 'publie', 0)`,
      [ACCENT_ACCENTUE, enseigneIdSuppr]
    );
    await query(
      `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
       values ($1, 'Crepiere electrique et machine a cafe', $2, 'Autre', 'physique', 10, 'publie', 0)`,
      [ACCENT_NON_ACCENTUE, enseigneIdSuppr]
    );

    async function chercher(q: string): Promise<string[]> {
      const res = await getDealsList(new Request(`http://localhost/api/v1/deals?q=${encodeURIComponent(q)}&limit=50`));
      const body = (await res.json()) as { data: { publicId: string }[] };
      return body.data.map((d) => d.publicId);
    }

    const avantElectromenager = await chercher("electromenager");
    check(
      "AVANT le sens attendu : « electromenager » (sans accent) trouve le titre accentué « Électroménager »",
      avantElectromenager.includes(ACCENT_ACCENTUE)
    );
    check(
      "sens inverse : « Électroménager » (avec accent) trouve aussi le même titre",
      (await chercher("Électroménager")).includes(ACCENT_ACCENTUE)
    );

    const parCafeAccentue = await chercher("café");
    check(
      "« café » (avec accent) trouve un titre écrit SANS accent (« cafe »)",
      parCafeAccentue.includes(ACCENT_NON_ACCENTUE)
    );
    check(
      "« crêpière » (avec accent) trouve un titre écrit SANS accent (« crepiere »)",
      (await chercher("crêpière")).includes(ACCENT_NON_ACCENTUE)
    );
    check(
      "« cafe »/« crepiere » (sans accent) trouvent aussi le même titre non accentué",
      (await chercher("cafe")).includes(ACCENT_NON_ACCENTUE) && (await chercher("crepiere")).includes(ACCENT_NON_ACCENTUE)
    );

    check(
      "un mot absent des deux titres ne matche ni l'un ni l'autre (pas devenu trop permissif)",
      !(await chercher("téléphonie")).includes(ACCENT_ACCENTUE) && !(await chercher("téléphonie")).includes(ACCENT_NON_ACCENTUE)
    );
  } finally {
    await query("delete from deals where public_id = any($1::text[])", [[ACCENT_ACCENTUE, ACCENT_NON_ACCENTUE]]);
  }

  // ----------------------------------------------------------------
  // Expiration des deals publiés (lot SEO-2b) — même requête que la prod
  // (`expirerPublies`, apps/pipeline/_lib/expirerPublies.mjs), instants
  // fixes, jour marocain à décalage fixe (jourMaroc()). Chaque cas
  // tourne dans sa propre transaction, annulée à la fin : la requête touche
  // TOUS les `publie` de la base, les fixtures des autres blocs ne doivent
  // pas en garder la trace.
  // ----------------------------------------------------------------
  // ----------------------------------------------------------------
  // Sitemap découpé + seuil d'indexation des catégories (lot SEO-3) — base
  // réelle. Catégorie « Voyages » : on la porte exactement à 8 deals actifs
  // (seuil), puis à 7, et on vérifie sa présence puis son absence dans
  // /sitemap-hubs.xml. Bascule automatique, sans aucune configuration.
  // ----------------------------------------------------------------
  console.log("\nsitemap découpé — index, hubs, seuil d'indexation des catégories");
  {
    const lireXml = async (handler: (r: Request) => Promise<Response>, chemin: string) =>
      (await handler(new Request(`http://localhost${chemin}`))).text();

    const index = await lireXml(getSitemapIndex, "/sitemap.xml");
    check("/sitemap.xml est un sitemapindex", index.includes("<sitemapindex"));
    check(
      "/sitemap.xml renvoie vers sitemap-hubs et sitemap-deals",
      index.includes("/sitemap-hubs.xml</loc>") && index.includes("/sitemap-deals.xml</loc>")
    );

    const deja = await query<{ n: number }>(
      `select count(*)::int as n from deals
        where categorie = 'Voyages' and statut = 'publie' and supprime_le is null
          and (date_fin is null or date_fin >= public.jour_maroc())`
    );
    const aCreer = Math.max(0, 8 - (deja[0]?.n ?? 0));
    const idsVoyages = Array.from({ length: aCreer }, () => generatePublicId());
    try {
      for (const id of idsVoyages) {
        await query(
          `insert into deals (public_id, titre, categorie, type, prix_promo, prix_normal, statut, score)
           values ($1, 'Sitemap hubs — test seuil', 'Voyages', 'en_ligne', 50, 100, 'publie', 0)`,
          [id]
        );
      }
      const hubsA8 = await lireXml(getSitemapHubs, "/sitemap-hubs.xml");
      check("8 deals actifs → /categorie/voyages dans sitemap-hubs", hubsA8.includes("/categorie/voyages</loc>"));
      check("sitemap-hubs contient l'accueil", hubsA8.includes("<loc>https://") && hubsA8.includes("<priority>1</priority>"));
      check("sitemap-hubs contient /bons-plans (calendrier)", hubsA8.includes("/bons-plans</loc>"));
      check("sitemap-hubs contient /bons-plans/soldes-hiver (textes, sans édition)", hubsA8.includes("/bons-plans/soldes-hiver</loc>"));
      check("sitemap-hubs contient /bons-plans/black-friday (textes)", hubsA8.includes("/bons-plans/black-friday</loc>"));
      check("sitemap-hubs ne contient pas /bons-plans/ramadan (sans textes → noindex)", !hubsA8.includes("/bons-plans/ramadan</loc>"));
      check("sitemap-hubs ne contient jamais /categorie/autre", !hubsA8.includes("/categorie/autre</loc>"));

      if (idsVoyages.length > 0) {
        await query("delete from deals where public_id = $1", [idsVoyages[0]]);
        const hubsA7 = await lireXml(getSitemapHubs, "/sitemap-hubs.xml");
        check("7 deals actifs → /categorie/voyages retirée de sitemap-hubs", !hubsA7.includes("/categorie/voyages</loc>"));
      }

      const deals = await lireXml(getSitemapDeals, "/sitemap-deals.xml");
      check("sitemap-deals est un urlset de fiches /deal/", deals.includes("<urlset") && deals.includes("/deal/"));
      check("sitemap-deals ne contient aucun hub", !deals.includes("/categorie/") && !deals.includes("/enseigne/"));
    } finally {
      await query("delete from deals where public_id = any($1::text[])", [idsVoyages]);
    }
  }

  // ----------------------------------------------------------------
  // Black Friday (lot SEO-2i) : deals publiés actifs REVUS à la source dans
  // les 48 dernières heures, règle de remise SEUIL-1 (amendement 54), tous rayons.
  // ----------------------------------------------------------------
  console.log("\nBlack Friday — deals publiés revus sous 48 h");
  {
    const REVU = generatePublicId();
    const NON_REVU = generatePublicId();
    const SOUS_REMISE = generatePublicId();
    const REMISE_80 = generatePublicId();
    const REMISE_80_1 = generatePublicId();
    try {
      for (const [id, heures, prix] of [
        [REVU, 47, 50],
        [NON_REVU, 72, 50],
        [SOUS_REMISE, 1, 85],
        [REMISE_80, 1, 20],
        [REMISE_80_1, 1, 19.9],
      ] as const) {
        await query(
          `insert into deals (public_id, titre, categorie, type, prix_promo, prix_normal, statut, score, vu_le)
           values ($1, 'Black Friday — test revu', 'Maison', 'en_ligne', $2, 100, 'publie', 0,
                   now() - make_interval(hours => $3::int))`,
          [id, prix, heures]
        );
      }
      const ids = (await fetchDealsEvenement(1000)).map((d) => d.publicId);
      check("publié revu il y a 47 h → inclus", ids.includes(REVU));
      check("publié non revu depuis 3 jours → exclu", !ids.includes(NON_REVU));
      check("remise de 15 % → exclu", !ids.includes(SOUS_REMISE));
      check("remise de 80,0 % → inclus", ids.includes(REMISE_80));
      check("remise de 80,1 % → exclu", !ids.includes(REMISE_80_1));
      const SEUIL = [
        // [prix, prix barré, catégorie, retenu, libellé]
        [75, 100, "Mode", false, "25 % et 25 DH → exclu"],
        [225, 300, "Mode", true, "25 % et 75 DH → inclus"],
        [2900, 3000, "High-Tech", true, "High-Tech, 3 % et 100 DH → inclus"],
        [2900, 3000, "Maison", false, "Maison, 3 % et 100 DH → exclu"],
      ] as const;
      const idsSeuil = SEUIL.map(() => generatePublicId());
      try {
        for (const [i, [prix, barre, categorie]] of SEUIL.entries()) {
          await query(
            `insert into deals (public_id, titre, categorie, type, prix_promo, prix_normal, statut, score, vu_le)
             values ($1, 'SEUIL-1 — test événement', $2, 'en_ligne', $3, $4, 'publie', 0, now())`,
            [idsSeuil[i], categorie, prix, barre]
          );
        }
        const retenus = (await fetchDealsEvenement(1000)).map((d) => d.publicId);
        for (const [i, [, , , attendu, libelle]] of SEUIL.entries()) {
          check(`page événement, SEUIL-1 : ${libelle}`, retenus.includes(idsSeuil[i]!) === attendu);
        }
        // API de la liste (amendement 54) : aucune offre rattachée tant que le
        // marquage n'existe pas, tout est dans le complément.
        const liste = async (qs: string) => {
          const res = await getDealsList(new Request(`http://localhost/api/v1/deals?${qs}`));
          return { statut: res.status, ...((await res.json()) as { data: unknown[]; nextCursor: string | null; complement?: { publicId: string; categorie: string; vuLe?: string | null }[] }) };
        };
        const tout = await liste("evenement=soldes-hiver");
        const compl = tout.complement ?? [];
        check("GET /deals?evenement= : 24 cartes au plus en complément, avec vuLe", tout.statut === 200 && tout.data.length === 0 && tout.nextCursor === null && compl.length > 0 && compl.length <= 24 && compl.every((d) => typeof d.vuLe === "string"));
        const tech = (await liste("evenement=soldes-hiver&filtre=high-tech")).complement ?? [];
        check("GET /deals?evenement=&filtre= : catégorie appliquée, offre SEUIL-1 incluse", tech.every((d) => d.categorie === "High-Tech") && tech.some((d) => d.publicId === idsSeuil[2]));
        check("GET /deals?evenement= : curseur invalide refusé", (await liste("evenement=soldes-hiver&cursor=abc")).statut === 400);
        check("événement inconnu : liste ordinaire, sans complément", (await liste("evenement=inconnu")).complement === undefined);
      } finally {
        await query("delete from deals where public_id = any($1::text[])", [idsSeuil]);
      }
    } finally {
      await query("delete from deals where public_id = any($1::text[])", [[REVU, NON_REVU, SOUS_REMISE, REMISE_80, REMISE_80_1]]);
    }
  }

  // ----------------------------------------------------------------
  // Enseigne sous le seuil : hors sitemap-hubs à 7 deals actifs, présente à 8.
  // ----------------------------------------------------------------
  console.log("\nenseigne — seuil d'indexation (sitemap-hubs)");
  {
    const SLUG = "test-seuil-seo3";
    const ids = Array.from({ length: 8 }, () => generatePublicId());
    try {
      await query("insert into enseignes (slug, nom) values ($1, 'Test seuil SEO-3') on conflict (slug) do nothing", [SLUG]);
      for (const id of ids.slice(0, 7)) {
        await query(
          `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, statut, score)
           values ($1, 'Enseigne seuil — test', (select id from enseignes where slug = $2), 'Maison', 'en_ligne', 50, 100, 'publie', 0)`,
          [id, SLUG]
        );
      }
      const a7 = await (await getSitemapHubs(new Request("http://localhost/sitemap-hubs.xml"))).text();
      check("7 deals actifs → enseigne absente de sitemap-hubs", !a7.includes(`/enseigne/${SLUG}</loc>`));
      await query(
        `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, statut, score)
         values ($1, 'Enseigne seuil — test', (select id from enseignes where slug = $2), 'Maison', 'en_ligne', 50, 100, 'publie', 0)`,
        [ids[7], SLUG]
      );
      const a8 = await (await getSitemapHubs(new Request("http://localhost/sitemap-hubs.xml"))).text();
      check("8 deals actifs → enseigne présente dans sitemap-hubs", a8.includes(`/enseigne/${SLUG}</loc>`));
    } finally {
      await query("delete from deals where public_id = any($1::text[])", [ids]);
      await query("delete from produits where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
      await query("delete from enseignes where slug = $1", [SLUG]);
    }
  }

  // ----------------------------------------------------------------
  // Filtre de navigation (lot SEO-3b) : une catégorie n'est listée qu'avec
  // au moins 1 deal publié actif. « Gaming » à 0, puis à 1.
  // ----------------------------------------------------------------
  console.log("\nfiltre de navigation — catégories ayant au moins 1 deal actif");
  {
    const actifsGaming = await query<{ n: number }>(
      `select count(*)::int as n from deals
        where categorie = 'Gaming' and statut = 'publie' and supprime_le is null
          and (date_fin is null or date_fin >= public.jour_maroc())`
    );
    if ((actifsGaming[0]?.n ?? 0) === 0) {
      const avant = await categoriesFiltre();
      check("Gaming à 0 deal actif → absente du filtre", !avant.some((c) => c.slug === "gaming"));
      check("« Autre » jamais dans le filtre (pas de page)", !avant.some((c) => c.categorie === "Autre"));
      const ID_GAMING = generatePublicId();
      try {
        await query(
          `insert into deals (public_id, titre, categorie, type, prix_promo, prix_normal, statut, score)
           values ($1, 'Filtre — test Gaming', 'Gaming', 'en_ligne', 50, 100, 'publie', 0)`,
          [ID_GAMING]
        );
        const apres = await categoriesFiltre();
        check("Gaming à 1 deal actif → présente, slug gaming", apres.some((c) => c.slug === "gaming"));
      } finally {
        await query("delete from deals where public_id = $1", [ID_GAMING]);
      }
    } else {
      check("(base avec des deals Gaming : cas 0 deal non testable ici)", true);
    }
  }

  // ----------------------------------------------------------------
  // Fraîcheur (lot SEO-2e) : même écriture que la prod (`marquerReleves`,
  // `enregistrerRun`), dans une transaction annulée à la fin.
  // ----------------------------------------------------------------
  console.log("\nfraîcheur — vu_le et trace de passage par source");
  {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const { rows: enseignesVu } = await client.query<{ id: string }>(
        "insert into enseignes (slug, nom) values ('test-vu-le', 'Test vu_le') returning id"
      );
      const enseigneVu = enseignesVu[0]!.id;
      const ancien = "2026-01-01T00:00:00Z";
      const inserer = async (titre: string, statut: string, supprimeLe: string | null, prix = 50) => {
        const id = generatePublicId();
        await client.query(
          `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, statut, score, vu_le, updated_at, supprime_le)
           values ($1, $2, $3, 'Maison', 'en_ligne', $4, 100, $5, 0, $6, $6, $7)`,
          [id, titre, enseigneVu, prix, statut, ancien, supprimeLe]
        );
        return id;
      };
      const lire = async (id: string) =>
        (
          await client.query<{ vu: boolean; maj: boolean; prix: string }>(
            `select vu_le > $2::timestamptz as vu, updated_at > $2::timestamptz as maj, prix_promo as prix
               from deals where public_id = $1`,
            [id, ancien]
          )
        ).rows[0]!;

      const PUBLIE = await inserer("Vu le — deal retrouvé", "publie", null);
      const EXPIRE = await inserer("Vu le — deal retrouvé", "expire", null);
      const SUPPRIME = await inserer("Vu le — deal retrouvé", "publie", "2026-02-01T00:00:00Z");
      const AUTRE_PRIX = await inserer("Vu le — deal retrouvé", "publie", null, 60);

      const ids = await marquerReleves(client, {
        // Lu deux fois dans le run (deux rayons) : une seule mise à jour.
        releves: [
          { titre: "VU LE — DEAL RETROUVÉ", prix: 50 },
          { titre: "vu le — deal retrouvé", prix: 50 },
        ],
        enseigneId: enseigneVu,
      });
      const publie = await lire(PUBLIE);
      check("deal retrouvé (casse différente) → vu_le mis à jour", publie.vu);
      check("deal retrouvé → updated_at inchangé", !publie.maj);
      check("deal retrouvé → prix inchangé", Number(publie.prix) === 50);
      check("une seule ligne marquée", ids.length === 1);
      check("deal expiré → vu_le inchangé", !(await lire(EXPIRE)).vu);
      check("deal supprimé → vu_le inchangé", !(await lire(SUPPRIME)).vu);
      check("même titre, autre prix → vu_le inchangé", !(await lire(AUTRE_PRIX)).vu);

      const insereSansVu = generatePublicId();
      await client.query(
        `insert into deals (public_id, titre, categorie, type, prix_promo, statut, score)
         values ($1, 'Vu le — défaut', 'Autre', 'en_ligne', 10, 'auto_draft', 0)`,
        [insereSansVu]
      );
      const { rows: defaut } = await client.query<{ ok: boolean }>(
        "select vu_le is not null as ok from deals where public_id = $1",
        [insereSansVu]
      );
      check("insertion → vu_le renseigné", defaut[0]?.ok === true);

      await enregistrerRun(client, {
        source: "test-trace",
        cause: "deja_en_base",
        extraits: 12,
        retenus: 3,
        inseres: 0,
        doublons: 3,
        elementsLus: 250,
        plafondAtteint: true,
        interrompu: false,
        vus: 3,
      });
      await enregistrerRun(client, { source: "test-trace-echec", cause: "injoignable", extraits: 0, retenus: 0, inseres: 0, doublons: 0 });
      const { rows: traces } = await client.query<{
        source: string;
        elements_lus: number | null;
        plafond_atteint: boolean | null;
        interrompu: boolean | null;
        vus: number | null;
      }>("select source, elements_lus, plafond_atteint, interrompu, vus from pipeline_runs where source like 'test-trace%'");
      const trace = traces.find((t) => t.source === "test-trace");
      check(
        "trace par source avec plafond atteint",
        trace?.elements_lus === 250 && trace.plafond_atteint === true && trace.interrompu === false && trace.vus === 3
      );
      const echec = traces.find((t) => t.source === "test-trace-echec");
      check("source injoignable → trace NULL (non mesuré, pas zéro)", echec?.elements_lus === null && echec.vus === null);
    } finally {
      await client.query("rollback");
      client.release();
    }
  }

  // ----------------------------------------------------------------
  // « Revu » = présent à la source (lot SEO-2e-bis), de bout en bout : le
  // VRAI insert-deals.mjs sur une archive et sa trace.
  // ----------------------------------------------------------------
  console.log("\nfraîcheur — revu avant les filtres (insert-deals.mjs réel)");
  {
    const SLUG_REVU = "test-revu-source";
    const dossier = mkdtempSync(nodePath.join(tmpdir(), "revu-source-"));
    const ancien = "2026-01-01T00:00:00Z";
    const ids = { sousSeuil: generatePublicId(), nonRemise: generatePublicId(), autrePrix: generatePublicId() };
    try {
      await query("insert into enseignes (slug, nom) values ($1, 'Test revu source')", [SLUG_REVU]);
      for (const [id, titre, prix] of [
        [ids.sousSeuil, "Revu source — sous le seuil", 95],
        [ids.nonRemise, "Revu source — plus remisé", 70],
        [ids.autrePrix, "Revu source — autre prix", 50],
      ] as const) {
        await query(
          `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, statut, score, vu_le, updated_at)
           values ($1, $2, (select id from enseignes where slug = $3), 'Maison', 'en_ligne', $4, 100, 'publie', 0, $5, $5)`,
          [id, titre, SLUG_REVU, prix, ancien]
        );
      }
      const archive = nodePath.join(dossier, "2026-11-23_05-00_test-revu-source.json");
      // L'archive ne porte que l'élément sous le seuil (5 % < 30 %) ; les deux
      // autres n'ont été que LUS (écartés par le scraper).
      ecrireArchiveEtTrace(
        archive,
        [
          {
            titre: "Revu source — sous le seuil",
            enseigne: SLUG_REVU,
            ville: "National",
            categorie: "Maison",
            type: "en_ligne",
            prix_promo: 95,
            prix_normal: 100,
            lien: "https://exemple.test/produit",
            statut: "auto_draft",
          },
        ],
        {
          lus: 3,
          plafondAtteint: false,
          interrompu: false,
          enseigne: SLUG_REVU,
          releves: [
            { titre: "REVU SOURCE — SOUS LE SEUIL", prix: 95 },
            { titre: "Revu source — plus remisé", prix: 70 },
            { titre: "Revu source — autre prix", prix: 60 },
          ],
        }
      );
      execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", archive], {
        cwd: nodePath.resolve(process.cwd(), "../pipeline"),
        env: process.env,
        stdio: "pipe",
      });

      const lire = async (id: string) =>
        (
          await query<{ vu: boolean; maj: boolean }>(
            `select vu_le > $2::timestamptz as vu, updated_at > $2::timestamptz as maj from deals where public_id = $1`,
            [id, ancien]
          )
        )[0];
      check("élément sous le seuil, deal publié → vu_le mis à jour", (await lire(ids.sousSeuil))?.vu === true);
      check("élément sous le seuil → updated_at inchangé", (await lire(ids.sousSeuil))?.maj === false);
      check("élément lu mais écarté par le scraper → vu_le mis à jour", (await lire(ids.nonRemise))?.vu === true);
      check("élément au prix différent → vu_le inchangé", (await lire(ids.autrePrix))?.vu === false);
      const lignes = await query<{ n: number }>(
        "select count(*)::int as n from deals where enseigne_id = (select id from enseignes where slug = $1)",
        [SLUG_REVU]
      );
      check("rien d'inséré", lignes[0]?.n === 3);
      const run = await query<{ elements_lus: number; vus: number; inseres: number }>(
        "select elements_lus, vus, inseres from pipeline_runs where source = 'test-revu-source' order by cree_le desc limit 1"
      );
      check(
        "trace : « revus » compte les correspondances",
        run[0]?.elements_lus === 3 && run[0]?.vus === 2 && run[0]?.inseres === 0
      );
    } finally {
      rmSync(dossier, { recursive: true, force: true });
      await query("delete from pipeline_runs where source = 'test-revu-source'");
      await query("delete from deals where public_id = any($1::text[])", [Object.values(ids)]);
      await query("delete from produits where enseigne_id = (select id from enseignes where slug = $1)", [SLUG_REVU]);
      await query("delete from enseignes where slug = $1", [SLUG_REVU]);
    }
  }

  // ----------------------------------------------------------------
  // Publication automatique (lot SEO-2g) — même requête que la prod. Chaque
  // cas tourne dans sa transaction, annulée à la fin, après avoir écarté les
  // brouillons des autres blocs.
  // ----------------------------------------------------------------
  // ----------------------------------------------------------------
  // Réinsertion (lot SEO-2h), de bout en bout avec le VRAI insert-deals.mjs :
  // seul un rejet admin bloque le retour d'un produit.
  // ----------------------------------------------------------------
  console.log("\nréinsertion — seul un rejet admin bloque (insert-deals.mjs réel)");
  {
    const SLUG = "test-reinsertion";
    const dossier = mkdtempSync(nodePath.join(tmpdir(), "reinsertion-"));
    const ancien = "2026-01-01T00:00:00Z";
    const lien = (nom: string) => `https://exemple.test/reinsertion/${nom}`;
    const ids = {
      expireBrouillon: generatePublicId(),
      expirePublie: generatePublicId(),
      rejete: generatePublicId(),
      rejeteAutreLien: generatePublicId(),
      publie: generatePublicId(),
      brouillon: generatePublicId(),
    };
    const titres = {
      expireBrouillon: "Réinsertion — brouillon expiré",
      expirePublie: "Réinsertion — publié puis expiré",
      rejete: "Réinsertion — rejeté par l'admin",
      rejeteAutreLien: "Réinsertion — rejeté, lien changé",
      publie: "Réinsertion — publié actif",
      brouillon: "Réinsertion — brouillon actif",
    };
    const compter = async (titre: string) =>
      (
        await query<{ n: number }>(
          `select count(*)::int as n from deals
            where enseigne_id = (select id from enseignes where slug = $1) and titre = $2`,
          [SLUG, titre]
        )
      )[0]?.n;
    try {
      await query("insert into enseignes (slug, nom) values ($1, 'Test réinsertion')", [SLUG]);
      for (const [cle, statut] of [
        ["expireBrouillon", "expire"],
        ["expirePublie", "expire"],
        ["rejete", "rejete"],
        ["rejeteAutreLien", "rejete"],
        ["publie", "publie"],
        ["brouillon", "auto_draft"],
      ] as const) {
        await query(
          `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score, vu_le, updated_at, motif_rejet)
           values ($1, $2, (select id from enseignes where slug = $3), 'Maison', 'en_ligne', 50, 100, $4, $5, 0, $6, $6,
                   case when $5 = 'rejete' then 'Test' end)`,
          [ids[cle], titres[cle], SLUG, lien(cle), statut, ancien]
        );
      }
      await query(
        `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
         values ($1, 'update_deal', 'deal', $2, '{"statut":{"avant":"auto_draft","apres":"publie"},"champs":{}}')`,
        [userId, ids.expirePublie]
      );
      for (const cle of ["rejete", "rejeteAutreLien"] as const) {
        await query(
          `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
           values ($1, 'update_deal', 'deal', $2, '{"statut":{"avant":"auto_draft","apres":"rejete"},"champs":{}}')`,
          [userId, ids[cle]]
        );
        await query(
          `insert into memoire_curation (empreinte, decision, deal_origine_public_id, motif, decide_par)
           values (empreinte_curation($1, $2, null), 'rejete', $3, 'Test', $4)`,
          [lien(cle), titres[cle], ids[cle], userId]
        );
      }

      const element = (cle: keyof typeof ids, lienElement = lien(cle)) => ({
        titre: titres[cle],
        prix_promo: 50,
        prix_normal: 100,
        categorie: "Maison",
        description: null,
        photo_url: null,
        lien: lienElement,
        date_fin: null,
        enseigne: SLUG,
        ville: "National",
        statut: "auto_draft",
      });
      const elements = [
        element("expireBrouillon"),
        element("expirePublie"),
        element("rejete"),
        element("rejeteAutreLien", lien("rejeteAutreLien-nouveau")),
        element("publie"),
        element("brouillon"),
      ];
      const archive = nodePath.join(dossier, "2026-11-23_05-00_test-reinsertion.json");
      ecrireArchiveEtTrace(archive, elements, {
        lus: elements.length,
        plafondAtteint: false,
        interrompu: false,
        enseigne: SLUG,
        releves: elements.map((e) => ({ titre: e.titre, prix: e.prix_promo })),
      });
      const sortie = execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", archive], {
        cwd: nodePath.resolve(process.cwd(), "../pipeline"),
        env: process.env,
        stdio: "pipe",
      }).toString();

      check("brouillon expiré → réactivé, aucune nouvelle ligne", (await compter(titres.expireBrouillon)) === 1);
      check("publié puis expiré → réactivé, aucune nouvelle ligne", (await compter(titres.expirePublie)) === 1);
      check("rejeté par l'admin → bloqué", (await compter(titres.rejete)) === 1);
      check("rejeté, revenu sous un autre lien → bloqué", (await compter(titres.rejeteAutreLien)) === 1);
      check("publié actif → non inséré", (await compter(titres.publie)) === 1);
      check("brouillon actif → non inséré", (await compter(titres.brouillon)) === 1);
      const vuPublie = await query<{ vu: boolean }>("select vu_le > $2::timestamptz as vu from deals where public_id = $1", [
        ids.publie,
        ancien,
      ]);
      check("publié actif → vu_le mis à jour", vuPublie[0]?.vu === true);
      const reactive = await query<{ statut: string }>("select statut from deals where public_id = $1", [ids.expirePublie]);
      check("le produit revient en brouillon sur sa ligne", reactive[0]?.statut === "auto_draft");
      const resume = JSON.parse(sortie.match(/^RESUME_JSON=(.*)$/m)?.[1] ?? "{}") as {
        inseres?: number;
        doublons?: number;
        bloquesRejetAdmin?: number;
        reactives?: number;
      };
      check(
        "résumé : 0 inséré, 2 réactivés, 2 doublons actifs, 2 bloqués par un rejet admin",
        resume.inseres === 0 && resume.reactives === 2 && resume.doublons === 2 && resume.bloquesRejetAdmin === 2
      );
    } finally {
      rmSync(dossier, { recursive: true, force: true });
      await query("delete from pipeline_runs where source = 'test-reinsertion'");
      await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [Object.values(ids)]);
      await query("delete from memoire_curation where deal_origine_public_id = any($1::text[])", [Object.values(ids)]);
      await query("delete from deals where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
      await query("delete from produits where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
      await query("delete from enseignes where slug = $1", [SLUG]);
    }
  }

  // ----------------------------------------------------------------
  // Un produit, une fiche (lot SEO-2i), de bout en bout avec le VRAI
  // insert-deals.mjs. Fichier nommé `_kiabi` : source réelle du cron, pour
  // la publication automatique et le garde-fou de 25 %.
  // ----------------------------------------------------------------
  console.log("\nun produit, une fiche — réactivation, prix, image (insert-deals.mjs réel)");
  {
    const MARQUEUR_LUS = 7777;
    const dossier = mkdtempSync(nodePath.join(tmpdir(), "fiche-produit-"));
    const ancien = "2026-01-01T00:00:00Z";
    const creer: string[] = [];
    const lien = (nom: string) => `https://exemple.test/fiche/${nom}`;
    const photo = (nom: string) => `https://exemple.test/img/${nom}.jpg`;
    const inserer = async (
      slug: string,
      nom: string,
      statut: string,
      options: { submitter?: string; image?: string | null } = {}
    ) => {
      const id = generatePublicId();
      creer.push(id);
      await query("insert into enseignes (slug, nom) values ($1, $1) on conflict (slug) do nothing", [slug]);
      await query(
        `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score,
                            vu_le, updated_at, image_key, submitter_id, motif_rejet)
         values ($1, $2, (select id from enseignes where slug = $3), 'Maison', 'en_ligne', 50, 100, $4, $5, 0,
                 $6, $6, $7, $8, case when $5 = 'rejete' then 'Test' end)`,
        [id, `Fiche produit ${nom}`, slug, lien(nom), statut, ancien,
         options.image === undefined ? `deals/${id}.webp` : options.image, options.submitter ?? null]
      );
      return id;
    };
    const auditer = (id: string, apres: string) =>
      query(
        `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
         values ($1, 'update_deal', 'deal', $2, $3)`,
        [userId, id, JSON.stringify({ statut: { avant: "auto_draft", apres }, champs: {} })]
      );
    const lire = async (id: string) =>
      (
        await query<{ statut: string; prix: string; normal: string; image: string | null; source: string | null; vu: boolean; protege: boolean }>(
          `select d.statut, d.prix_promo as prix, d.prix_normal as normal, d.image_key as image, d.image_source as source,
                  d.vu_le > $2::timestamptz as vu, p.protege
             from deals d join deals_protection p using (public_id) where d.public_id = $1`,
          [id, ancien]
        )
      )[0];
    const lignesDe = async (nom: string) =>
      (await query<{ n: number }>("select count(*)::int as n from deals where titre = $1", [`Fiche produit ${nom}`]))[0]?.n;
    const element = (slug: string, nom: string, prix: number, prixNormal: number | null = 100) => ({
      titre: `Fiche produit ${nom}`,
      prix_promo: prix,
      prix_normal: prixNormal,
      categorie: "Maison",
      description: null,
      photo_url: photo(nom),
      lien: lien(nom),
      date_fin: null,
      enseigne: slug,
      ville: "National",
      statut: "auto_draft",
    });
    const releve = (e: ReturnType<typeof element>) => ({
      titre: e.titre,
      prix: e.prix_promo,
      prixNormal: e.prix_normal,
      lien: e.lien,
      dateFin: null,
      photoUrl: e.photo_url,
    });
    const lancer = (slug: string, fichier: string, archive: ReturnType<typeof element>[], lus: ReturnType<typeof element>[]) => {
      const chemin = nodePath.join(dossier, fichier);
      ecrireArchiveEtTrace(chemin, archive, {
        lus: MARQUEUR_LUS,
        plafondAtteint: false,
        interrompu: false,
        enseigne: slug,
        releves: lus.map(releve),
      });
      return execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", chemin], {
        cwd: nodePath.resolve(process.cwd(), "../pipeline"),
        env: process.env,
        stdio: "pipe",
      }).toString();
    };
    try {
      const expireBrouillon = await inserer("kiabi", "expire-brouillon", "expire");
      const imageBrouillon = (await lire(expireBrouillon))?.image;
      const expirePublie = await inserer("kiabi", "expire-publie", "expire");
      await auditer(expirePublie, "publie");
      const baisse = await inserer("kiabi", "baisse", "publie");
      const hausse = await inserer("kiabi", "hausse", "publie");
      const stables: string[] = [];
      for (const nom of ["stable-1", "stable-2", "stable-3", "stable-4"]) stables.push(await inserer("kiabi", nom, "publie"));
      const rejete = await inserer("kiabi", "rejete", "rejete");
      await auditer(rejete, "rejete");
      await query(
        `insert into memoire_curation (empreinte, decision, deal_origine_public_id, motif, decide_par)
         values (empreinte_curation($1, '', null), 'rejete', $2, 'Test', $3)`,
        [lien("rejete"), rejete, userId]
      );
      const soumis = await inserer("kiabi", "soumis", "expire", { submitter: userId });

      const archive = [
        element("kiabi", "expire-brouillon", 45),
        element("kiabi", "expire-publie", 45),
        element("kiabi", "rejete", 45),
        element("kiabi", "soumis", 45),
      ];
      const lus = [
        ...archive,
        element("kiabi", "baisse", 40),
        element("kiabi", "hausse", 95),
        ...["stable-1", "stable-2", "stable-3", "stable-4"].map((n) => element("kiabi", n, 50)),
      ];
      const sortie = lancer("kiabi", "2026-11-23_05-00_kiabi.json", archive, lus);
      const resume = JSON.parse(sortie.match(/^RESUME_JSON=(.*)$/m)?.[1] ?? "{}") as Record<string, number>;

      const a = await lire(expireBrouillon);
      check("brouillon expiré → même public_id, en brouillon, nouveau prix", a?.statut === "auto_draft" && Number(a.prix) === 45);
      check("brouillon expiré → aucune nouvelle ligne", (await lignesDe("expire-brouillon")) === 1);
      check("image conservée, URL source mémorisée", a?.image === imageBrouillon && a?.source === photo("expire-brouillon"));
      check("réactivation d'un jamais publié → reste non protégé", a?.protege === false);
      const trace = await query<{ details: Record<string, unknown>; action: string }>(
        "select action, details from journal_audit where cible_id = $1",
        [expireBrouillon]
      );
      check(
        "trace de réactivation",
        trace.length === 1 && trace[0]?.action === "update_deal" && trace[0]?.details.operation === "reactivation"
      );

      const client = await getPool().connect();
      try {
        await client.query("begin");
        await client.query(
          "update deals set supprime_le = now() where statut = 'auto_draft' and supprime_le is null and public_id <> $1",
          [expirePublie]
        );
        const decisions = await appliquerPublicationAuto(client);
        check("publié puis expiré → de nouveau publié, même URL", decisions.find((d) => d.publicId === expirePublie)?.programme === true);
      } finally {
        await client.query("rollback");
        client.release();
      }
      check("publié puis expiré → aucune nouvelle ligne", (await lignesDe("expire-publie")) === 1);

      const b = await lire(baisse);
      check("publié, prix en baisse → prix mis à jour sur la même ligne", b?.statut === "publie" && Number(b.prix) === 40);
      check("prix en baisse → aucune nouvelle ligne", (await lignesDe("baisse")) === 1);
      const h = await lire(hausse);
      check("prix en hausse sous les critères → expire", h?.statut === "expire" && Number(h.prix) === 50);
      check("prix stable → inchangé et revu", (await lire(stables[0]!))?.vu === true);
      const r = await lire(rejete);
      check("rejet admin → bloqué, ligne intacte", r?.statut === "rejete" && Number(r.prix) === 50 && (await lignesDe("rejete")) === 1);
      const s = await lire(soumis);
      check("soumission expirée → ni réactivée, ni dupliquée", s?.statut === "expire" && (await lignesDe("soumis")) === 1);
      check(
        "résumé : réactivés, mis à jour, expirés",
        resume.reactives === 2 && resume.misAJour === 1 && resume.expiresPrix === 1 && resume.inseres === 0
      );

      const garde1 = await inserer("universparadiscount", "garde-1", "publie");
      const garde2 = await inserer("universparadiscount", "garde-2", "publie");
      const hausses = [element("universparadiscount", "garde-1", 95), element("universparadiscount", "garde-2", 95)];
      const sortieGarde = lancer("universparadiscount", "2026-11-23_05-00_universparadiscount.json", [], hausses);
      const resumeGarde = JSON.parse(sortieGarde.match(/^RESUME_JSON=(.*)$/m)?.[1] ?? "{}") as Record<string, number>;
      check(
        "plus de 25 % à expirer → aucune expiration sur ce run",
        (await lire(garde1))?.statut === "publie" && (await lire(garde2))?.statut === "publie" && resumeGarde.expirationsBloquees === 2
      );
    } finally {
      rmSync(dossier, { recursive: true, force: true });
      await query("delete from pipeline_runs where elements_lus = $1", [MARQUEUR_LUS]);
      await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [creer]);
      await query("delete from memoire_curation where deal_origine_public_id = any($1::text[])", [creer]);
      await query("delete from deals where public_id = any($1::text[])", [creer]);
    }
  }

  // ----------------------------------------------------------------
  // Fusion des fiches (lot SEO-2j) : redirection, sitemap, et VRAI
  // insert-deals.mjs : c'est toujours la fiche conservée qui est touchée.
  // ----------------------------------------------------------------
  // ----------------------------------------------------------------
  // Portée d'un rejet admin (lot SEO-2k), de bout en bout avec le VRAI
  // insert-deals.mjs, puis la publication automatique.
  // ----------------------------------------------------------------
  // ----------------------------------------------------------------
  // Promo terminée à la source (lot SEO-2l), de bout en bout avec le VRAI
  // insert-deals.mjs. Jours marocains, public.jour_maroc().
  // ----------------------------------------------------------------
  console.log("\npromo terminée à la source — ignorée avant toute étape");
  {
    const MARQUEUR_LUS = 6666;
    const dossier = mkdtempSync(nodePath.join(tmpdir(), "promo-terminee-"));
    const ancien = "2026-01-01T00:00:00Z";
    const ids = {
      publiee: generatePublicId(),
      expiree: generatePublicId(),
      publieeDuJour: generatePublicId(),
      expireeDuJour: generatePublicId(),
    };
    const titre = (nom: string) => `Promo terminée ${nom}`;
    const lien = (nom: string) => `https://exemple.test/promo-terminee/${nom}`;
    const lire = async (id: string) =>
      (
        await query<{ statut: string; prix: string; vu: boolean; maj: boolean }>(
          `select statut, prix_promo as prix, vu_le > $2::timestamptz as vu, updated_at > $2::timestamptz as maj
             from deals where public_id = $1`,
          [id, ancien]
        )
      )[0];
    try {
      await query("insert into enseignes (slug, nom) values ('kiabi', 'kiabi') on conflict (slug) do nothing");
      const jours = await query<{ hier: string; jour: string }>(
        `select (public.jour_maroc() - 1)::text as hier,
                public.jour_maroc()::text as jour`
      );
      const { hier, jour } = jours[0]!;
      for (const [cle, statut] of [
        ["publiee", "publie"],
        ["expiree", "expire"],
        ["publieeDuJour", "publie"],
        ["expireeDuJour", "expire"],
      ] as const) {
        await query(
          `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score, vu_le, updated_at)
           values ($1, $2, (select id from enseignes where slug = 'kiabi'), 'Maison', 'en_ligne', 50, 100, $3, $4, 0, $5, $5)`,
          [ids[cle], titre(cle), lien(cle), statut, ancien]
        );
        await query(
          `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
           values ($1, 'update_deal', 'deal', $2, '{"statut":{"avant":"auto_draft","apres":"publie"},"champs":{}}')`,
          [userId, ids[cle]]
        );
      }
      const element = (nom: string, prix: number, dateFin: string) => ({
        titre: titre(nom),
        prix_promo: prix,
        prix_normal: 100,
        categorie: "Maison",
        description: null,
        photo_url: null,
        lien: lien(nom),
        date_fin: dateFin,
        enseigne: "kiabi",
        ville: "National",
        statut: "auto_draft",
      });
      const archive = [
        element("publiee", 40, hier),
        element("expiree", 45, hier),
        element("nouvelle", 45, hier),
        element("publieeDuJour", 40, jour),
        element("expireeDuJour", 45, jour),
      ];
      // Même prix que la fiche, date passée : ne doit pas compter comme « revu ».
      const memePrix = { ...element("publiee", 50, hier) };
      const chemin = nodePath.join(dossier, "2026-11-23_05-00_kiabi.json");
      ecrireArchiveEtTrace(chemin, archive, {
        lus: MARQUEUR_LUS,
        plafondAtteint: false,
        interrompu: false,
        enseigne: "kiabi",
        releves: [...archive, memePrix].map((e) => ({
          titre: e.titre,
          prix: e.prix_promo,
          prixNormal: e.prix_normal,
          lien: e.lien,
          dateFin: e.date_fin,
          photoUrl: null,
        })),
      });
      const sortie = execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", chemin], {
        cwd: nodePath.resolve(process.cwd(), "../pipeline"),
        env: process.env,
        stdio: "pipe",
      }).toString();
      const resume = JSON.parse(sortie.match(/^RESUME_JSON=(.*)$/m)?.[1] ?? "{}") as Record<string, number>;

      const p = await lire(ids.publiee);
      check("date passée, fiche publiée → aucun changement", p?.statut === "publie" && Number(p.prix) === 50 && p.maj === false);
      check("date passée, fiche publiée → vu_le inchangé", p?.vu === false);
      const e = await lire(ids.expiree);
      check("date passée, fiche expirée → pas de réactivation", e?.statut === "expire" && Number(e.prix) === 50 && e.vu === false);
      const n = await query<{ n: number }>("select count(*)::int as n from deals where titre = $1", [titre("nouvelle")]);
      check("date passée, produit inconnu → non inséré", n[0]?.n === 0);
      const pj = await lire(ids.publieeDuJour);
      check("date de fin du jour → fiche publiée mise à jour", pj?.statut === "publie" && Number(pj.prix) === 40 && pj.vu === true);
      const ej = await lire(ids.expireeDuJour);
      check("date de fin du jour → fiche expirée réactivée", ej?.statut === "auto_draft" && Number(ej.prix) === 45);
      check("trace : éléments ignorés comptés", resume.ignoresDateFinPassee === 4);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
      await query("delete from pipeline_runs where elements_lus = $1", [MARQUEUR_LUS]);
      await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [Object.values(ids)]);
      await query("delete from deals where public_id = any($1::text[])", [Object.values(ids)]);
    }
  }

  // ----------------------------------------------------------------
  // Une purge ne bloque pas (lot SEO-2m), de bout en bout avec le VRAI
  // insert-deals.mjs et la vraie publication automatique.
  // ----------------------------------------------------------------
  console.log("\nrejet Purge — ne bloque jamais un produit");
  {
    const MARQUEUR_LUS = 5555;
    const dossier = mkdtempSync(nodePath.join(tmpdir(), "purge-"));
    const ancien = "2026-01-01T00:00:00Z";
    const titreDe = (nom: string) => `Purge produit ${nom}`;
    const lienDe = (nom: string) => `https://exemple.test/purge/${nom}`;
    const inserer = async (nom: string, statut: string, motif: string | null = null) => {
      const id = generatePublicId();
      await query(
        `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score,
                            vu_le, updated_at, image_key, motif_rejet)
         values ($1, $2, (select id from enseignes where slug = 'kiabi'), 'Maison', 'en_ligne', 50, 100, $3, $4, 0,
                 now(), $5, 'deals/test.webp', $6)`,
        [id, titreDe(nom), lienDe(nom), statut, ancien, motif]
      );
      return id;
    };
    const auditer = (id: string, apres: string) =>
      query(
        `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
         values ($1, 'update_deal', 'deal', $2, $3)`,
        [userId, id, JSON.stringify({ statut: { avant: "auto_draft", apres }, champs: {} })]
      );
    const memoriser = (nom: string, id: string, motif: string | null) =>
      query(
        `insert into memoire_curation (empreinte, decision, deal_origine_public_id, motif, decide_par)
         values (empreinte_curation($1, '', null), 'rejete', $2, $3, $4)`,
        [lienDe(nom), id, motif, userId]
      );
    const rejeter = async (nom: string, motif: string | null) => {
      const id = await inserer(nom, "rejete", motif);
      await auditer(id, "rejete");
      await memoriser(nom, id, motif);
      return id;
    };
    const fiches = (nom: string) =>
      query<{ public_id: string; statut: string; prix: string }>(
        "select public_id, statut, prix_promo as prix from deals where titre = $1 and statut <> 'rejete'",
        [titreDe(nom)]
      );
    const element = (nom: string, prix: number) => ({
      titre: titreDe(nom),
      prix_promo: prix,
      prix_normal: 100,
      categorie: "Maison",
      description: null,
      photo_url: null,
      lien: lienDe(nom),
      date_fin: null,
      enseigne: "kiabi",
      ville: "National",
      statut: "auto_draft",
    });
    try {
      await query("insert into enseignes (slug, nom) values ('kiabi', 'kiabi') on conflict (slug) do nothing");
      await rejeter("nouveau", "Purge");
      await rejeter("casse", "purge");
      await rejeter("deux-fois", "Purge");
      const expiree = await inserer("reactivable", "expire");
      await auditer(expiree, "publie");
      await rejeter("reactivable", "Purge");
      await rejeter("hors-sujet", "Hors sujet");
      await rejeter("sans-motif", null);
      await rejeter("mixte", "Purge");
      await rejeter("mixte", "Hors sujet");
      const publiee = await inserer("deja-publiee", "publie");
      await auditer(publiee, "publie");
      const brouillon = await inserer("deja-publiee", "auto_draft");
      await memoriser("deja-publiee", brouillon, "Purge");

      const archive = [
        element("nouveau", 45),
        element("casse", 45),
        element("deux-fois", 45),
        element("deux-fois", 42),
        element("reactivable", 45),
        element("hors-sujet", 45),
        element("sans-motif", 45),
        element("mixte", 45),
      ];
      const chemin = nodePath.join(dossier, "2026-11-23_05-00_kiabi.json");
      ecrireArchiveEtTrace(chemin, archive, {
        lus: MARQUEUR_LUS,
        plafondAtteint: false,
        interrompu: false,
        enseigne: "kiabi",
        releves: archive.map((e) => ({
          titre: e.titre,
          prix: e.prix_promo,
          prixNormal: e.prix_normal,
          lien: e.lien,
          dateFin: null,
          photoUrl: null,
        })),
      });
      const sortie = execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", chemin], {
        cwd: nodePath.resolve(process.cwd(), "../pipeline"),
        env: process.env,
        stdio: "pipe",
      }).toString();
      const resume = JSON.parse(sortie.match(/^RESUME_JSON=(.*)$/m)?.[1] ?? "{}") as Record<string, number>;

      const nouveau = (await fiches("nouveau"))[0];
      check("rejet Purge, jamais publié → réinséré en brouillon", nouveau?.statut === "auto_draft");
      check("motif « purge » en minuscules → même règle", (await fiches("casse"))[0]?.statut === "auto_draft");
      check("même produit lu deux fois → une seule fiche", (await fiches("deux-fois")).length === 1);
      const r = (await fiches("reactivable"))[0];
      check("rejet Purge, fiche expirée → réactivée, même public_id", r?.public_id === expiree && r.statut === "auto_draft" && Number(r.prix) === 45);
      check("autre motif, jamais publié → bloqué", (await fiches("hors-sujet")).length === 0);
      check("rejet sans motif, jamais publié → bloqué", (await fiches("sans-motif")).length === 0);
      check("Purge et autre motif, jamais publié → bloqué", (await fiches("mixte")).length === 0);
      check("résumé : 3 refus réels, 3 insérés, 1 réactivé", resume.bloquesRejetAdmin === 3 && resume.inseres === 3 && resume.reactives === 1);

      await query("update deals set image_key = 'deals/test.webp' where titre like 'Purge produit %' and image_key is null");
      const client = await getPool().connect();
      try {
        await client.query("begin");
        const decisions = await appliquerPublicationAuto(client);
        check("publication auto : produit purgé réinséré → publié", decisions.find((d) => d.publicId === nouveau?.public_id)?.programme === true);
        check("publication auto : produit purgé réactivé → publié", decisions.find((d) => d.publicId === expiree)?.programme === true);
        const b = decisions.find((d) => d.publicId === brouillon);
        check("publication auto : Purge avec une autre fiche publiée → écarté", b?.programme === false && b.motifs.includes("deja_rejete"));
      } finally {
        await client.query("rollback");
        client.release();
      }
    } finally {
      rmSync(dossier, { recursive: true, force: true });
      const ids = (await query<{ public_id: string }>("select public_id from deals where titre like 'Purge produit %'")).map((l) => l.public_id);
      await query("delete from pipeline_runs where elements_lus = $1", [MARQUEUR_LUS]);
      await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [ids]);
      await query("delete from memoire_curation where deal_origine_public_id = any($1::text[])", [ids]);
      await query("delete from deals where public_id = any($1::text[])", [ids]);
    }
  }

  console.log("\nrejet admin — ne bloque que les produits jamais publiés");
  {
    const MARQUEUR_LUS = 9999;
    const dossier = mkdtempSync(nodePath.join(tmpdir(), "rejet-"));
    const ancien = "2026-01-01T00:00:00Z";
    const creer: string[] = [];
    const lienDe = (nom: string) => `https://exemple.test/rejet/${nom}`;
    const inserer = async (nom: string, statut: string) => {
      const id = generatePublicId();
      creer.push(id);
      await query(
        `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score,
                            vu_le, updated_at, image_key, motif_rejet)
         values ($1, $2, (select id from enseignes where slug = 'kiabi'), 'Maison', 'en_ligne', 50, 100, $3, $4, 0,
                 now(), $5, 'deals/test.webp', case when $4 = 'rejete' then 'Hors sujet' end)`,
        [id, `Rejet produit ${nom}`, lienDe(nom), statut, ancien]
      );
      return id;
    };
    const auditer = (id: string, apres: string) =>
      query(
        `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
         values ($1, 'update_deal', 'deal', $2, $3)`,
        [userId, id, JSON.stringify({ statut: { avant: "auto_draft", apres }, champs: {} })]
      );
    const rejeter = async (nom: string, publieAvant = false) => {
      const id = await inserer(nom, "rejete");
      if (publieAvant) await auditer(id, "publie");
      await auditer(id, "rejete");
      await query(
        `insert into memoire_curation (empreinte, decision, deal_origine_public_id, motif, decide_par)
         values (empreinte_curation($1, '', null), 'rejete', $2, 'Hors sujet', $3)`,
        [lienDe(nom), id, userId]
      );
      return id;
    };
    const lire = async (id: string) =>
      (await query<{ statut: string; prix: string }>("select statut, prix_promo as prix from deals where public_id = $1", [id]))[0];
    const lignes = async (nom: string) =>
      (await query<{ n: number }>("select count(*)::int as n from deals where titre = $1", [`Rejet produit ${nom}`]))[0]?.n;
    const element = (nom: string, prix: number) => ({
      titre: `Rejet produit ${nom}`,
      prix_promo: prix,
      prix_normal: 100,
      categorie: "Maison",
      description: null,
      photo_url: null,
      lien: lienDe(nom),
      date_fin: null,
      enseigne: "kiabi",
      ville: "National",
      statut: "auto_draft",
    });
    try {
      await query("insert into enseignes (slug, nom) values ('kiabi', 'kiabi') on conflict (slug) do nothing");
      const actif = await inserer("doublon-actif", "publie");
      await auditer(actif, "publie");
      const rejeteActif = await rejeter("doublon-actif");
      const expire = await inserer("doublon-expire", "expire");
      await auditer(expire, "publie");
      const rejeteExpire = await rejeter("doublon-expire");
      const jamais = await rejeter("jamais-publie");
      const retire = await rejeter("publie-puis-rejete", true);
      const brouillonRejete = await inserer("brouillon-rejete", "auto_draft");
      await query(
        `insert into memoire_curation (empreinte, decision, deal_origine_public_id, motif, decide_par)
         values (empreinte_curation($1, '', null), 'rejete', $2, 'Hors sujet', $3)`,
        [lienDe("brouillon-rejete"), brouillonRejete, userId]
      );

      const archive = [
        element("doublon-actif", 40),
        element("doublon-expire", 45),
        element("jamais-publie", 45),
        element("publie-puis-rejete", 45),
      ];
      const chemin = nodePath.join(dossier, "2026-11-23_05-00_kiabi.json");
      ecrireArchiveEtTrace(chemin, archive, {
        lus: MARQUEUR_LUS,
        plafondAtteint: false,
        interrompu: false,
        enseigne: "kiabi",
        releves: archive.map((e) => ({
          titre: e.titre,
          prix: e.prix_promo,
          prixNormal: e.prix_normal,
          lien: e.lien,
          dateFin: null,
          photoUrl: null,
        })),
      });
      const sortie = execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", chemin], {
        cwd: nodePath.resolve(process.cwd(), "../pipeline"),
        env: process.env,
        stdio: "pipe",
      }).toString();
      const resume = JSON.parse(sortie.match(/^RESUME_JSON=(.*)$/m)?.[1] ?? "{}") as Record<string, number>;

      check("produit publié, doublon rejeté → fiche conservée mise à jour", Number((await lire(actif))?.prix) === 40);
      check("la ligne rejetée reste rejetée", (await lire(rejeteActif))?.statut === "rejete" && Number((await lire(rejeteActif))?.prix) === 50);
      const r = await lire(expire);
      check("produit publié puis expiré, doublon rejeté → fiche conservée réactivée", r?.statut === "auto_draft" && Number(r.prix) === 45);
      check("jamais une fiche rejetée réactivée", (await lire(rejeteExpire))?.statut === "rejete");
      check("produit jamais publié et rejeté → bloqué", (await lire(jamais))?.statut === "rejete" && (await lignes("jamais-publie")) === 1);
      check("seule fiche publiée rejetée → bloqué", (await lire(retire))?.statut === "rejete" && (await lignes("publie-puis-rejete")) === 1);
      check("aucune nouvelle ligne", (await lignes("doublon-actif")) === 2 && (await lignes("doublon-expire")) === 2);
      check(
        "résumé : les deux types de rejet distingués",
        resume.rejetsDoublon === 2 && resume.bloquesRejetAdmin === 2 && resume.reactives === 1 && resume.misAJour === 1 && resume.inseres === 0
      );

      const client = await getPool().connect();
      try {
        await client.query("begin");
        const decisions = await appliquerPublicationAuto(client);
        check("publication auto : doublon rejeté → fiche conservée publiée", decisions.find((d) => d.publicId === expire)?.programme === true);
        const b = decisions.find((d) => d.publicId === brouillonRejete);
        check("publication auto : jamais publié et rejeté → écarté", b?.programme === false && b.motifs.includes("deja_rejete"));
      } finally {
        await client.query("rollback");
        client.release();
      }

      // Diffusions : une fiche fusionnée et sa fiche conservée sont le même produit.
      const conservee = await inserer("diffusion-conservee", "publie");
      const fusionnee = await inserer("diffusion-fusionnee", "expire");
      await query("update deals set fusionne_dans = $1 where public_id = $2", [conservee, fusionnee]);
      await query(
        `insert into diffusions (deal_id, canal, external_message_id, mode)
         values ((select id from deals where public_id = $1), 'telegram', 'message-fusionnee', 'production')`,
        [fusionnee]
      );
      const envois: string[] = [];
      const supprimes: string[] = [];
      const canalTest = {
        nom: "telegram",
        libelle: "Telegram",
        publier: async (m: { titre: string }) => {
          envois.push(m.titre);
          return { messageId: "nouveau", test: false };
        },
        supprimer: async (messageId: string) => {
          supprimes.push(messageId);
        },
      } as unknown as Parameters<typeof diffuser>[2];
      const admin = { id: userId } as unknown as Parameters<typeof diffuser>[0];
      const refus = await diffuser(admin, conservee, canalTest, "production");
      check("fiche conservée d'une fiche déjà diffusée → refus", refus.status === 409 && envois.length === 0);
      const annulation = await annuler(admin, conservee, canalTest);
      check("annulation depuis la fiche conservée → message de la fiche fusionnée", annulation.status === 200 && supprimes[0] === "message-fusionnee");
      const accepte = await diffuser(admin, conservee, canalTest, "production");
      check("après annulation → la fiche conservée se diffuse", accepte.status === 200 && envois.length === 1);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
      await query("delete from pipeline_runs where elements_lus = $1", [MARQUEUR_LUS]);
      await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [creer]);
      await query("delete from memoire_curation where deal_origine_public_id = any($1::text[])", [creer]);
      await query("delete from deals where public_id = any($1::text[]) and fusionne_dans is not null", [creer]);
      await query("delete from deals where public_id = any($1::text[])", [creer]);
    }
  }

  // ----------------------------------------------------------------
  // Fiches de deals expirés et doublons (lot EXP-2, CONTRAT-V1 §3,
  // quarante-sixième amendement).
  // ----------------------------------------------------------------
  console.log("\nfiches expirées et doublons — sitemap, image, promos de la même catégorie, redirection (EXP-2)");
  {
    const CAT = "Maison";
    const ids = {
      expiree: generatePublicId(),
      jamaisPubliee: generatePublicId(),
      active40: generatePublicId(),
      active60: generatePublicId(),
      activeFinie: generatePublicId(),
      activeExclue: generatePublicId(),
      doublonAvecCible: generatePublicId(),
      cibleDoublon: generatePublicId(),
      doublonSansCible: generatePublicId(),
      soeurRejetee: generatePublicId(),
    };
    const produits: number[] = [];
    const inserer = (
      id: string,
      titre: string,
      statut: string,
      prixPromo: number,
      opts: { motif?: string; produitId?: number | null; dateFin?: string | null; categorie?: string } = {}
    ) =>
      query(
        `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score,
                            motif_rejet, produit_id, date_fin, image_key)
         values ($1, $2, (select id from enseignes where slug = 'kiabi'), $3, 'en_ligne', $4, 100, $5, $6, 0, $7, $8, $9::date,
                 'deals/' || $1 || '.webp')`,
        [id, titre, opts.categorie ?? CAT, prixPromo, `https://exemple.test/exp2/${id}`, statut, opts.motif ?? null,
         opts.produitId ?? null, opts.dateFin ?? null]
      );
    const publier = (id: string) =>
      query(
        `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
         values ($1, 'update_deal', 'deal', $2, '{"statut":{"avant":"auto_draft","apres":"publie"},"champs":{}}')`,
        [userId, id]
      );
    try {
      await query("insert into enseignes (slug, nom) values ('kiabi', 'kiabi') on conflict (slug) do nothing");
      for (const titre of ["EXP-2 produit doublon avec cible", "EXP-2 produit doublon sans cible"]) {
        const [p] = await query<{ id: number }>(
          `insert into produits (enseigne_id, lien_canonique, titre, categorie)
           values ((select id from enseignes where slug = 'kiabi'), $1, $2, $3) returning id`,
          [`https://exemple.test/exp2/produit/${produits.length}`, titre, CAT]
        );
        produits.push(p!.id);
      }
      await inserer(ids.expiree, "EXP-2 fiche expirée", "expire", 50);
      await publier(ids.expiree);
      await inserer(ids.jamaisPubliee, "EXP-2 jamais publiée", "expire", 50);
      await inserer(ids.active40, "EXP-2 active moins 40", "publie", 60);
      await inserer(ids.active60, "EXP-2 active moins 60", "publie", 40);
      await inserer(ids.activeFinie, "EXP-2 active date de fin passée", "publie", 10, { dateFin: "2020-01-01" });
      await inserer(ids.activeExclue, "Champagne brut 75 cl", "publie", 5, { categorie: "Alimentaire" });
      await inserer(ids.cibleDoublon, "EXP-2 produit doublon avec cible", "publie", 50, { produitId: produits[0] });
      await inserer(ids.doublonAvecCible, "EXP-2 produit doublon avec cible", "rejete", 50, { motif: "Doublon", produitId: produits[0] });
      await inserer(ids.soeurRejetee, "EXP-2 produit doublon sans cible", "rejete", 50, { produitId: produits[1] });
      await inserer(ids.doublonSansCible, "EXP-2 produit doublon sans cible", "rejete", 50, { motif: "Doublon", produitId: produits[1] });

      // Sitemap : plus aucun deal expiré, même publié auparavant.
      const sitemap = await (await getSitemapDeals(new Request("http://localhost/sitemap-deals.xml"))).text();
      check("fiche publiée puis expirée absente du sitemap", !sitemap.includes(ids.expiree));
      check("fiche jamais publiée absente du sitemap", !sitemap.includes(ids.jamaisPubliee));
      check("deal publié présent dans le sitemap", sitemap.includes(ids.active40));
      const expiresAuSitemap = await query<{ n: number }>(
        `select count(*)::int as n from deals where statut = 'expire' and position(public_id in $1) > 0`,
        [sitemap]
      );
      check("sitemap : aucun deal expiré", expiresAuSitemap[0]?.n === 0);

      // Fiche expirée : toujours servie (API 200), image servie si publiée auparavant.
      check("fiche publiée puis expirée → API 200", (await getDeal(new Request("http://localhost/x"), { params: Promise.resolve({ publicId: ids.expiree }) })).status === 200);
      check("fiche publiée puis expirée → image servie", (await resolveDealImageKey(ids.expiree)) === `deals/${ids.expiree}.webp`);
      check("fiche jamais publiée → image non servie", (await resolveDealImageKey(ids.jamaisPubliee)) === null);

      // Promos de la même catégorie : actives seulement, remise décroissante, hors exclus, sans la fiche elle-même.
      const promos = await fetchPromosMemeCategorie({ publicId: ids.expiree, categorie: CAT });
      const promosIds = promos.map((d) => d.publicId);
      check(`promos de la même catégorie : au plus ${LIMITE_PROMOS_MEME_CATEGORIE}`, promos.length <= LIMITE_PROMOS_MEME_CATEGORIE);
      check("promos : toutes de la même catégorie et publiées", promos.every((d) => d.categorie === CAT && d.statut === "publie"));
      check("promos : ni la fiche elle-même ni un deal à date de fin passée", !promosIds.includes(ids.expiree) && !promosIds.includes(ids.activeFinie));
      const i60 = promosIds.indexOf(ids.active60);
      const i40 = promosIds.indexOf(ids.active40);
      check("promos : triées par remise décroissante (−60 % avant −40 %)", i60 !== -1 && (i40 === -1 || i60 < i40));
      const remises = promos.map((d) => (d.prixNormal ? 1 - d.prixPromo / d.prixNormal : 0));
      check("promos : remises décroissantes", remises.every((r, i) => i === 0 || r <= remises[i - 1]! + 1e-9));
      const exclues = await fetchPromosMemeCategorie({ publicId: ids.expiree, categorie: "Alimentaire" });
      check("promos : contenu exclu jamais proposé", !exclues.some((d) => d.publicId === ids.activeExclue));
      const vide = await query<{ categorie: string }>(
        `select c as categorie from unnest($1::text[]) c
          where not exists (select 1 from deals d where d.categorie = c and ${CONDITION_ACTIF})
          limit 1`,
        [Array.from(CATEGORIES)]
      );
      check("une catégorie sans promo active existe pour le test", Boolean(vide[0]));
      if (vide[0]) {
        check("catégorie sans promo active → aucune promo (bloc masqué)", (await fetchPromosMemeCategorie({ publicId: ids.expiree, categorie: vide[0].categorie as Deal["categorie"] })).length === 0);
      }

      // Doublons : redirection vers la fiche publiée du même produit, sinon 404 inchangé.
      check("doublon dont la fiche conservée est publiée → redirection", (await fetchCibleDoublon(ids.doublonAvecCible))?.publicId === ids.cibleDoublon);
      check("doublon sans fiche publiée → pas de redirection (404)", (await fetchCibleDoublon(ids.doublonSansCible)) === null);
      check("doublon sans fiche publiée → API 404", (await getDeal(new Request("http://localhost/x"), { params: Promise.resolve({ publicId: ids.doublonSansCible }) })).status === 404);
      check("deal publié → jamais redirigé comme doublon", (await fetchCibleDoublon(ids.cibleDoublon)) === null);
      check("rejet sans motif Doublon → pas de redirection", (await fetchCibleDoublon(ids.soeurRejetee)) === null);
    } finally {
      await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [Object.values(ids)]);
      await query("delete from deals where public_id = any($1::text[])", [Object.values(ids)]);
      await query("delete from produits where id = any($1::bigint[])", [produits]);
    }
  }

  console.log("\nfusion des fiches — redirection, sitemap, fiche conservée");
  {
    const MARQUEUR_LUS = 8888;
    const dossier = mkdtempSync(nodePath.join(tmpdir(), "fusion-"));
    const ancien = "2026-01-01T00:00:00Z";
    const ids = {
      garde: generatePublicId(),
      fusionnee: generatePublicId(),
      gardeExpiree: generatePublicId(),
      fusionneeExpiree: generatePublicId(),
    };
    const lienPrix = "https://exemple.test/fusion/prix";
    const lienRetour = "https://exemple.test/fusion/retour";
    const inserer = (id: string, titre: string, lien: string, statut: string, fusionneDans: string | null) =>
      query(
        `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score,
                            vu_le, updated_at, fusionne_dans)
         values ($1, $2, (select id from enseignes where slug = 'kiabi'), 'Maison', 'en_ligne', 50, 100, $3, $4, 0, $5, $5, $6)`,
        [id, titre, lien, statut, ancien, fusionneDans]
      );
    const lire = async (id: string) =>
      (
        await query<{ statut: string; prix: string; vu: boolean }>(
          "select statut, prix_promo as prix, vu_le > $2::timestamptz as vu from deals where public_id = $1",
          [id, ancien]
        )
      )[0];
    try {
      await query("insert into enseignes (slug, nom) values ('kiabi', 'kiabi') on conflict (slug) do nothing");
      await inserer(ids.garde, "Fusion produit prix", lienPrix, "publie", null);
      await inserer(ids.fusionnee, "Fusion produit prix", lienPrix, "expire", ids.garde);
      await inserer(ids.gardeExpiree, "Fusion produit retour", lienRetour, "expire", null);
      await inserer(ids.fusionneeExpiree, "Fusion produit retour", lienRetour, "expire", ids.gardeExpiree);
      for (const id of Object.values(ids)) {
        await query(
          `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
           values ($1, 'update_deal', 'deal', $2, '{"statut":{"avant":"auto_draft","apres":"publie"},"champs":{}}')`,
          [userId, id]
        );
      }

      check("fiche fusionnée → redirection vers la fiche conservée", (await fetchCibleFusion(ids.fusionnee))?.publicId === ids.garde);
      check("fiche conservée → pas de redirection", (await fetchCibleFusion(ids.garde)) === null);
      const sitemap = await (await getSitemapDeals(new Request("http://localhost/sitemap-deals.xml"))).text();
      check("fiche fusionnée absente du sitemap", !sitemap.includes(ids.fusionnee));
      check("fiche conservée présente dans le sitemap", sitemap.includes(ids.garde));

      let refuse = false;
      try {
        await query("update deals set statut = 'publie' where public_id = $1", [ids.fusionnee]);
      } catch {
        refuse = true;
      }
      check("fiche fusionnée : republication refusée par la base", refuse);

      const element = (titre: string, lien: string, prix: number) => ({
        titre,
        prix_promo: prix,
        prix_normal: 100,
        categorie: "Maison",
        description: null,
        photo_url: null,
        lien,
        date_fin: null,
        enseigne: "kiabi",
        ville: "National",
        statut: "auto_draft",
      });
      const archive = [element("Fusion produit prix", lienPrix, 40), element("Fusion produit retour", lienRetour, 45)];
      const chemin = nodePath.join(dossier, "2026-11-23_05-00_kiabi.json");
      ecrireArchiveEtTrace(chemin, archive, {
        lus: MARQUEUR_LUS,
        plafondAtteint: false,
        interrompu: false,
        enseigne: "kiabi",
        releves: archive.map((e) => ({
          titre: e.titre,
          prix: e.prix_promo,
          prixNormal: e.prix_normal,
          lien: e.lien,
          dateFin: null,
          photoUrl: null,
        })),
      });
      execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", chemin], {
        cwd: nodePath.resolve(process.cwd(), "../pipeline"),
        env: process.env,
        stdio: "pipe",
      });

      check("prix changé → fiche conservée mise à jour", Number((await lire(ids.garde))?.prix) === 40);
      const f1 = await lire(ids.fusionnee);
      check("prix changé → fiche fusionnée intacte", f1?.statut === "expire" && Number(f1.prix) === 50 && f1.vu === false);
      const g2 = await lire(ids.gardeExpiree);
      check("produit revenu → fiche conservée réactivée", g2?.statut === "auto_draft" && Number(g2.prix) === 45);
      const f2 = await lire(ids.fusionneeExpiree);
      check("produit revenu → fiche fusionnée jamais réactivée", f2?.statut === "expire" && Number(f2.prix) === 50);
      const total = await query<{ n: number }>("select count(*)::int as n from deals where titre like 'Fusion produit %'");
      check("aucune nouvelle ligne", total[0]?.n === 4);

      await query("update deals set supprime_le = now() where public_id = $1", [ids.garde]);
      check("fiche conservée supprimée → plus de redirection vers un 404", (await fetchCibleFusion(ids.fusionnee)) === null);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
      await query("delete from pipeline_runs where elements_lus = $1", [MARQUEUR_LUS]);
      await query("delete from journal_audit where cible_type = 'deal' and cible_id = any($1::text[])", [Object.values(ids)]);
      await query("delete from deals where public_id = any($1::text[]) and fusionne_dans is not null", [Object.values(ids)]);
      await query("delete from deals where public_id = any($1::text[])", [Object.values(ids)]);
    }
  }

  console.log("\npublication automatique — critères, plafond, soumissions, interrupteur");
  {
    type CasBrouillon = {
      titre?: string;
      enseigne?: string;
      lien?: string | null;
      categorie?: string;
      prixPromo?: number;
      prixNormal?: number | null;
      image?: string | null;
      vuIlYaHeures?: number;
      dateFinDecalage?: number | null;
      submitter?: string | null;
    };
    const insererBrouillon = async (client: PoolClient, c: CasBrouillon = {}) => {
      const id = generatePublicId();
      const slug = c.enseigne ?? "kiabi";
      await client.query("insert into enseignes (slug, nom) values ($1, $1) on conflict (slug) do nothing", [slug]);
      await client.query(
        `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, image_key, lien,
                            statut, score, vu_le, date_fin, submitter_id)
         values ($1, $2, (select id from enseignes where slug = $3), $4, 'en_ligne', $5, $6, $7, $8, 'auto_draft', 0,
                 now() - make_interval(hours => $9::int),
                 case when $10::int is null then null
                      else public.jour_maroc() + $10::int end,
                 $11)`,
        [
          id,
          c.titre ?? `Publication auto ${id}`,
          slug,
          c.categorie ?? "Mode",
          c.prixPromo ?? 60,
          c.prixNormal === undefined ? 100 : c.prixNormal,
          c.image === undefined ? "deals/test.webp" : c.image,
          c.lien === undefined ? `https://exemple.test/${id}` : c.lien,
          c.vuIlYaHeures ?? 1,
          c.dateFinDecalage ?? null,
          c.submitter ?? null,
        ]
      );
      return id;
    };
    const dansTransaction = async <T,>(fn: (client: PoolClient) => Promise<T>): Promise<T> => {
      const client = await getPool().connect();
      try {
        await client.query("begin");
        await client.query("update deals set supprime_le = now() where statut = 'auto_draft' and supprime_le is null");
        return await fn(client);
      } finally {
        await client.query("rollback");
        client.release();
      }
    };
    const casSimple = (c: CasBrouillon) =>
      dansTransaction(async (client) => {
        const id = await insererBrouillon(client, c);
        const decisions = await appliquerPublicationAuto(client);
        const { rows } = await client.query<{ statut: string; motifs: string[] | null }>(
          "select statut, motifs_publication_auto as motifs from deals where public_id = $1",
          [id]
        );
        return { decision: decisions.find((d) => d.publicId === id), statut: rows[0]?.statut, motifs: rows[0]?.motifs ?? [] };
      });

    await dansTransaction(async (client) => {
      const id = await insererBrouillon(client);
      const [decision] = await appliquerPublicationAuto(client);
      const { rows: deal } = await client.query<{ statut: string; protege: boolean }>(
        "select d.statut, p.protege from deals d join deals_protection p using (public_id) where d.public_id = $1",
        [id]
      );
      const { rows: audit } = await client.query<{ admin_id: string; action: string; details: Record<string, unknown> }>(
        "select admin_id, action, details from journal_audit where cible_type = 'deal' and cible_id = $1",
        [id]
      );
      check("deal valide → programmé, jamais publié directement", decision?.programme === true && deal[0]?.statut === "programme" && decision.vague !== null);
      check("programmé → pas encore indexable (deals_protection)", deal[0]?.protege === false);
      check("une seule trace, même action qu'une publication manuelle", audit.length === 1 && audit[0]?.action === "update_deal");
      check("trace : utilisateur système", audit[0]?.admin_id === UTILISATEUR_SYSTEME_ID);
      check(
        "trace : statut, acteur et version des règles",
        JSON.stringify(audit[0]?.details.statut) === JSON.stringify({ apres: "programme", avant: "auto_draft" }) &&
          audit[0]?.details.acteur === "publication-auto" &&
          audit[0]?.details.versionRegles === VERSION_REGLES
      );
    });

    const echecs: [string, CasBrouillon, string][] = [
      ["source hors cron (bestmark)", { enseigne: "bestmark" }, "source_hors_cron"],
      ["Carrefour sur un domaine inconnu", { enseigne: "carrefour" }, "source_hors_cron"],
      ["vu il y a 49 h", { vuIlYaHeures: 49 }, "non_revu_48h"],
      ["prix d'origine absent", { prixNormal: null }, "prix_origine_invalide"],
      ["prix d'origine égal au prix promo", { prixPromo: 100, prixNormal: 100 }, "prix_origine_invalide"],
      // Règle unique (quarante-quatrième amendement, remise.mjs) : 30 %, ou 10 % et 50 DH,
      // ou baisse réelle de 100 DH en High-Tech/Électroménager ; 80 % au plus.
      ["remise de 20 % et 20 DH", { prixPromo: 80 }, "remise_hors_bornes"],
      ["remise de 81 %", { prixPromo: 19 }, "remise_hors_bornes"],
      ["4,8 % et 500 DH en Mode", { prixPromo: 10000, prixNormal: 10500 }, "remise_hors_bornes"],
      ["10 % et 49 DH", { prixPromo: 441, prixNormal: 490 }, "remise_hors_bornes"],
      ["catégorie Autre", { categorie: "Autre" }, "categorie_autre"],
      ["image absente", { image: null }, "image_absente"],
      ["titre de 9 caractères", { titre: "Neuf lett" }, "titre_trop_court"],
      ["date de fin hier", { dateFinDecalage: -1 }, "date_fin_passee"],
    ];
    for (const [label, cas, motif] of echecs) {
      const r = await casSimple(cas);
      check(`${label} → reste brouillon, motif ${motif}`, r.statut === "auto_draft" && r.motifs.includes(motif));
    }
    for (const [label, cas] of [
      ["remise de 30 % pile", { prixPromo: 70 }],
      ["remise de 80 % pile", { prixPromo: 20 }],
      ["10 % et 50 DH pile", { prixPromo: 450, prixNormal: 500 }],
      ["4,8 % et 500 DH en High-Tech", { prixPromo: 10000, prixNormal: 10500, categorie: "High-Tech" }],
      ["3 % et 240 DH en Électroménager", { prixPromo: 8000, prixNormal: 8240, categorie: "Électroménager" }],
      ["titre de 10 caractères", { titre: "Dix lettre" }],
      ["date de fin aujourd'hui", { dateFinDecalage: 0 }],
      ["vu il y a 47 h", { vuIlYaHeures: 47 }],
      ["Bringo (domaine, enseigne Carrefour)", { enseigne: "carrefour", lien: "https://www.bringo.ma/p/1" }],
      ["inwi sans lien", { enseigne: "inwi", lien: null }],
    ] as [string, CasBrouillon][]) {
      check(`${label} → programmé`, (await casSimple(cas)).statut === "programme");
    }

    await dansTransaction(async (client) => {
      const id = await insererBrouillon(client, { lien: "https://exemple.test/deja-rejete" });
      await client.query(
        `insert into memoire_curation (empreinte, decision, deal_origine_public_id, motif, decide_par)
         values (empreinte_curation('https://exemple.test/deja-rejete', '', null), 'rejete', $1, 'test', $2)`,
        [id, userId]
      );
      const [decision] = await appliquerPublicationAuto(client);
      check("empreinte rejetée par l'admin → jamais publié", decision?.programme === false && decision.motifs.includes("deja_rejete"));
    });

    // Rattrapage d'image (lot BIOU-1, quarante-troisième amendement) : un
    // brouillon écarté pour la seule image absente reçoit son image par le
    // même traitement (image_key, image_source), puis la même fonction de
    // publication automatique le programme. Un deal illustré n'est pas touché.
    await dansTransaction(async (client) => {
      const id = await insererBrouillon(client, { image: null });
      const illustre = await insererBrouillon(client, { image: "deals/deja.webp" });
      await client.query("update deals set image_source = 'https://exemple.test/deja.jpg' where public_id = $1", [illustre]);
      await appliquerPublicationAuto(client);
      const avant = await client.query<{ statut: string; motifs: string[] }>(
        "select statut, motifs_publication_auto as motifs from deals where public_id = $1",
        [id]
      );
      check("rattrapage : brouillon écarté pour la seule image absente", avant.rows[0]?.statut === "auto_draft" && JSON.stringify(avant.rows[0]?.motifs) === '["image_absente"]');
      const { rows: lignes } = await client.query(
        `select public_id, statut, image_key, image_source, image_purgee_le, motifs_publication_auto,
                submitter_id is not null as soumis
           from deals where public_id = any($1::text[])`,
        [[id, illustre]]
      );
      const ligne = ligneARattraper(lignes) as { public_id: string } | null;
      check("rattrapage : seul le brouillon sans image est retenu", ligne?.public_id === id);
      if (!ligne) throw new Error("rattrapage : aucune ligne retenue");
      // Même écriture que traiterImage (images.mjs) une fois l'image stockée ;
      // le stockage, hors de ce Postgres, est couvert par tests/biou-1.test.mjs.
      const verdict = await rattraperImage(client, ligne, "https://exemple.test/b.WEBP", {
        traiter: async (deal: { photo_url: string }, publicId: string, c: PoolClient) => {
          await c.query("update deals set image_key = $1, image_source = $2 where public_id = $3", [`deals/${publicId}.webp`, deal.photo_url, publicId]);
          return { statut: "ok" };
        },
      });
      const decisions = await appliquerPublicationAuto(client);
      const { rows } = await client.query<{ public_id: string; statut: string; image_key: string; image_source: string }>(
        "select public_id, statut, image_key, image_source from deals where public_id = any($1::text[]) order by public_id",
        [[id, illustre]]
      );
      const rattrape = rows.find((r) => r.public_id === id);
      const deja = rows.find((r) => r.public_id === illustre);
      check(
        "rattrapage : image posée puis programmé par la publication automatique",
        verdict.statut === "ok" && rattrape?.image_key === `deals/${id}.webp` && rattrape?.statut === "programme" && decisions.some((d) => d.publicId === id && d.programme)
      );
      check("rattrapage : deal déjà illustré non modifié", deja?.image_key === "deals/deja.webp" && deja?.image_source === "https://exemple.test/deja.jpg");
    });


    // --------------------------------------------------------------
    // Vagues (lot SRC-2) : tour de rôle, tailles, publication, fuites.
    // --------------------------------------------------------------
    await dansTransaction(async (client) => {
      const vagues = ["2026-12-02T08:00:00.000Z", "2026-12-02T12:00:00.000Z", "2026-12-02T17:00:00.000Z", "2026-12-02T21:00:00.000Z"];
      const parEnseigne = { kiabi: 9, "ab-maroc": 5, inwi: 2 };
      const enseigneDe = new Map<string, string>();
      const prixDe = new Map<string, number>();
      for (const [enseigne, n] of Object.entries(parEnseigne)) {
        for (let i = 0; i < n; i++) {
          const prixPromo = 30 + i * 5;
          const id = await insererBrouillon(client, { enseigne, prixPromo });
          enseigneDe.set(id, enseigne);
          prixDe.set(id, prixPromo);
        }
      }
      const decisions = (await appliquerPublicationAuto(client, vagues)).filter((d) => d.programme);
      const tailles = vagues.map((v) => decisions.filter((d) => d.vague === v).length);
      check("vagues : tous les éligibles programmés, aucun plafond de publication", decisions.length === 16);
      check("vagues : 4 vagues de taille équivalente", tailles.join() === "4,4,4,4");
      const kiabi = vagues.map((v) => decisions.filter((d) => d.vague === v && enseigneDe.get(d.publicId) === "kiabi"));
      check("vagues : une grosse enseigne répartie sur les 4", kiabi.every((l) => l.length >= 2));
      check(
        "vagues : la meilleure remise de chaque vague vient des meilleures de l'enseigne",
        kiabi.map((l) => Math.min(...l.map((d) => prixDe.get(d.publicId) ?? 999))).sort((a, b) => a - b).join() === "30,35,40,45"
      );

      // Toutes dans une seule vague : l'ordre de publication est le tour de rôle.
      await client.query("update deals set publication_prevue = now() - interval '1 minute' where statut = 'programme'");
      const { rows: res } = await client.query<{ n: number }>("select public.publier_vague() as n");
      check("publier_vague : renvoie le nombre publié", res[0]?.n === 16);
      const { rows: publies } = await client.query<{ public_id: string; retard: string }>(
        `select public_id, extract(epoch from now() - created_at)::text as retard from deals
          where public_id = any($1::text[]) and statut = 'publie' order by created_at desc`,
        [[...enseigneDe.keys()]]
      );
      const ordre = publies.map((p) => enseigneDe.get(p.public_id) ?? "");
      check("tour de rôle : les 3 premières places aux 3 enseignes", new Set(ordre.slice(0, 3)).size === 3);
      check("tour de rôle : les 6 premières, deux par enseigne", ordre.slice(0, 6).filter((e) => e === "inwi").length === 2);
      check("tour de rôle : la plus petite enseigne épuisée, les autres alternent", new Set(ordre.slice(6, 12)).size === 2);
      const prixKiabi = publies.filter((p) => enseigneDe.get(p.public_id) === "kiabi").map((p) => prixDe.get(p.public_id) ?? 0);
      check("remise décroissante dans chaque enseigne", prixKiabi.join() === [...prixKiabi].sort((a, b) => a - b).join());
      check("date de publication = heure de la vague", publies.every((p) => Number(p.retard) < 1));
      const { rows: traces } = await client.query<{ n: number }>(
        `select count(*)::int as n from journal_audit where cible_id = any($1::text[]) and action = 'update_deal'
          and details -> 'statut' ->> 'apres' = 'publie' and details ->> 'acteur' = 'publier-vague' and details ? 'insereLe'`,
        [[...enseigneDe.keys()]]
      );
      check("publier_vague : une trace par deal", traces[0]?.n === 16);
      const { rows: encore } = await client.query<{ n: number }>("select public.publier_vague() as n");
      check("publier_vague : rejouée, ne publie rien", encore[0]?.n === 0);
    });

    await dansTransaction(async (client) => {
      const cas = {
        aVenir: await insererBrouillon(client),
        termine: await insererBrouillon(client),
        supprime: await insererBrouillon(client),
        expire: await insererBrouillon(client),
      };
      await appliquerPublicationAuto(client, ["2026-12-02T08:00:00.000Z"]);
      await client.query("update deals set publication_prevue = now() + interval '1 hour' where public_id = $1", [cas.aVenir]);
      await client.query(
        "update deals set publication_prevue = now() - interval '1 minute' where public_id = any($1::text[])",
        [[cas.termine, cas.supprime, cas.expire]]
      );
      await client.query("update deals set date_fin = public.jour_maroc() - 1 where public_id = $1", [cas.termine]);
      await client.query("update deals set supprime_le = now() where public_id = $1", [cas.supprime]);
      await client.query("update deals set statut = 'expire' where public_id = $1", [cas.expire]);
      const { rows } = await client.query<{ n: number }>("select public.publier_vague() as n");
      check("avant l'heure, date passée, supprimé, expiré avant sa vague → non publiés", rows[0]?.n === 0);
      const expires = await expirerPublies(client, "2026-12-02T06:00:00Z", "2099-01-01");
      check("expirer-publies expire un programmé à date passée", expires.includes(cas.termine));
    });

    {
      const refus = await withTransaction((client) =>
        client.query("update deals set statut = 'programme' where id = (select min(id) from deals)")
      ).then(() => null, (err: Error) => err.message);
      check("programme sans vague → refusé par la base", refus?.includes("deals_programme_vague_check") === true);
      const { rows: droits } = await getPool().query<{ r: string; ok: boolean }>(
        `select r, has_function_privilege(r, 'public.publier_vague()', 'execute') as ok
           from unnest(array['anon', 'authenticated', 'service_role']) r`
      );
      check("publier_vague : aucun droit pour anon, authenticated, service_role", droits.length === 3 && droits.every((d) => !d.ok));
      const { rows: jobs } = await getPool().query<{ jobname: string; schedule: string }>(
        "select jobname, schedule from cron.job where jobname like 'fws-publier-vague-%' order by jobname"
      );
      check("4 jobs pg_cron", jobs.map((j) => j.schedule).join() === "0 8 * * *,0 12 * * *,0 17 * * *,0 21 * * *");
    }

    // Contenu exclu (migration 0040) : la fonction SQL et le module TS décident pareil.
    {
      for (const c of CAS_CONTENU_EXCLU) {
        const { rows } = await getPool().query<{ x: boolean }>("select public.contenu_exclu($1, $2, $3) as x", [c.titre, c.origine ?? null, c.categorie ?? null]);
        check(`SQL ${c.exclu ? "exclu" : "admis"} : ${c.titre}${c.origine ? ` [${c.origine}]` : ""}`, rows[0]?.x === c.exclu && contenuExclu(c.titre, c.origine, c.categorie) === c.exclu);
      }
      const { rows: vide } = await getPool().query<{ x: boolean }>("select public.contenu_exclu(null, null, null) as x");
      check("SQL : tout absent → admis", vide[0]?.x === false);
      const { rows: acces } = await getPool().query<{ ok: boolean }>(
        "select has_function_privilege(r, 'public.contenu_exclu(text,text,text)', 'execute') as ok from unnest(array['anon', 'authenticated', 'service_role']) r"
      );
      check("contenu_exclu : aucun droit pour anon, authenticated, service_role", acces.length === 3 && acces.every((a) => !a.ok));
    }
    await dansTransaction(async (client) => {
      const admis = await insererBrouillon(client, { titre: "Verres à eau, lot de six" });
      const alcool = await insererBrouillon(client, { titre: "Verres à vin, lot de six" });
      const parRayon = await insererBrouillon(client, { titre: "Produit sans mot clé" });
      await appliquerPublicationAuto(client, ["2026-12-02T08:00:00.000Z"]);
      await client.query("update deals set rayon = 'Vins & spiritueux' where public_id = $1", [parRayon]);
      await client.query("update deals set publication_prevue = now() - interval '1 minute' where statut = 'programme'");
      const { rows } = await client.query<{ n: number }>("select public.publier_vague() as n");
      check("publier_vague : seul l'admis est publié", rows[0]?.n === 1);
      const { rows: etats } = await client.query<{ public_id: string; statut: string; motif_rejet: string | null; trace: boolean }>(
        `select d.public_id, d.statut, d.motif_rejet,
                exists (select 1 from journal_audit ja where ja.cible_id = d.public_id and ja.details -> 'statut' ->> 'apres' = d.statut and ja.details ->> 'acteur' = 'publier-vague') as trace
           from deals d where d.public_id = any($1::text[])`,
        [[admis, alcool, parRayon]]
      );
      const de = (id: string) => etats.find((e) => e.public_id === id);
      check("admis → publié", de(admis)?.statut === "publie" && de(admis)?.motif_rejet === null);
      check("titre exclu → rejeté, motif, trace", de(alcool)?.statut === "rejete" && de(alcool)?.motif_rejet === MOTIF_CONTENU_EXCLU && de(alcool)?.trace === true);
      check("rayon exclu → rejeté, motif, trace", de(parRayon)?.statut === "rejete" && de(parRayon)?.motif_rejet === MOTIF_CONTENU_EXCLU && de(parRayon)?.trace === true);
      const { rows: encore } = await client.query<{ n: number }>("select public.publier_vague() as n");
      check("publier_vague rejouée : rien", encore[0]?.n === 0);
    });

    // Script rétroactif, réel : publié et expiré (dont fusionné) → rejetés, 404 partout.
    {
      const SLUG = "test-exclu";
      const ids = { publie: generatePublicId(), expire: generatePublicId(), fusionne: generatePublicId(), sain: generatePublicId() };
      const tousIds = Object.values(ids);
      const lancerRejet = (...args: string[]) =>
        execFileSync(process.execPath, ["--import", "tsx", "src/rejeterContenuExclu.ts", ...args], {
          cwd: nodePath.resolve(process.cwd(), "../../packages/db"),
          env: process.env,
          stdio: "pipe",
        }).toString();
      try {
        await query("insert into enseignes (slug, nom) values ($1, 'Test exclu')", [SLUG]);
        for (const [cle, statut, titre] of [
          ["publie", "publie", "Verres à vin test exclu"],
          ["sain", "publie", "Verres à eau test exclu"],
          ["expire", "expire", "Tire-bouchon test exclu"],
          ["fusionne", "expire", "Décanteur test exclu"],
        ] as const) {
          await query(
            `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, image_key, statut, score)
             values ($1, $2, (select id from enseignes where slug = $3), 'Maison', 'en_ligne', 40, 100, 'https://exemple.test/exclu/' || $1, $4, $5, 0)`,
            [ids[cle], titre, SLUG, `deals/${photoPublicId}.webp`, statut]
          );
          await query(
            `insert into journal_audit (admin_id, action, cible_type, cible_id, details) values ($1, 'update_deal', 'deal', $2, '{"statut":{"avant":"programme","apres":"publie"}}')`,
            [UTILISATEUR_SYSTEME_ID, ids[cle]]
          );
        }
        await query("update deals set fusionne_dans = $1 where public_id = $2", [ids.sain, ids.fusionne]);
        const liste = lancerRejet("publie,expire");
        check("rétroactif : liste avec le terme, sans écrire", liste.includes(`${ids.publie} | Verres à vin test exclu | ${SLUG} | publie | vin`) && !liste.includes(ids.sain));
        const avant = await query<{ n: number }>("select count(*)::int as n from deals where public_id = any($1::text[]) and statut = 'rejete'", [tousIds]);
        check("rétroactif : liste seule → rien d'écrit", avant[0]?.n === 0);
        lancerRejet("publie,expire", "--ecrire");
        const apres = await query<{ public_id: string; statut: string; motif_rejet: string | null }>("select public_id, statut, motif_rejet from deals where public_id = any($1::text[])", [tousIds]);
        const de = (id: string) => apres.find((d) => d.public_id === id);
        for (const cle of ["publie", "expire", "fusionne"] as const) {
          check(`rétroactif : ${cle} → rejeté, motif`, de(ids[cle])?.statut === "rejete" && de(ids[cle])?.motif_rejet === MOTIF_CONTENU_EXCLU);
        }
        check("rétroactif : deal sain inchangé", de(ids.sain)?.statut === "publie");
        const sitemap = await (await getSitemapDeals(new Request("http://localhost/sitemap-deals.xml"))).text();
        const liens = await (await getDealsList(new Request(`http://localhost/api/v1/deals?enseigne=${SLUG}&limit=50`))).text();
        const liensExpires = await (await getDealsList(new Request(`http://localhost/api/v1/deals?enseigne=${SLUG}&statut=expire&limit=50`))).text();
        for (const cle of ["publie", "expire", "fusionne"] as const) {
          const ctx = { params: Promise.resolve({ publicId: ids[cle] }) };
          check(`contenu exclu (${cle}) : fiche 404`, (await getDeal(new Request(`http://localhost/api/v1/deals/${ids[cle]}`), ctx)).status === 404);
          check(`contenu exclu (${cle}) : /img 404`, (await getImgProxy(new Request("http://localhost/x"), ctx)).status === 404);
          check(`contenu exclu (${cle}) : absent du sitemap et des listes`, !sitemap.includes(ids[cle]) && !liens.includes(ids[cle]) && !liensExpires.includes(ids[cle]));
        }
        check("compteur : seul le sain compte", ((await (await getCompte(new Request(`http://localhost/api/v1/deals/compte?enseigne=${SLUG}`))).json()) as { total: number }).total === 1);
      } finally {
        await query("delete from journal_audit where cible_id = any($1::text[])", [tousIds]);
        await query("delete from deals where public_id = any($1::text[])", [tousIds]);
        await query("delete from produits where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
        await query("delete from enseignes where slug = $1", [SLUG]);
      }
    }

    // Fuites : un deal de chaque statut non public, réellement en base (les
    // routes ouvrent leur propre connexion), puis chaque surface publique.
    {
      const SLUG = "test-fuites";
      const statuts = ["auto_draft", "programme", "rejete", "en_attente"];
      const caches = new Map(statuts.map((s) => [s, generatePublicId()]));
      const temoin = generatePublicId();
      const fusionnee = generatePublicId();
      const tous = [...caches.values(), temoin, fusionnee];
      const inserer = (id: string, statut: string) =>
        query(
          `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, image_key, statut, score, publication_prevue)
           values ($1, 'Fuite ' || $1, (select id from enseignes where slug = $2), 'Sport', 'en_ligne', 40, 100,
                   'https://exemple.test/fuite/' || $1, $4, $3, 0, now() + interval '1 day')`,
          [id, SLUG, statut, `deals/${photoPublicId}.webp`]
        );
      const surfaces = async () => {
        const texte = async (r: Response | Promise<Response>) => (await r).text();
        const req = (chemin: string) => new Request(`http://localhost${chemin}`);
        return {
          "liste (accueil, enseigne, catégorie)": await texte(getDealsList(req(`/api/v1/deals?enseigne=${SLUG}&limit=50`))),
          "liste, tri récent": await texte(getDealsList(req(`/api/v1/deals?enseigne=${SLUG}&tri=recent&limit=50`))),
          "recherche": await texte(getDealsList(req(`/api/v1/deals?q=Fuite&limit=50`))),
          "page événement": JSON.stringify(await fetchDealsEvenement(500)),
          "sitemap des fiches": await texte(getSitemapDeals(req("/sitemap-deals.xml"))),
          "sitemap des hubs": await texte(getSitemapHubs(req("/sitemap-hubs.xml"))),
          "index des sitemaps": await texte(getSitemapIndex(req("/sitemap.xml"))),
        };
      };
      const comptes = async () =>
        JSON.stringify([
          await (await getCompte(new Request(`http://localhost/api/v1/deals/compte?enseigne=${SLUG}`))).json(),
          (await compterCategories()).sort((a, b) => a.categorie.localeCompare(b.categorie)),
          (await compterEnseignes()).find((e) => e.slug === SLUG)?.nombre,
          await categoriesFiltre(),
        ]);
      try {
        await query("insert into enseignes (slug, nom) values ($1, 'Test fuites')", [SLUG]);
        const avant = await comptes();
        for (const [statut, id] of caches) await inserer(id, statut);
        check("fuites : compteurs inchangés (liste, catégories, enseignes, filtres)", (await comptes()) === avant);
        await inserer(temoin, "publie");
        await query(
          `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
           values ($1, 'update_deal', 'deal', $2, '{"statut":{"avant":"programme","apres":"publie"}}')`,
          [UTILISATEUR_SYSTEME_ID, temoin]
        );
        for (const [nom, contenu] of Object.entries(await surfaces())) {
          for (const [statut, id] of caches) check(`fuites : ${nom} → pas de ${statut}`, !contenu.includes(id));
          if (!nom.includes("hubs") && !nom.includes("index")) check(`fuites : ${nom} → le publié témoin y est`, contenu.includes(temoin));
        }
        const ctx = (id: string) => ({ params: Promise.resolve({ publicId: id }) });
        const lies = await fetchDealsLies({ publicId: temoin, enseigneSlug: SLUG, categorie: "Sport" } as Deal);
        await inserer(fusionnee, "expire");
        for (const [statut, id] of caches) {
          const url = `http://localhost/api/v1/deals/${id}`;
          check(`fuites : fiche ${statut} → 404`, (await getDeal(new Request(url), ctx(id))).status === 404);
          check(`fuites : commentaires ${statut} → 404`, (await getComments(new Request(`${url}/commentaires`), ctx(id))).status === 404);
          const vote = await postVote(authedRequest(`${url}/votes`, token, { method: "POST", body: JSON.stringify({ sens: "chaud" }) }), ctx(id));
          check(`fuites : vote sur ${statut} → 404, sans contenu`, vote.status === 404 && !(await vote.text()).includes("Fuite"));
          const img = await getImgProxy(new Request(`http://localhost/img/deals/${id}`), ctx(id));
          check(`fuites : /img ${statut} → 404`, img.status === 404);
          const og = await getOgImage(new Request(`http://localhost/img/deals/${id}/1/og.jpg`), {
            params: Promise.resolve({ publicId: id, version: "1" }),
          });
          check(`fuites : og.jpg ${statut} → 404`, og.status === 404);
          check(`fuites : deals liés → pas de ${statut}`, !lies.some((d) => d.publicId === id));
          await query("update deals set fusionne_dans = $1 where public_id = $2", [id, fusionnee]);
          check(`fuites : redirection de fusion vers ${statut} → aucune`, (await fetchCibleFusion(fusionnee)) === null);
        }
        check("témoin : /img d'un publié → 200", (await getImgProxy(new Request("http://localhost/x"), ctx(temoin))).status === 200);
        const imgExpire = async () => (await getImgProxy(new Request("http://localhost/x"), ctx(fusionnee))).status;
        check("fuites : /img d'un expiré jamais publié → 404", (await imgExpire()) === 404);
        const ogExpire = await getOgImage(new Request("http://localhost/x"), {
          params: Promise.resolve({ publicId: fusionnee, version: "1" }),
        });
        check("fuites : og.jpg d'un expiré jamais publié → 404", ogExpire.status === 404);
        await query(
          `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
           values ($1, 'update_deal', 'deal', $2, '{"statut":{"avant":"programme","apres":"publie"}}')`,
          [UTILISATEUR_SYSTEME_ID, fusionnee]
        );
        check("témoin : /img d'un expiré après publication → 200", (await imgExpire()) === 200);

        const { rows: rls } = await getPool().query<{ ok: boolean }>(
          "select relrowsecurity and not exists (select 1 from pg_policies where tablename = 'deals') as ok from pg_class where oid = 'public.deals'::regclass"
        );
        check("fuites : API Supabase fermée (RLS sans règle)", rls[0]?.ok === true);

        // « Autre » : en base, hors de la file de modération et de ses comptes.
        const listeAdmin = async () =>
          (await getAdminDeals(authedRequest(`http://localhost/api/v1/admin/deals?statut=auto_draft&enseigne=${SLUG}&limit=50`, token), noParams)).text();
        const compteAdmin = async () =>
          ((await (await getAdminDealsCompte(authedRequest("http://localhost/api/v1/admin/deals/compte", token), noParams)).json()) as {
            comptes: Record<string, number>;
          }).comptes;
        const brouillon = caches.get("auto_draft") ?? "";
        const compteAvant = (await compteAdmin()).auto_draft ?? -1;
        check("file de modération : le brouillon y est", (await listeAdmin()).includes(brouillon));
        await query("update deals set categorie = 'Autre' where public_id = $1", [brouillon]);
        check("« Autre » : hors file de modération", !(await listeAdmin()).includes(brouillon));
        check("« Autre » : hors compte", (await compteAdmin()).auto_draft === compteAvant - 1);
        check("programmés : comptés à part", ((await compteAdmin()).programme ?? 0) >= 1);
        const pose = await patchAdminDeal(
          authedRequest(`http://localhost/api/v1/admin/deals/${brouillon}`, token, { method: "PATCH", body: JSON.stringify({ statut: "programme" }) }),
          ctx(brouillon)
        );
        check("un admin ne pose pas « programme »", pose.status === 400);
      } finally {
        await query("delete from journal_audit where cible_id = any($1::text[])", [tous]);
        await query("delete from deals where public_id = any($1::text[])", [tous]);
        await query("delete from produits where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
        await query("delete from enseignes where slug = $1", [SLUG]);
      }
    }

    // Liens carrefour.ma : l'ancien et le nouveau lien sont le même produit.
    {
      const { rows: liens } = await getPool().query<{ a: boolean; b: boolean; c: boolean }>(
        `select ${lienCanoniqueSql("'https://carrefour.ma/produits/four-lucky'")} = 'https://carrefour.ma/produit/?produit=four-lucky' as a,
                ${lienCanoniqueSql("'https://carrefour.ma/produit/?produit=four-lucky'")} = 'https://carrefour.ma/produit/?produit=four-lucky' as b,
                ${lienCanoniqueSql("'https://www.bringo.ma/produits/x'")} = 'https://www.bringo.ma/produits/x' as c`
      );
      check("lien canonique carrefour.ma : ancien ramené au nouveau", liens[0]?.a === true);
      check("lien canonique : nouveau et autres domaines inchangés", liens[0]?.b === true && liens[0]?.c === true);
      const SLUG = "test-lien-carrefour";
      const expiree = generatePublicId();
      const dossier = mkdtempSync(nodePath.join(tmpdir(), "lien-carrefour-"));
      try {
        await query("insert into enseignes (slug, nom) values ($1, 'Test lien carrefour')", [SLUG]);
        await query(
          `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score)
           values ($1, 'Four test lien', (select id from enseignes where slug = $2), 'Maison', 'en_ligne', 50, 100, 'https://carrefour.ma/produits/four-test-lien', 'expire', 0)`,
          [expiree, SLUG]
        );
        const e = { titre: "Four test lien", prix_promo: 40, prix_normal: 100, categorie: "Maison", description: null, photo_url: null, lien: "https://carrefour.ma/produit/?produit=four-test-lien", date_fin: null, enseigne: SLUG, ville: "National", statut: "auto_draft" };
        const archive = nodePath.join(dossier, "2026-12-01_05-00_test-lien.json");
        ecrireArchiveEtTrace(archive, [e], { lus: 1, plafondAtteint: false, interrompu: false, enseigne: SLUG, releves: [{ titre: e.titre, prix: 40, prixNormal: 100, lien: e.lien, dateFin: null, photoUrl: null }] });
        execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", archive], { cwd: nodePath.resolve(process.cwd(), "../pipeline"), env: process.env, stdio: "pipe" });
        const lignes = await query<{ public_id: string; lien: string; statut: string }>(
          "select public_id, lien, statut from deals where enseigne_id = (select id from enseignes where slug = $1)",
          [SLUG]
        );
        check("produit revenu au nouveau lien → fiche expirée réactivée, même public_id", lignes.length === 1 && lignes[0]?.public_id === expiree && lignes[0].statut === "auto_draft");
        check("fiche réactivée → lien corrigé", lignes[0]?.lien === e.lien);
      } finally {
        rmSync(dossier, { recursive: true, force: true });
        await query("delete from journal_audit where cible_id = $1", [expiree]);
        await query("delete from pipeline_runs where source = 'test-lien'");
        await query("delete from deals where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
        await query("delete from produits where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
        await query("delete from enseignes where slug = $1", [SLUG]);
      }
    }

    // Plafond de 100, de bout en bout avec le VRAI insert-deals.mjs.
    {
      const SLUG = "test-plafond";
      const dossier = mkdtempSync(nodePath.join(tmpdir(), "plafond-"));
      try {
        await query("insert into enseignes (slug, nom) values ($1, 'Test plafond')", [SLUG]);
        const element = (i: number) => ({
          titre: `Plafond produit numéro ${i}`,
          prix_promo: 20 + (i % 110) / 10 + i / 1000,
          prix_normal: 100,
          categorie: i % 10 === 0 ? "Autre" : "Maison",
          description: null,
          photo_url: null,
          lien: `https://exemple.test/plafond/${i}`,
          date_fin: null,
          enseigne: SLUG,
          ville: "National",
          statut: "auto_draft",
        });
        const elements = Array.from({ length: 130 }, (_, i) => element(i));
        const lancer = (run: string) => {
          const temp = nodePath.join(dossier, run);
          mkdirSync(temp);
          const archive = nodePath.join(dossier, `2026-12-01_05-00_test-plafond.json`);
          ecrireArchiveEtTrace(archive, elements, {
            lus: elements.length,
            plafondAtteint: false,
            interrompu: false,
            enseigne: SLUG,
            releves: elements.map((e) => ({ titre: e.titre, prix: e.prix_promo, prixNormal: 100, lien: e.lien, dateFin: null, photoUrl: null })),
          });
          const sortie = execFileSync(process.execPath, ["--import", "tsx", "insert-deals.mjs", archive], {
            cwd: nodePath.resolve(process.cwd(), "../pipeline"),
            env: { ...process.env, RUNNER_TEMP: temp },
            stdio: "pipe",
          }).toString();
          const resume = JSON.parse(sortie.match(/^RESUME_JSON=(.*)$/m)?.[1] ?? "{}") as Record<string, number>;
          return { sortie, resume, discord: Object.values(lireResume(temp)).join("\n") };
        };
        const un = lancer("un");
        check("plafond : 100 insérés, 30 reportés", un.resume.inseres === 100 && un.resume.reportesPlafond === 30);
        check("plafond : signalé dans le résumé Discord", un.discord.includes("30 reporté"));
        // Journal des écartés (quarante-quatrième amendement) : les 30 reportés, motif report_plafond.
        const journal = await query<{ motif: string; n: number }>(
          "select motif, count(*)::int as n from pipeline_ecartes where source = 'test-plafond' group by motif"
        );
        check("journal des écartés : 30 report_plafond", journal.length === 1 && journal[0]?.motif === "report_plafond" && journal[0].n === 30);
        check("journal des écartés : ligne du rapport quotidien", un.discord.includes("test-plafond : écartés : 30 (report_plafond 30)"));
        const enBase = await query<{ titre: string }>(
          "select titre from deals where enseigne_id = (select id from enseignes where slug = $1)",
          [SLUG]
        );
        const meilleurs = [...elements].sort((a, b) => a.prix_promo - b.prix_promo).slice(0, 100).map((e) => e.titre);
        check("plafond : les 100 plus fortes remises", meilleurs.every((t) => enBase.some((d) => d.titre === t)));
        check("« Autre » : comptés dans le log, 5 exemples", (un.resume.autre ?? 0) > 5 && (un.sortie.match(/^ {3}- Plafond/gm) ?? []).length === 5);
        const deux = lancer("deux");
        check(
          "run suivant : les 100 déjà en base hors plafond, les 30 reportés insérés",
          deux.resume.doublons === 100 && deux.resume.inseres === 30 && deux.resume.reportesPlafond === 0 &&
            !deux.discord.includes("reporté") && deux.discord.includes("test-plafond : écartés : 0")
        );

        // Information à 15 000 puis disjoncteur à 20 000 publiés actifs (cinquante-sixième
        // amendement), supprimés à la fin.
        await query("delete from deals where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
        const actifsAvant = (await query<{ n: number }>(
          "select count(*)::int as n from deals where statut in ('publie', 'programme') and supprime_le is null and (date_fin is null or date_fin >= public.jour_maroc())"
        ))[0]!.n;
        const publier = (de: number, a: number) =>
          query(
            `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut, score)
             select translate(lpad(i::text, 10, '0'), '01', 'xy'), 'Disjoncteur ' || i, (select id from enseignes where slug = $1), 'Maison', 'en_ligne', 10, 'publie', 0
               from generate_series($2::int, $3::int) i`,
            [SLUG, de, a]
          );
        await publier(1, 15000 - actifsAvant);
        const info = lancer("information");
        check("15 000 actifs : information Discord, insertion permise", info.discord.includes("Information : 15") && !info.discord.includes("Disjoncteur") && (info.resume.inseres ?? 0) > 0);
        await query("delete from deals where enseigne_id = (select id from enseignes where slug = $1) and statut <> 'publie'", [SLUG]);
        await publier(15001 - actifsAvant, 20000 - actifsAvant);
        const coupe = lancer("coupe");
        check("disjoncteur : aucune insertion", coupe.resume.inseres === 0 && coupe.resume.reportesDisjoncteur === 130);
        check("disjoncteur : alerte Discord", coupe.discord.includes("Disjoncteur"));
      } finally {
        rmSync(dossier, { recursive: true, force: true });
        await query("delete from pipeline_runs where source = 'test-plafond'");
        await query("delete from pipeline_ecartes where source = 'test-plafond'");
        await query("delete from deals where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
        await query("delete from produits where enseigne_id = (select id from enseignes where slug = $1)", [SLUG]);
        await query("delete from enseignes where slug = $1", [SLUG]);
      }
    }

    // Plans d'exécution, au volume de la production (4 000 deals, 4 000 lignes
    // d'audit dont 759 publications, 326 diffusions, 7 cas de doute).
    await dansTransaction(async (client) => {
      await client.query(
        `insert into deals (public_id, titre, categorie, type, prix_promo, prix_normal, statut, score, enseigne_id)
         select translate(lpad(i::text, 10, '0'), '01', 'xy'), 'Plan ' || i, case when i % 3 = 0 then 'Maison' else 'Mode' end, 'en_ligne', 50, 100,
                case when i <= 650 then 'publie' when i <= 1800 then 'expire' else 'rejete' end, 0, (select min(id) from enseignes)
           from generate_series(1, 4000) i`
      );
      await client.query(
        `insert into journal_audit (admin_id, action, cible_type, cible_id, details)
         select $1, case when i <= 326 then 'diffuser_telegram' when i <= 333 then 'action_inconnue' else 'update_deal' end, 'deal',
                translate(lpad(i::text, 10, '0'), '01', 'xy'),
                case when i between 334 and 1092 then '{"statut":{"avant":"auto_draft","apres":"publie"}}'::jsonb
                     else '{"statut":{"avant":"auto_draft","apres":"rejete"}}'::jsonb end
           from generate_series(1, 4000) i`,
        [UTILISATEUR_SYSTEME_ID]
      );
      await client.query("analyze deals");
      await client.query("analyze journal_audit");
      const plans: Record<string, string> = {
        sitemap: `select d.public_id, d.titre, d.updated_at, d.statut, dp.protege from deals d
                    join deals_protection dp on dp.public_id = d.public_id
                   where d.supprime_le is null and d.fusionne_dans is null and d.statut = 'publie'
                   order by d.updated_at desc`,
        fiche: `select protege from deals_protection where public_id = translate(lpad('700', 10, '0'), '01', 'xy')`,
        accueil: `select ${DEAL_SELECT} ${DEAL_FROM} where d.statut = 'publie' and d.supprime_le is null
                   order by ((d.score + 1) / power((extract(epoch from (now() - d.created_at)) / 3600.0) + 2, 1.3)) desc, d.public_id desc limit 25`,
        categorie: `select ${DEAL_SELECT} ${DEAL_FROM} where d.statut = 'publie' and d.supprime_le is null and d.categorie = 'Maison'
                   order by ((d.score + 1) / power((extract(epoch from (now() - d.created_at)) / 3600.0) + 2, 1.3)) desc, d.public_id desc limit 25`,
      };
      for (const [nom, sql] of Object.entries(plans)) {
        const { rows } = await client.query<{ "QUERY PLAN": string }>(`explain (analyze, costs off, timing off) ${sql}`);
        const plan = rows.map((l) => l["QUERY PLAN"]).join("\n");
        console.log(`\nPLAN ${nom}\n${plan}`);
        check(`plan ${nom} : aucun parcours complet de journal_audit`, !plan.includes("Seq Scan on journal_audit"));
      }
    });


    await dansTransaction(async (client) => {
      const id = await insererBrouillon(client, { submitter: userId });
      const decisions = await appliquerPublicationAuto(client);
      const { rows } = await client.query<{ statut: string }>("select statut from deals where public_id = $1", [id]);
      check("soumission communautaire → jamais publiée ni évaluée", rows[0]?.statut === "auto_draft" && decisions.length === 0);
    });

    const ID_INTERRUPTEUR = generatePublicId();
    try {
      await query(
        `insert into deals (public_id, titre, categorie, type, prix_promo, prix_normal, image_key, statut, score, enseigne_id)
         values ($1, 'Publication auto — interrupteur', 'Mode', 'en_ligne', 60, 100, 'deals/test.webp', 'auto_draft', 0,
                 (select id from enseignes order by id limit 1))`,
        [ID_INTERRUPTEUR]
      );
      for (const valeur of ["off", undefined]) {
        const env = { ...process.env };
        if (valeur === undefined) delete env.AUTO_PUBLICATION;
        else env.AUTO_PUBLICATION = valeur;
        const sortie = execFileSync(process.execPath, ["--import", "tsx", "publier-auto.mjs"], {
          cwd: nodePath.resolve(process.cwd(), "../pipeline"),
          env,
          stdio: "pipe",
        }).toString();
        const { 0: ligne } = await query<{ statut: string; motifs: string[] | null }>(
          "select statut, motifs_publication_auto as motifs from deals where public_id = $1",
          [ID_INTERRUPTEUR]
        );
        check(
          `interrupteur ${valeur ?? "absent"} → aucune écriture, et journalisé`,
          ligne?.statut === "auto_draft" && ligne.motifs === null && sortie.includes("désactivée")
        );
      }
    } finally {
      await query("delete from deals where public_id = $1", [ID_INTERRUPTEUR]);
    }
  }

  // ----------------------------------------------------------------
  // Déclenchement par pg_cron (lot CRON-1, migrations 0036 et 0037), dans une
  // transaction annulée. Secrets, URL et rôle FACTICES, propres à ce test : le
  // domaine .invalid ne se résout jamais, aucun appel réel ne part.
  // ----------------------------------------------------------------
  console.log("\ndéclenchement des workflows — pg_cron, http, Vault");
  {
    const WEBHOOK_FACTICE = "https://webhook-factice-ci.invalid/alerte";
    const JETON_FACTICE = "jeton-factice-ci";
    const ROLE_TEST = "role_test_ci_sans_droit";
    const client = await getPool().connect();
    const leve = async (sql: string): Promise<string | null> => {
      await client.query("savepoint essai");
      try {
        await client.query(sql);
        await client.query("release savepoint essai");
        return null;
      } catch (err) {
        await client.query("rollback to savepoint essai");
        return err instanceof Error ? err.message : String(err);
      }
    };
    const baseGithub = (url: string) =>
      client.query(`create or replace function http_prive.base_github() returns text language sql immutable set search_path = '' as $f$ select '${url}'::text $f$`);
    const ecarts = async () =>
      (await client.query<{ m: string[] }>("select http_prive.ecarts_du_jour() as m")).rows[0]!.m;
    try {
      await client.query("begin");
      await client.query("delete from public.declenchements");
      await client.query("delete from public.pipeline_runs");
      const jour = (await client.query<{ jour: string }>("select public.jour_maroc()::text as jour")).rows[0]!.jour;

      const { rows: exts } = await client.query<{ e: string }>(
        "select extname || ' ' || extnamespace::regnamespace as e from pg_extension where extname in ('http', 'pg_net')"
      );
      check("http dans http_prive, pg_net absente", exts.map((x) => x.e).join() === "http http_prive");
      const { rows: net } = await client.query("select 1 from pg_namespace where nspname = 'net'");
      check("schéma net absent", net.length === 0);

      check("webhook absent de Vault → exception", (await leve("select public.verifier_declenchements()"))?.includes("discord_alerte_webhook absent") === true);
      check("jeton absent de Vault → exception", (await leve("select public.declencher_workflow('db-backup.yml')"))?.includes("github_dispatch_token absent") === true);
      check("workflow hors liste blanche → exception", (await leve("select public.declencher_workflow('autre.yml')"))?.includes("non autorisé") === true);
      check("workflow null → exception", (await leve("select public.declencher_workflow(null)"))?.includes("non autorisé") === true);

      const { rows: base } = await client.query<{ u: string }>("select http_prive.base_github() as u");
      check("base GitHub en https", base[0]!.u === "https://api.github.com");

      await client.query("select vault.create_secret($1, 'discord_alerte_webhook', 'FACTICE — test CI')", [WEBHOOK_FACTICE]);
      await client.query("select vault.create_secret($1, 'github_dispatch_token', 'FACTICE — test CI')", [JETON_FACTICE]);

      const sans = await ecarts();
      check("aucun déclenchement du jour → 3 écarts", sans.length === 3);
      check(
        "message exact : déclenchement absent",
        sans[0] === `⚠️ fidwastafid — db-backup.yml : aucun déclenchement pg_cron aujourd'hui (${jour})`
      );
      check("pipeline absent de pipeline_runs signalé", sans[2]?.includes("pipeline_runs depuis 05:07 UTC") === true);
      // Migration 0049 : un seul message groupé par contrôle ; les écarts comptent aussi les
      // tâches fws-* de la base de test (jamais exécutées, donc absentes).
      const { rows: attendu } = await client.query<{ ecarts: number; envois: number }>(
        `select cardinality(e) as ecarts, cardinality(http_prive.message_controle(e, public.jour_maroc())) as envois
           from (select http_prive.ecarts_du_jour() || http_prive.ecarts_sources() || http_prive.ecarts_taches(now(), 'fws-%') as e) x`
      );
      const envoi = await leve("select public.verifier_declenchements()");
      check("message groupé : moins d'envois que d'écarts", attendu[0]!.ecarts >= 3 && attendu[0]!.envois < attendu[0]!.ecarts);
      check(
        "envoi vers l'URL factice → exception, écarts et échecs comptés",
        envoi?.includes(`${attendu[0]!.ecarts} écart(s), ${attendu[0]!.envois} envoi(s) Discord en échec`) === true
      );
      check("l'exception ne contient pas l'URL du webhook", envoi?.includes(WEBHOOK_FACTICE) === false);

      await baseGithub("http://api-factice-ci.invalid");
      check("declencher_workflow : URL http:// → exception", (await leve("select public.declencher_workflow('db-backup.yml')"))?.includes("https:// obligatoire") === true);
      check("poster : URL http:// → exception", (await leve("select http_prive.poster('http://factice-ci.invalid', null, '{}')"))?.includes("https:// obligatoire") === true);
      check("poster : URL null → exception", (await leve("select http_prive.poster(null, null, '{}')"))?.includes("https:// obligatoire") === true);
      await client.query("savepoint webhook_http");
      await client.query("select vault.update_secret((select id from vault.secrets where name = 'discord_alerte_webhook'), 'http://webhook-factice-ci.invalid')");
      check("verifier_declenchements : webhook http:// → exception", (await leve("select public.verifier_declenchements()"))?.includes("https:// obligatoire") === true);
      await client.query("rollback to savepoint webhook_http");

      await baseGithub("https://api-factice-ci.invalid");
      const injoignable = await leve("select public.declencher_workflow('db-backup.yml')");
      check("URL injoignable → pas d'exception", injoignable === null);
      const { rows: traces } = await client.query<{ id: string; workflow: string; status_code: number | null; erreur: string | null; request_id: string | null }>(
        "select id, workflow, status_code, erreur, request_id from public.declenchements"
      );
      check(
        "URL injoignable → ligne avec erreur, sans code ni jeton",
        traces.length === 1 &&
          traces[0]!.workflow === "db-backup.yml" &&
          traces[0]!.status_code === null &&
          Boolean(traces[0]!.erreur) &&
          !traces[0]!.erreur!.includes(JETON_FACTICE) &&
          traces[0]!.request_id === null
      );
      check("erreur réseau reprise dans l'écart", (await ecarts())[0]?.includes("db-backup.yml : erreur : ") === true);
      const { rows: opts } = await client.query<{ o: string }>("select curlopt || '=' || value as o from http_prive.http_list_curlopt()");
      check("aucune option SSL posée", !opts.some((x) => x.o.includes("SSL")));
      check("délai de 10 s posé", opts.some((x) => x.o === "CURLOPT_TIMEOUT_MS=10000"));
      await client.query("select http_prive.http_set_curlopt('CURLOPT_SSL_VERIFYPEER', '0')");
      await client.query("select public.declencher_workflow('ci.yml')");
      const { rows: apres } = await client.query<{ o: string }>("select curlopt as o from http_prive.http_list_curlopt()");
      check("vérification SSL désactivée par la session → rétablie avant l'appel", !apres.some((x) => x.o.includes("SSL")));

      await client.query("update public.declenchements set status_code = 401, erreur = null where workflow = 'db-backup.yml'");
      await client.query("insert into public.declenchements (workflow, status_code) values ('pipeline-quotidien.yml', 204)");
      await client.query(
        "insert into public.pipeline_runs (source, run_id, cause, extraits, retenus, inseres, doublons, cree_le) values ('kiabi', 1, 'ok', 1, 1, 1, 0, (public.jour_maroc() + time '05:10') at time zone 'UTC')"
      );
      const avec401 = await ecarts();
      check("code 401 → un seul écart, code cité", avec401.length === 1 && avec401[0]!.includes("code HTTP 401 au lieu de 204"));

      await client.query("insert into public.declenchements (workflow, status_code) values ('db-backup.yml', 204)");
      // Écarts de déclenchement seuls : depuis la migration 0049, verifier_declenchements compte
      // aussi les tâches fws-* de la base de test, jamais exécutées (surveillance-db.test.mjs).
      check("un 204 dans la journée suffit → 0 écart de déclenchement", (await ecarts()).length === 0);

      // Migration 0050 (CONF-1, 50ᵉ amendement) : contrôle par source. Seule « kiabi » a une ligne du jour.
      const ecartsSources = async () =>
        (await client.query<{ m: string[] }>("select http_prive.ecarts_sources() as m")).rows[0]!.m;
      const attendues = (await client.query<{ s: string[] }>("select http_prive.sources_attendues() as s")).rows[0]!.s;
      check("29 sources attendues (8 + 10 du lot SRC-5 + 5 du lot SRC-6 + 6 du lot SRC-8, migration 0056), bringo-casablanca en tête", attendues.length === 29 && attendues[0] === "bringo-casablanca" && attendues.includes("kiabi"));
      const manquantes = await ecartsSources();
      check("une seule source avec ligne du jour → 28 écarts", manquantes.length === 28 && !manquantes.some((m) => m.includes("source kiabi ")));
      check(
        "écart par source : message exact sans run connu",
        manquantes[0] === `⚠️ fidwastafid — source bringo-casablanca : aucune ligne pipeline_runs depuis 05:07 UTC (${jour}) ; aucun run connu`
      );
      await client.query(
        "insert into public.pipeline_runs (source, run_id, cause, extraits, retenus, inseres, doublons, cree_le) values ('inwi', 2, 'injoignable', 0, 0, 0, 0, (public.jour_maroc() + time '05:10') at time zone 'UTC' - interval '1 day')"
      );
      const avecCause = (await ecartsSources()).find((m) => m.includes("source inwi "));
      check(
        "écart par source : dernier run connu (date et cause) cité",
        avecCause?.includes("dernier run connu le ") === true && avecCause.includes("cause « injoignable »")
      );
      await client.query(
        `insert into public.pipeline_runs (source, run_id, cause, extraits, retenus, inseres, doublons, cree_le)
         select s, 3, 'ok', 1, 1, 1, 0, (public.jour_maroc() + time '05:10') at time zone 'UTC'
           from unnest(http_prive.sources_attendues()) s where s <> 'kiabi'`
      );
      check("toutes les sources attendues ont une ligne du jour → 0 écart", (await ecartsSources()).length === 0);
      await client.query("delete from public.pipeline_runs where run_id in (2, 3)");
      check(
        "verifier_declenchements compte les écarts de sources (28 de plus que sans contrôle par source)",
        (await client.query<{ n: number }>("select cardinality(http_prive.ecarts_du_jour() || http_prive.ecarts_sources()) - cardinality(http_prive.ecarts_du_jour()) as n")).rows[0]!.n === 28
      );
      await client.query("update public.declenchements set demande_le = demande_le - interval '1 day'");
      check("204 de la veille → écart", (await ecarts()).length === 2);

      await client.query(`create role ${ROLE_TEST} login`);
      const { rows: usage } = await client.query<{ ok: boolean }>(
        "select not bool_or(has_schema_privilege(r, 'http_prive', 'usage')) as ok from unnest(array['anon', 'authenticated', 'service_role', $1]) r",
        [ROLE_TEST]
      );
      check("USAGE sur http_prive refusé : anon, authenticated, service_role, rôle LOGIN de test", usage[0]!.ok);
      const { rows: droits } = await client.query<{ ok: boolean }>(
        `select not bool_or(has_function_privilege(r, f, 'execute')) as ok
           from unnest(array['anon', 'authenticated', 'service_role', $1]) r,
                unnest(array['public.declencher_workflow(text)', 'public.verifier_declenchements()']) f`,
        [ROLE_TEST]
      );
      check("EXECUTE refusé sur les deux fonctions publiques", droits[0]!.ok);
      const { rows: rls } = await client.query<{ rls: boolean; n: number }>(
        "select relrowsecurity as rls, (select count(*)::int from pg_policies where tablename = 'declenchements') as n from pg_class where oid = 'public.declenchements'::regclass"
      );
      check("declenchements : RLS active, aucune policy", rls[0]!.rls && rls[0]!.n === 0);
      const { rows: jobs } = await client.query<{ j: string }>(
        "select jobname || ' ' || schedule || ' ' || command as j from cron.job where jobname like 'fws-%' and jobname not like 'fws-publier-vague-%' and jobname not in ('fws-retention-releves', 'fws-indicateurs', 'fws-resume-hebdo') order by jobname"
      );
      // fws-retention-releves (SEO-5a), fws-indicateurs et fws-resume-hebdo (DATA-1) sont
      // vérifiés par apps/pipeline/tests/produits-db.test.mjs et analytique-db.test.mjs.
      check(
        "trois jobs pg_cron de déclenchement inchangés",
        jobs.map((x) => x.j).join(" | ") ===
          "fws-declencher-db-backup 7 3 * * * select public.declencher_workflow('db-backup.yml') | " +
            "fws-declencher-pipeline 7 5 * * * select public.declencher_workflow('pipeline-quotidien.yml') | " +
            "fws-verifier-declenchements 0 6 * * * select public.verifier_declenchements()"
      );
    } finally {
      await client.query("rollback");
      await client.query("select http_prive.http_reset_curlopt()");
      client.release();
    }
  }

  // ----------------------------------------------------------------
  // Deals disparus (lot SEO-2f, migration 0038) : sélection et écriture
  // réelles, sans requête HTTP, dans une transaction annulée.
  // ----------------------------------------------------------------
  console.log("\ndeals disparus — sélection, expiration et trace");
  {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      await client.query("insert into enseignes (slug, nom) values ('kiabi', 'kiabi') on conflict (slug) do nothing");
      const creer = async (jours: number, o: { statut?: string; soumis?: boolean; lien?: string | null } = {}) => {
        const id = generatePublicId();
        const { rows } = await client.query<{ id: string }>(
          `insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, lien, statut, score, vu_le, submitter_id)
           values ($1, 'Disparu — test', (select id from enseignes where slug = 'kiabi'), 'Mode', 'en_ligne', 50, 100, $2, $3, 0,
                   now() - make_interval(days => $4), $5) returning id`,
          [id, o.lien === undefined ? `https://kiabi.ma/products/${id}` : o.lien, o.statut ?? "publie", jours, o.soumis ? userId : null]
        );
        return { id: String(rows[0]!.id), publicId: id };
      };
      const ancien = await creer(5);
      const frais = await creer(2);
      const communaute = await creer(30, { soumis: true });
      const sansLien = await creer(30, { lien: null });
      const brouillon = await creer(30, { statut: "auto_draft" });
      const { candidats } = await chargerCandidats(client);
      const ids = candidats.map((c: { public_id: string }) => c.public_id);
      check("publié non revu depuis 5 jours → candidat", ids.includes(ancien.publicId));
      check(
        "récent, communauté, sans lien, brouillon → jamais candidats",
        [frais, communaute, sansLien, brouillon].every((x) => !ids.includes(x.publicId))
      );
      const enLigne = new Map(await chargerEnLigne(client, "kiabi"));
      const lienDe = (x: { publicId: string }) => `https://kiabi.ma/products/${x.publicId}`;
      check("SRC-6 : offres en ligne = publiées et brouillons automatiques, avec leur prix", [ancien, frais, brouillon].every((x) => enLigne.get(lienDe(x)) === 50));
      check("SRC-6 : jamais une offre de la communauté", !enLigne.has(lienDe(communaute)));
      const v = (x: { id: string; publicId?: string }, decision: string) => ({
        deal: { id: x.id, public_id: x.publicId, lien: "https://kiabi.ma/products/x", statut: "publie", prix: 50, prix_promo: "50", prix_normal: "100", date_fin: null },
        reponse: { code: 404, urlFinale: "https://kiabi.ma/products/x" },
        offre: { disponible: true, prix: 40, barre: 90 },
        decision,
      });
      const { expirations: n } = await appliquerDisparus(client, [v(ancien, "disparu_enseigne"), v(frais, "disparu_enseigne"), v(communaute, "non_revu_21j")]);
      const lire = async (id: string) =>
        (await client.query<{ statut: string; motif: string | null }>("select statut, motif_expiration as motif from deals where id = $1", [id])).rows[0]!;
      check("expiré avec son motif", n === 1 && (await lire(ancien.id)).statut === "expire" && (await lire(ancien.id)).motif === "disparu_enseigne");
      check("revu entre-temps ou communautaire → jamais expiré, même décidé", (await lire(frais.id)).statut === "publie" && (await lire(communaute.id)).statut === "publie");
      const { rows: traces } = await client.query("select 1 from verifications_liens where deal_id = any($1::bigint[])", [[ancien.id, frais.id, communaute.id]]);
      check("chaque vérification est tracée", traces.length === 3);
      const conserve = await creer(6);
      const inconclusif = await creer(6);
      const sansPreuve = await creer(6);
      const verifieLe = new Date(Date.now() - 60_000).toISOString();
      const ancienVuLe = new Date(Date.now() - 6 * 86_400_000).toISOString();
      const avecVuLe = (x: { id: string; publicId: string }, decision: string) => {
        const w = v(x, decision);
        return { ...w, verifieLe, deal: { ...w.deal, vu_le: ancienVuLe } };
      };
      const revus = await appliquerDisparus(client, [
        avecVuLe(conserve, "conserve"),
        { ...avecVuLe(inconclusif, "inconclusif"), offre: null },
        { ...avecVuLe(sansPreuve, "conserve"), offre: null },
      ]);
      const vuLe = async (id: string) =>
        (await client.query<{ egal: boolean; vieux: boolean }>("select vu_le = $2::timestamptz as egal, vu_le < now() - interval '5 days' as vieux from deals where id = $1", [id, verifieLe])).rows[0]!;
      check("conservé → vu_le = heure de la vérification", revus.revus === 1 && (await vuLe(conserve.id)).egal);
      check("inconclusif → vu_le inchangé", (await vuLe(inconclusif.id)).vieux);
      check("conservé sans offre lue → vu_le inchangé", (await vuLe(sansPreuve.id)).vieux);
      const { rows: traceVuLe } = await client.query<{ decision: string; ok: boolean }>(
        "select decision, ancien_vu_le = $2::timestamptz as ok from verifications_liens where deal_id = $1",
        [conserve.id, ancienVuLe]
      );
      check("décision et ancien vu_le tracés", traceVuLe.length === 1 && traceVuLe[0]!.decision === "conserve" && traceVuLe[0]!.ok);
      const aMettreAJour = await creer(5);
      const maj = await appliquerDisparus(client, [v(aMettreAJour, "prix_mis_a_jour")]);
      const { rows: apres } = await client.query<{ p: string; n: string; frais: boolean; statut: string }>(
        "select prix_promo as p, prix_normal as n, vu_le > now() - interval '1 minute' as frais, statut from deals where id = $1",
        [aMettreAJour.id]
      );
      check("prix mis à jour : prix, prix d'origine et vu_le, toujours publié", maj.misesAJour === 1 && Number(apres[0]!.p) === 40 && Number(apres[0]!.n) === 90 && apres[0]!.frais && apres[0]!.statut === "publie");
      const { rows: audit } = await client.query<{ op: string }>("select details ->> 'operation' as op from journal_audit where cible_id = $1", [aMettreAJour.publicId]);
      check("prix mis à jour : même trace que le scraper", audit.length === 1 && audit[0]!.op === "maj_prix");
      const { rows: tracePrix } = await client.query<{ a: string; n: string }>("select ancien_prix as a, nouveau_prix as n from verifications_liens where deal_id = $1", [aMettreAJour.id]);
      check("ancien et nouveau prix tracés", Number(tracePrix[0]!.a) === 50 && Number(tracePrix[0]!.n) === 40);
      const { rows: droits } = await client.query<{ rls: boolean; ok: boolean }>(
        `select (select relrowsecurity from pg_class where oid = 'public.verifications_liens'::regclass) as rls,
                not bool_or(has_table_privilege(r, 'public.verifications_liens', p)) as ok
           from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) p`
      );
      check("verifications_liens : RLS active, aucun droit anon ni authenticated", droits[0]!.rls && droits[0]!.ok);
      await client.query("savepoint motif");
      let refuse = false;
      try {
        await client.query("update deals set motif_expiration = 'inconnu' where id = $1", [ancien.id]);
      } catch {
        refuse = true;
      }
      await client.query("rollback to savepoint motif");
      check("motif hors liste refusé", refuse);
    } finally {
      await client.query("rollback");
      client.release();
    }
  }

  console.log("\nexpiration des deals publiés — jour marocain");
  {
    async function casExpiration(
      instant: string,
      deals: { statut: string; dateFin: string }[]
    ): Promise<{ expires: string[]; statuts: string[] }> {
      const ids = deals.map(() => generatePublicId());
      const client = await getPool().connect();
      try {
        await client.query("begin");
        for (const [i, d] of deals.entries()) {
          await client.query(
            `insert into deals (public_id, titre, categorie, type, prix_promo, statut, score, date_fin)
             values ($1, 'Expiration publiés — test', 'Autre', 'physique', 10, $2, 0, $3)`,
            [ids[i], d.statut, d.dateFin]
          );
        }
        const expires = await expirerPublies(client, instant, jourMaroc(new Date(instant)));
        const { rows } = await client.query<{ public_id: string; statut: string }>(
          "select public_id, statut from deals where public_id = any($1::text[])",
          [ids]
        );
        const parId = new Map(rows.map((r) => [r.public_id, r.statut]));
        return { expires: expires.filter((id) => ids.includes(id)), statuts: ids.map((id) => parId.get(id) ?? "?") };
      } finally {
        await client.query("rollback");
        client.release();
      }
    }

    const { 0: sql } = await query<{ jour: string; jour_utc: string }>(
      "select public.jour_maroc()::text as jour, (now() at time zone 'UTC')::date::text as jour_utc"
    );
    check("public.jour_maroc() = jour UTC = jourMaroc()", sql?.jour === sql?.jour_utc && sql?.jour === jourMaroc());

    // Bascule de jour elle-même (lot TZ-1) : minuit marocain = minuit UTC.
    const finDeJour = await casExpiration("2026-11-22T23:59:59Z", [{ statut: "publie", dateFin: "2026-11-22" }]);
    check("23:59:59 UTC le 22, date_fin 22 → reste publie", finDeJour.statuts[0] === "publie");
    const minuit = await casExpiration("2026-11-23T00:00:00Z", [{ statut: "publie", dateFin: "2026-11-22" }]);
    check("00:00 UTC le 23, date_fin 22 → expire", minuit.statuts[0] === "expire");

    const lendemain = await casExpiration("2026-11-23T12:00:00Z", [{ statut: "publie", dateFin: "2026-11-22" }]);
    check("12:00 UTC le 23, date_fin 22 → expire", lendemain.statuts[0] === "expire" && lendemain.expires.length === 1);

    const memeJour = await casExpiration("2026-11-22T12:00:00Z", [{ statut: "publie", dateFin: "2026-11-22" }]);
    check("12:00 UTC le 22, date_fin 22 → reste publie (le jour de fin reste publié)", memeJour.statuts[0] === "publie" && memeJour.expires.length === 0);

    const veille = await casExpiration("2026-11-22T22:30:00Z", [{ statut: "publie", dateFin: "2026-11-22" }]);
    check("22:30 UTC le 22, date_fin 22 → reste publie", veille.statuts[0] === "publie" && veille.expires.length === 0);

    const avant = await casExpiration("2026-11-22T10:00:00Z", [{ statut: "publie", dateFin: "2026-11-23" }]);
    check("10:00 UTC le 22, date_fin 23 → reste publie", avant.statuts[0] === "publie" && avant.expires.length === 0);

    const autres = await casExpiration("2026-11-22T23:30:00Z", [
      { statut: "auto_draft", dateFin: "2026-11-01" },
      { statut: "rejete", dateFin: "2026-11-01" },
    ]);
    check(
      "auto_draft et rejete à date_fin passée → non touchés",
      autres.statuts[0] === "auto_draft" && autres.statuts[1] === "rejete" && autres.expires.length === 0
    );
  }

  console.log("\nexport CSV admin — GET /api/v1/admin/export (lot DATA-1)");
  {
    const LIEN_EXPORT = "https://test-integration.ma/produit/creme-export-data1";
    const [ens] = await query<{ id: number }>("select id from enseignes where slug = $1", [ENSEIGNE_SLUG]);
    const [prod] = await query<{ id: number }>(
      `insert into produits (enseigne_id, lien_canonique, titre, marque, categorie)
       values ($1, $2, 'Crème « éclat » ; lot "duo"', 'Nivéa', 'Beauté') returning id`,
      [ens!.id, LIEN_EXPORT]
    );
    try {
      await query(
        `insert into releves_prix (produit_id, jour, prix, prix_barre, source_releve) values ($1, public.jour_maroc(), 1299.5, 1500, 'scraping')`,
        [prod!.id]
      );
      const url = `http://localhost/api/v1/admin/export?vue=produits&enseigne=${ENSEIGNE_SLUG}`;
      const sansSession = await getAdminExport(authedRequest(url, null), noParams);
      // CONTRAT-V1 §5 : requireAdmin ne distingue pas non authentifié et non admin.
      check("export sans session → 403, aucun CSV", sansSession.status === 403 && !sansSession.headers.get("content-type")?.includes("csv"));
      const vueInconnue = await getAdminExport(authedRequest("http://localhost/api/v1/admin/export?vue=deals", token), noParams);
      check("vue hors liste → 400", vueInconnue.status === 400);

      const avant = await query<{ n: number }>(
        "select count(*)::int as n from journal_audit where admin_id = $1 and action = 'exporter_donnees'",
        [userId]
      );
      const res = await getAdminExport(authedRequest(url, token), noParams);
      const octets = new Uint8Array(await res.arrayBuffer());
      const texte = new TextDecoder("utf-8", { ignoreBOM: true }).decode(octets);
      const lignes = texte.replace(/^﻿/, "").split("\r\n").filter(Boolean);
      check("export admin → 200, text/csv UTF-8", res.status === 200 && res.headers.get("content-type") === "text/csv; charset=utf-8");
      check("BOM UTF-8 en tête (EF BB BF)", octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf);
      check("en-têtes en français, séparés par « ; »", lignes[0]!.startsWith("Enseigne;Produit;Marque;Catégorie;EAN;SKU;Prix (MAD);Prix barré (MAD);Remise (%)"));
      const ligne = lignes.find((l) => l.includes("éclat"));
      check(
        "ligne : accents, cellule échappée, virgule décimale, date JJ/MM/AAAA",
        !!ligne &&
          ligne.includes('"Crème « éclat » ; lot ""duo"""') &&
          ligne.includes(";Nivéa;Beauté;") &&
          ligne.includes(";1299,50;1500,00;13,4;oui;") &&
          /;\d{2}\/\d{2}\/\d{4};/.test(ligne)
      );
      const apres = await query<{ n: number; details: { vue: string; filtres: { enseigne?: string }; lignes: number } }>(
        `select (select count(*)::int from journal_audit where admin_id = $1 and action = 'exporter_donnees') as n,
                (select details from journal_audit where admin_id = $1 and action = 'exporter_donnees' order by id desc limit 1) as details`,
        [userId]
      );
      check(
        "export tracé dans journal_audit : compte, vue, filtres, nombre de lignes",
        apres[0]!.n === avant[0]!.n + 1 &&
          apres[0]!.details.vue === "produits" &&
          apres[0]!.details.filtres.enseigne === ENSEIGNE_SLUG &&
          apres[0]!.details.lignes === lignes.length - 1
      );
      const plafonne = await exporterCsv({ vue: "produits", filtres: { enseigne: ENSEIGNE_SLUG }, adminId: userId, plafond: 0 });
      const corps = (await plafonne.json()) as { error?: { code: string; message: string } };
      check(
        "au-delà du plafond → 400 explicite, aucun fichier tronqué",
        plafonne.status === 400 && corps.error?.code === "VALIDATION_ERROR" && /plafonné à 0 lignes/.test(corps.error.message)
      );
      check("plafond de production : 100 000 lignes", PLAFOND_EXPORT === 100_000);
    } finally {
      await query("delete from produits where id = $1", [prod!.id]);
    }
  }

  console.log("\nhistorique du prix — fetchRelevesDeal (lot SEO-5b, quarante-huitième amendement)");
  {
    check("deal sans produit → aucun relevé, pas d'encadré", (await fetchRelevesDeal(DEAL_PUBLIC_ID)).length === 0);
    const [ens] = await query<{ id: number }>("select id from enseignes where slug = $1", [ENSEIGNE_SLUG]);
    const [prod] = await query<{ id: number }>(
      `insert into produits (enseigne_id, lien_canonique, titre) values ($1, $2, 'Produit historique SEO-5b') returning id`,
      [ens!.id, "https://test-integration.ma/produit/historique-seo5b"]
    );
    try {
      await query("update deals set produit_id = $1 where public_id = $2", [prod!.id, DEAL_PUBLIC_ID]);
      // Reprise avant le premier jour fiable : ignorée. Relevé suspect : ignoré.
      await query(
        `insert into releves_prix (produit_id, jour, prix, source_releve, suspect) values
           ($1, public.jour_maroc() - 60, 10, 'reprise', false),
           ($1, public.jour_maroc() - 40, 120, 'scraping', false),
           ($1, public.jour_maroc() - 30, 110, 'scraping', false),
           ($1, public.jour_maroc() - 20, 1, 'scraping', true),
           ($1, public.jour_maroc() - 5, 99, 'scraping', false)`,
        [prod!.id]
      );
      const [{ f }] = (await query<{ f: string }>("select analytique.premier_jour_fiable()::text as f")) as [{ f: string }];
      const [{ j40 }] = (await query<{ j40: string }>("select (public.jour_maroc() - 40)::text as j40")) as [{ j40: string }];
      check("premier jour fiable = premier relevé de scraping de l'essai", f === j40);
      const releves = await fetchRelevesDeal(DEAL_PUBLIC_ID);
      check(
        "relevés lus : jours fiables, non suspects, triés (120, 110, 99)",
        releves.map((r) => r.prix).join(",") === "120,110,99" && releves[0]!.jour === j40
      );
      const h = calculerHistorique(releves);
      check("encadré avec badge « depuis 35 jours », minimum 99", h?.badgeJours === 35 && h.prixMin === 99 && h.premierJour === j40);
    } finally {
      await query("update deals set produit_id = null where public_id = $1", [DEAL_PUBLIC_ID]);
      await query("delete from produits where id = $1", [prod!.id]);
    }
  }

  console.log(
    "\n(DELETE /api/v1/me non testé automatiquement — suppression réelle du compte de test, à valider manuellement.)"
  );

  check(`stockage simulé : aucun appel de stockage non servi (${stockage.nonServis.join(", ")})`, stockage.nonServis.length === 0);
  console.log(`  (stockage simulé : ${stockage.appels.length} appels, ${stockage.objets.size} objets en mémoire)`);
  stockage.restaurer();

  console.log(`\n${pass} passés, ${fail} échoués`);
  await closePool();
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
