// ============================================================
// FIDWASTAFID — Insertion des deals extraits en base (schéma v2)
// Usage : node insert-deals.mjs deals-extraits.json
//
// Prérequis :
//   npm install pg
//   Variable d'env DATABASE_URL (connection string Postgres)
//   → Aujourd'hui : Supabase (Settings → Database → Connection string, URI)
//   → Demain VPS : postgres://user:pass@ton-vps-ovh:5432/fidwastafid
//   Le script ne change pas d'une ligne entre les deux.
//
// Adapté au schéma v2 (dépôt frère ../fidwastafid) :
//   - public_id généré ici (répliqué depuis packages/schemas/src/common.ts).
//   - magasin (texte libre) → enseigne_id résolu contre la table `enseignes`
//     réelle ; aucune correspondance = deal rejeté, jamais d'enseigne
//     inventée (CONTRAT-V1 §3, principe du pipeline étendu).
//   - photo_url ne va plus dans une colonne `photo_url` (retirée en v2) :
//     la colonne insérée est `image_key`, peuplée par le module image
//     (images.mjs, appelé après chaque insertion réussie ayant un
//     photo_url — voir traiterImage()). photo_url reste dans l'objet
//     deal en mémoire et dans les JSON d'archive produits par
//     scraper-bringo.mjs/extract-catalogue.mjs (non modifiés).
// ============================================================

import { readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import pg from "pg";
import { traiterImage, storageDisponible, bilanImages } from "./images.mjs";
import { ligneARattraper, ligneResumeImages, rattraperImage } from "./_lib/rattrapageImage.mjs";
import { extraireDescription } from "./fiche-produit.mjs";
import { validateDeal } from "./validation.mjs";
import { evaluerRemise, MOTIFS_REMISE } from "./remise.mjs";
import { creerJournalEcartes, enregistrerEcartes, ligneResumeEcartes, retirerDejaEnBase } from "./_lib/journalEcartes.mjs";
import { decoderEntitesHtml } from "./entites-html.mjs";
import { resoudreFichierArgument } from "./argv.mjs";
import { sourceDepuisFichier, classifierCause, enregistrerRun } from "./_lib/pipelineRuns.mjs";
import { lireTrace } from "./_lib/traceScraper.mjs";
import { marquerReleves } from "./_lib/vuLe.mjs";
import { jourMarocSql, retirerPromosTerminees } from "./_lib/promoTerminee.mjs";
import { compterOrigines, ligneAutre } from "./_lib/categories-origine.mjs";
import { creerFiltreExclusion } from "./_lib/exclusionInsertion.mjs";
import { ecrireQualite, enregistrerReleves, ligneQualite, lierDeals } from "./_lib/produits.mjs";
import { reclasser } from "./_lib/reclasser.mjs";
import { compterActifs, creerBudget, parRemise } from "./_lib/plafondInsertion.mjs";
import { noterResume } from "./_lib/resumeRun.mjs";
import { estPurgeSql } from "./_lib/rejetPurge.mjs";
import { chargerFiches, choisirLigneReactivable, porteeRejet, reactiverLigne, reconcilierActives } from "./_lib/ficheProduit.mjs";
import { chargerPrixAilleurs, clesPlates, clesProduit, prixBarreGonfle } from "./_lib/prixBarreGonfle.mjs";
import { estEpuise, indexerReleves } from "./_lib/disponibilite.mjs";

// ---------- Description depuis la fiche produit (Bringo uniquement) ----------
const BRINGO_LIEN_RE = /^https:\/\/(www\.)?bringo\.ma\//i;
const THROTTLE_FICHE_MS = 500;
let dernierFetchFiche = 0;

/** Throttle 500ms minimum entre deux requêtes de fiche produit (politesse). */
async function attendreThrottleFiche() {
  const attente = THROTTLE_FICHE_MS - (Date.now() - dernierFetchFiche);
  if (attente > 0) await new Promise((r) => setTimeout(r, attente));
  dernierFetchFiche = Date.now();
}

// ---------- public_id (CONTRAT-V1 §1) ----------
// Alphabet et longueur répliqués tels quels depuis
// ../fidwastafid/packages/schemas/src/common.ts (PUBLIC_ID_ALPHABET,
// PUBLIC_ID_LENGTH) — nanoid restreint, sans caractères ambigus (0/o, 1/l),
// pour rester lisible retapé depuis un lien WhatsApp/SMS. Générateur répliqué
// à la main plutôt qu'une dépendance nanoid ajoutée à ce dossier autonome —
// même alphabet, même longueur, même source aléatoire cryptographique.
const PUBLIC_ID_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";
const PUBLIC_ID_LENGTH = 10;
function generatePublicId() {
  let id = "";
  for (let i = 0; i < PUBLIC_ID_LENGTH; i++) {
    id += PUBLIC_ID_ALPHABET[randomInt(PUBLIC_ID_ALPHABET.length)];
  }
  return id;
}

// ---------- Configuration (adapter si tes valeurs CHECK diffèrent) ----------
const STATUT_AUTO = "auto_draft";   // doit être autorisé par la contrainte CHECK sur statut
const TYPE_DEFAUT = "physique";     // minuscule — imposé par deals_type_check
const VILLE_DEFAUT = "National";

const USAGE = "Usage : node insert-deals.mjs deals-extraits.json";
const resolution = resoudreFichierArgument(process.argv.slice(2), USAGE);
if (!resolution.ok) {
  console.error(`Erreur : ${resolution.message}`);
  process.exit(1);
}
const { fichier } = resolution;

if (!process.env.DATABASE_URL) {
  console.error("Erreur : variable d'environnement DATABASE_URL manquante.");
  process.exit(1);
}

const deals = JSON.parse(readFileSync(fichier, "utf8"));
// Trace de passage du scraper (lot SEO-2e) — exigée : sans elle, impossible
// de juger si ce run est « complet » (CONTRAT-V1 §3, vingt-troisième
// amendement). Absente ou invalide → erreur, le run échoue.
const trace = lireTrace(fichier);

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  // Supabase exige SSL ; un Postgres local sur VPS n'en aura pas forcément.
  ssl: process.env.DATABASE_URL.includes("supabase.co")
    ? { rejectUnauthorized: false }
    : false,
});

// ---------- Enseignes (magasin texte → enseigne_id) ----------
// Correspondance exacte (insensible casse/accents) sur le slug OU le nom
// de la table `enseignes` réelle, chargée au démarrage. Aucune valeur
// inventée : un magasin sans correspondance rejette le deal (cf. main).
function normaliser(s) {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

async function chargerEnseignes(pgClient) {
  const { rows } = await pgClient.query("select id, slug, nom from enseignes");
  const map = new Map();
  for (const r of rows) {
    map.set(normaliser(r.slug), r.id);
    map.set(normaliser(r.nom), r.id);
  }
  // rows.length, pas map.size : slug et nom normalisent souvent à la même
  // clé (ex. "Carrefour"/"carrefour"), donc map.size sous-compte de façon
  // imprévisible selon les enseignes — rows.length est le vrai nombre de
  // lignes chargées.
  return { map, count: rows.length };
}

// ---------- Mapping extraction → schéma table deals (v2) ----------
// La catégorie n'est plus remappée localement (Phase 7A) : elle passe telle
// quelle à validateDeal() (validation.mjs, dealInputSchema partagé), qui
// rejette toute valeur hors de l'enum canonique — jamais de repli silencieux
// sur "Autre". Conséquence connue : les deals que scraper-bringo.mjs
// catégorise "Enfants" (absent de l'enum réel, mapCategorie() non modifiée
// dans ce lot — code du scraper inchangé) seront désormais rejetés plutôt
// qu'insérés sous une catégorie corrigée à la volée.
function mapDeal(d) {
  return {
    // Décodage des entités HTML (lot SEO-2) AVANT trim/slice : une entité
    // coupée par le slice resterait à moitié dans le titre.
    titre: d.titre == null ? d.titre : decoderEntitesHtml(d.titre).trim().slice(0, 200),
    enseigneRaw: d.enseigne?.trim(),
    ville: d.ville || VILLE_DEFAUT,
    categorie: d.categorie,
    prix_promo: d.prix_promo,
    prix_normal: d.prix_normal, // nullable en base ; prixPromo seul est requis par le schéma partagé
    // 1000, pas 500 : aligné sur la troncature déjà propre (phrase/mot
    // complet) de fiche-produit.mjs — un second slice ici la couperait en
    // plein milieu. Sans rapport avec la limite du schéma (2000).
    description: d.description?.trim().slice(0, 1000) || null,
    // Gardée en mémoire pour le futur module image (lot suivant) — ne part
    // JAMAIS dans l'INSERT ci-dessous (image_key reste NULL dans ce lot).
    photo_url: d.photo_url || null,
    lien: d.lien || null,
    type: TYPE_DEFAUT,
    statut: STATUT_AUTO,
    score: 0,
    date_fin: d.date_fin || null,
    // Rayon d'origine (migration 0018) — seul scraper-bringo.mjs le peuple
    // aujourd'hui ; NULL pour les autres sources.
    rayon: d.rayon || null,
  };
}

// ---------- Main ----------
try {
  await client.connect();

  // Une promo terminée à la source est ignorée (lot SEO-2l), AVANT toute autre
  // étape : ni vu_le, ni réactivation, ni mise à jour, ni insertion.
  const { dealsEnCours, relevesEnCours, ignores: ignoresDateFin, ignoresArchive } = retirerPromosTerminees(
    { deals, releves: trace.releves },
    await jourMarocSql(client)
  );
  console.log(`⏭️  Ignorés : date de fin passée : ${ignoresDateFin} élément(s) lu(s).`);
  console.log("🔌 Connecté à la base.");

  const { map: enseignes, count: nbEnseignes } = await chargerEnseignes(client);
  console.log(`🏷️  ${nbEnseignes} enseigne(s) chargée(s) depuis la base (par slug + nom).`);

  // Module image (CONTRAT-V1 §6) : jamais bloquant. Si SUPABASE_URL ou
  // SUPABASE_SECRET_KEY manquent (cf. storageDisponible() dans images.mjs),
  // le traitement image est sauté pour tout le run — les deals s'insèrent
  // quand même, image_key reste NULL.
  const imagesActivees = storageDisponible();
  const dealsAvecPhoto = dealsEnCours.filter((d) => d.photo_url).length;
  if (dealsAvecPhoto > 0 && !imagesActivees) {
    console.log(
      `⚠️  SUPABASE_URL et/ou SUPABASE_SECRET_KEY manquant(s) — ` +
        `traitement image sauté pour les ${dealsAvecPhoto} deal(s) avec photo_url (image_key restera NULL).`
    );
  }

  let inseres = 0, doublons = 0, rejetes = 0, rejetesEnseigne = 0;
  let rejetesRemise = 0, remisesNonMesurables = 0, rejetesMemoire = 0;
  let descriptionsObtenues = 0, descriptionsEchouees = 0;
  // Lot SRC-HT-1 (quarante-deuxième amendement) : produit épuisé à la source,
  // prix barré gonflé par rapport aux autres enseignes. Jamais insérés.
  let rupturesInsertion = 0, prixBarreGonfles = 0;
  // Repli « Autre » (lot SEO-2c) : toujours possible, jamais muet — compté
  // et listé à chaque run, parmi les deals réellement insérés.
  const inseresAutre = [];
  // Contenu exclu (alcool, porc) : jamais inséré ni réactivé.
  const exclusion = creerFiltreExclusion();

  // « Revu » = présent à la source (lot SEO-2e-bis) : AVANT tout filtre, sur
  // TOUT ce que le scraper a lu, en UNE requête. Les filtres ci-dessous ne
  // décident que de l'insertion. Enseigne inconnue ou erreur d'écriture : le
  // run échoue, jamais de passage silencieusement perdu.
  const enseigneTrace = enseignes.get(normaliser(trace.enseigne));
  if (!enseigneTrace) throw new Error(`enseigne de la trace inconnue en base : "${trace.enseigne}"`);

  // Un produit, une fiche (lot SEO-2i) : AVANT l'insertion. Sur tout ce qui a
  // été lu, car un produit sorti de promotion n'est plus dans l'archive. Les
  // prix sont réconciliés AVANT vu_le, qui compare au prix de la fiche.
  const source = sourceDepuisFichier(fichier);
  const produitsLus = relevesEnCours
    .filter((r) => r.principal !== false)
    .map((r) => ({ ...r, titre: decoderEntitesHtml(r.titre).trim().slice(0, 200) }));
  const elementsArchive = dealsEnCours.map((raw) => mapDeal(raw)).filter((d) => d.titre);
  const fiches = await chargerFiches(client, {
    paires: [...produitsLus, ...elementsArchive].map((p) => ({ lien: p.lien, titre: p.titre })),
    enseigneId: enseigneTrace,
  });
  const reconciliation = await reconcilierActives(client, {
    produits: produitsLus,
    empreintes: fiches.empreintes.slice(0, produitsLus.length),
    fiches,
    source,
    enseigneId: enseigneTrace,
    imagesActivees,
  });
  let reactives = 0;
  let reclasses = 0;
  let rattrapees = 0;
  let rejetsDoublon = 0;
  // Un produit inséré sur ce run n'est pas dans `fiches`, chargé avant la boucle.
  const empreintesInserees = new Set();
  const idsVus = await marquerReleves(client, { releves: relevesEnCours, enseigneId: enseigneTrace });

  // Historique des prix (lot SEO-5a) : TOUT ce qui a été lu, publié ou non, en
  // promo ou non, sans requête supplémentaire. Jamais bloquant pour les deals :
  // une panne est signalée (log et résumé Discord), le run continue.
  let prixReleves = null;
  try {
    prixReleves = await enregistrerReleves(client, { source, enseigneId: enseigneTrace, releves: trace.releves });
  } catch (err) {
    noterResume({ [`releves-${source}`]: `⚠️ Relevés de prix ${source} non écrits : ${err.message}`.slice(0, 300) });
  }
  console.log("📉 Règle de remise : 44ᵉ amendement (evaluerRemise, remise.mjs, règle unique).");

  // Plafond par enseigne et disjoncteur (lot SRC-2) : les plus fortes remises
  // d'abord, le reste est repris au prochain run.
  // Identité de chaque deal (EAN, référence fabricant) : celle du deal, à
  // défaut celle de son relevé (même lien). Prix des autres enseignes en UNE
  // requête. Panne : la règle est sautée pour ce run, et signalée.
  const relevesParLien = indexerReleves(trace.releves);
  const clesDe = (raw) => {
    const r = relevesParLien.get(raw.lien) ?? {};
    return clesPlates(clesProduit({ ean: raw.ean ?? r.ean, sku: raw.sku ?? r.sku, titre: raw.titre }));
  };
  let prixAilleurs = new Map();
  try {
    prixAilleurs = await chargerPrixAilleurs(client, { enseigneId: enseigneTrace, cles: dealsEnCours.flatMap(clesDe) });
  } catch (err) {
    noterResume({ [`prix-gonfle-${source}`]: `⚠️ Contrôle du prix barré (${source}) sauté : ${err.message}`.slice(0, 300) });
  }

  const budget = creerBudget({
    enseigne: normaliser(trace.enseigne),
    actifs: await compterActifs(client),
    dossier: process.env.RUNNER_TEMP || null,
  });
  // Journal des écartés (quarante-quatrième amendement) : chaque produit écarté
  // ci-dessous est noté avec son motif ; écrit après la boucle.
  const ecartes = creerJournalEcartes({ source, runId: Number(process.env.GITHUB_RUN_ID) || 0 });

  for (const raw of parRemise(dealsEnCours)) {
    const d = mapDeal(raw);

    // Validation partagée (Phase 7A, packages/schemas — source de vérité
    // unique) : mêmes règles que la soumission communautaire (POST
    // /api/v1/deals). Remplace l'ancienne validation locale (présence
    // manuelle de titre/prix_promo/prix_normal) — un deal invalide est
    // rejeté et journalisé, jamais inséré avec une valeur devinée.
    const validation = validateDeal(d);
    if (!validation.ok) {
      rejetes++;
      console.log(`  ⤫ Rejeté (validation) : ${d.titre || raw.titre || "sans titre"} — ${validation.message}`);
      continue;
    }

    if (exclusion.ecarter(d)) {
      ecartes.noter(d, "contenu_exclu");
      continue;
    }

    // Épuisé à la source (lot SRC-HT-1) : jamais inséré ni réactivé. Source
    // sans donnée de disponibilité : inchangé.
    if (estEpuise(raw, relevesParLien)) {
      rupturesInsertion++;
      ecartes.noter(d, "epuise");
      console.log(`  ⤫ Rejeté (rupture_insertion, épuisé à la source) : ${d.titre}`);
      continue;
    }

    // Règle de remise UNIQUE (remise.mjs, quarante-quatrième amendement) —
    // règle ÉDITORIALE, appliquée ici parce que c'est le seul point de
    // passage commun à toutes les sources ; la même fonction décide de la
    // publication automatique et du maintien à l'expiration. Le cas « remise
    // non mesurable » (prix barré absent, cf. bringo) passe à l'insertion,
    // mais se compte à part : un trou visible vaut mieux qu'un trou fondu dans
    // les compteurs.
    const remise = evaluerRemise(d.prix_promo, d.prix_normal, d.categorie);
    if (remise.motif === MOTIFS_REMISE.barreAbsent) {
      remisesNonMesurables++;
    } else if (!remise.retenu) {
      rejetesRemise++;
      ecartes.noter(d, remise.motif);
      console.log(`  ⤫ Rejeté (${remise.motif} : remise ${remise.remise?.toFixed(1) ?? "?"} %, économie ${remise.economie ?? "?"} DH) : ${d.titre}`);
      continue;
    }

    // Prix barré gonflé (lot SRC-HT-1) : plus de 2 fois le prix actuel le plus
    // bas du même produit dans une autre enseigne.
    const gonfle = prixBarreGonfle({ prixNormal: d.prix_normal, cles: clesDe(raw) }, prixAilleurs);
    if (gonfle) {
      prixBarreGonfles++;
      ecartes.noter(d, "prix_barre_gonfle");
      console.log(`  ⤫ Rejeté (prix_barre_gonfle : barré ${d.prix_normal} > 2 × ${gonfle.prixAilleurs} ailleurs, ${gonfle.cle}) : ${d.titre}`);
      continue;
    }

    // Rejet si l'enseigne ne correspond à rien en base — jamais d'enseigne
    // inventée, jamais de null silencieux (le rejet prime sur l'invention).
    const enseigneId = enseignes.get(normaliser(d.enseigneRaw));
    if (!enseigneId) {
      rejetesEnseigne++;
      console.log(`  ⤫ Rejeté (enseigne "${d.enseigneRaw || "?"}" inconnue en base) : ${d.titre}`);
      continue;
    }

    // Mémoire de curation (lot 2) — AVANT le dédoublonnage titre+enseigne+
    // prix : un deal déjà rejeté par l'admin ne doit jamais revenir, y
    // compris quand le vendeur change son prix (fait générateur : l'ancien
    // dédoublonnage incluait prix_promo, donc une variation de deux dirhams
    // suffisait à recontourner un rejet explicite). L'empreinte ne regarde
    // jamais le prix — lien produit si connu, sinon titre+enseigne
    // (empreinte_curation, migration 0014, partagée avec l'admin web).
    const empreinte = await client.query(
      `select empreinte_curation($1, $2, $3) as empreinte`,
      [d.lien || null, d.titre, enseigneId]
    );
    // Lot SEO-2k : le rejet ne bloque que si le produit n'a jamais été publié.
    // Sinon c'est le rejet d'un doublon, et la fiche conservée prend le relais.
    const rejet = porteeRejet(fiches, empreinte.rows[0].empreinte);
    if (rejet === "jamais_publie" || rejet === "retire") {
      rejetesMemoire++;
      console.log(`  ⤫ Rejeté (déjà rejeté par l'admin — mémoire de curation) : ${d.titre}`);
      continue;
    }
    if (rejet === "doublon") rejetsDoublon++;

    // Un produit, une fiche (lot SEO-2i) : plus aucune nouvelle ligne pour un
    // produit qui a déjà une fiche non rejetée.
    const lignesFiche = (fiches.parEmpreinte.get(empreinte.rows[0].empreinte) ?? []).filter((l) => l.statut !== "rejete");
    if (lignesFiche.some((l) => l.statut !== "expire")) {
      // Brouillon « Autre » devenu classable (lot CLS-1).
      const autre = d.categorie === "Autre" ? null : lignesFiche.find((l) => l.statut === "auto_draft" && l.categorie === "Autre");
      if (autre && (await reclasser(client, { id: autre.id, categorie: d.categorie, rayon: d.rayon }))) reclasses++;
      // Brouillon écarté pour la seule image absente (quarante-troisième
      // amendement) : il reçoit son image, dans le plafond par enseigne ;
      // publier-auto le reprend ensuite. Excédent : reporté et signalé.
      const aRattraper = imagesActivees && d.photo_url ? ligneARattraper(lignesFiche) : null;
      if (aRattraper) {
        if (!budget.prendre()) continue;
        const verdict = await rattraperImage(client, aRattraper, d.photo_url);
        if (verdict.statut === "ok") rattrapees++;
      }
      doublons++;
      continue;
    }
    const aReactiver = choisirLigneReactivable(lignesFiche);
    if (aReactiver) {
      if (!budget.prendre()) continue;
      await reactiverLigne(
        client,
        aReactiver,
        { prix: d.prix_promo, prixNormal: d.prix_normal ?? null, dateFin: d.date_fin ?? null, photoUrl: d.photo_url, lien: d.lien },
        imagesActivees
      );
      reactives++;
      if (d.categorie !== "Autre" && aReactiver.categorie === "Autre") {
        if (await reclasser(client, { id: aReactiver.id, categorie: d.categorie, rayon: d.rayon })) reclasses++;
      }
      continue;
    }
    if (lignesFiche.length > 0) {
      // Seule une soumission communautaire expirée porte ce produit.
      doublons++;
      continue;
    }

    if (empreintesInserees.has(empreinte.rows[0].empreinte)) {
      doublons++;
      continue;
    }

    const publicId = generatePublicId();

    // Déduplication : même titre + enseigne + prix (même logique qu'avant
    // l'adaptation v2, magasin texte remplacé par enseigne_id). Sans rapport
    // avec la dédup par URL de scraper-bringo.mjs (quirk pagination Sylius),
    // qui reste inchangée dans ce fichier-là. supprime_le IS NULL (lot 1,
    // suppression douce) : une ligne supprimée ne bloque pas une réinsertion.
    //
    // statut <> 'expire' (lot SEO-2h) : seul un rejet admin bloque le retour
    // d'un produit. Un deal expiré, publié ou non, ne bloque plus : le produit
    // revient comme nouveau deal s'il passe les filtres. Une ligne `rejete`
    // reste bloquante ici : la mémoire de curation suit le lien, et un même
    // produit rejeté peut revenir sous un autre lien. Sauf une Purge, qui ne
    // bloque jamais (lot SEO-2m).
    const dup = await client.query(
      `SELECT statut FROM deals
       WHERE lower(titre) = lower($1) AND enseigne_id = $2
         AND prix_promo = $3
         AND (date_fin IS NULL OR date_fin >= CURRENT_DATE)
         AND supprime_le IS NULL
         AND statut <> 'expire'
         AND NOT (statut = 'rejete' AND ${estPurgeSql("motif_rejet")})
       ORDER BY (statut = 'rejete')
       LIMIT 1`,
      [d.titre, enseigneId, d.prix_promo]
    );
    if (dup.rowCount > 0) {
      // Tri ci-dessus : `rejete` ne ressort que si aucun deal actif n'existe.
      if (dup.rows[0].statut === "rejete") {
        rejetesMemoire++;
        console.log(`  ⤫ Rejeté (même produit déjà rejeté par l'admin, autre lien) : ${d.titre}`);
      } else {
        doublons++;
      }
      continue;
    }

    // Plafond par enseigne ou disjoncteur : nouveau produit reporté, journalisé.
    if (!budget.prendre()) {
      ecartes.noter(d, "report_plafond");
      continue;
    }

    // Description depuis la fiche produit — Bringo uniquement, jamais
    // bloquant (extraireDescription retourne null sur tout échec, cf.
    // fiche-produit.mjs). Fait après la dédup : pas de requête fiche
    // gaspillée sur un deal qu'on n'insère pas de toute façon.
    if (d.lien && BRINGO_LIEN_RE.test(d.lien)) {
      await attendreThrottleFiche();
      const description = await extraireDescription(d.lien);
      d.description = description;
      if (description) descriptionsObtenues++;
      else descriptionsEchouees++;
    }

    await client.query(
      `INSERT INTO deals
         (public_id, titre, enseigne_id, ville, categorie, type, prix_promo,
          prix_normal, description, lien, image_key, statut, score, date_fin, rayon)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        publicId,
        d.titre,
        enseigneId,
        d.ville,
        d.categorie,
        d.type,
        d.prix_promo,
        d.prix_normal,
        d.description,
        d.lien,
        null, // image_key — réservé au futur module image (lot suivant)
        d.statut,
        d.score,
        d.date_fin,
        d.rayon,
      ]
    );
    inseres++;
    empreintesInserees.add(empreinte.rows[0].empreinte);
    if (d.categorie === "Autre") inseresAutre.push({ titre: d.titre, rayon: d.rayon });

    // Après insertion réussie uniquement — jamais sur un doublon (cf. le
    // `continue` plus haut, qui saute cette section). Périmètre Bringo
    // uniquement en pratique : seul scraper-bringo.mjs peuple photo_url.
    if (imagesActivees) {
      await traiterImage(d, publicId, client);
    }
  }

  console.log(
    `\n✅ Terminé : ${inseres} insérés | ${doublons} doublons ignorés | ` +
      `${rejetes} rejetés (validation) | ${rejetesRemise} rejetés (remise, 44ᵉ amendement) | ` +
      `${rejetesEnseigne} rejetés (enseigne inconnue) | ${rejetesMemoire} rejetés (mémoire de curation) | ` +
      `${rupturesInsertion} rejetés (rupture_insertion) | ${prixBarreGonfles} rejetés (prix_barre_gonfle)`
  );
  console.log(
    `♻️  Fiches : ${reactives} réactivée(s) | ${reconciliation.misAJour} prix mis à jour | ` +
      `${reconciliation.expires} expirée(s) (prix hors critères) | ${reconciliation.expirationsBloquees} expiration(s) bloquée(s)`
  );
  console.log(`🗂️  Catégorie « Autre » (repli) : ${inseresAutre.length} inséré(s) sur ${inseres}.`);
  for (const autre of inseresAutre.slice(0, 5)) console.log(ligneAutre(source, autre));
  for (const ligne of exclusion.lignes()) console.log(ligne);

  if (prixReleves) {
    try {
      const { lies, delies } = await lierDeals(client, enseigneTrace, [
        ...prixReleves.liens,
        ...dealsEnCours.map((x) => [x.lien, prixReleves.produitDe(x.lien)]).filter(([lien, id]) => lien && id),
      ]);
      console.log(ligneQualite(source, prixReleves.bilan));
      console.log(`🔗 Deals rattachés à leur produit : ${lies}${delies ? `, ${delies} détaché(s) (produit exclu)` : ""}.`);
      const alerte = await ecrireQualite(client, { runId: Number(process.env.GITHUB_RUN_ID) || 0, source, bilan: prixReleves.bilan });
      if (alerte) noterResume({ [`mediane-${source}`]: alerte });
    } catch (err) {
      noterResume({ [`qualite-${source}`]: `⚠️ Qualité des relevés ${source} non écrite : ${err.message}`.slice(0, 300) });
    }
  }

  if (reclasses > 0) console.log(`🗂️  ${reclasses} brouillon(s) « Autre » reclassé(s).`);
  const inconnues = compterOrigines(
    dealsEnCours.filter((d) => d.categorie === "Autre").map((d) => ({ source, rayon: d.rayon }))
  );
  for (const o of inconnues) console.log(`🗂️  Origine absente de la table : ${o.libelle} (${o.source}) — ${o.nombre} « Autre » lu(s) sur ce run`);

  // Supervision du pipeline (lot du 12/08/2026) — les quatre chiffres qui
  // comptent pour distinguer « rien d'assez remisé » de « tout déjà en
  // base » sont déjà calculés ci-dessus ; retenus = ce qui a survécu à
  // TOUS les filtres avant le dédoublonnage (validation, remise, enseigne,
  // mémoire de curation) — extraits - rejetes - rejetesRemise -
  // rejetesEnseigne - rejetesMemoire. inseres + reactives +
  // doublons + reportes = retenus, toujours.
  const extraits = deals.length;
  const retenus = extraits - ignoresArchive - rejetes - exclusion.nombre - rupturesInsertion - rejetesRemise - prixBarreGonfles - rejetesEnseigne - rejetesMemoire;
  // Une réactivation est un produit qui revient : pas un « déjà en base ».
  const { reportesPlafond, reportesDisjoncteur } = budget.bilan;
  const reportes = reportesPlafond + reportesDisjoncteur;
  noterResume(budget.lignes(source));
  // Images (quarante-troisième amendement) : rattrapées, refus et échecs par
  // motif, au résumé Discord du run. Aucun refus muet.
  const images = bilanImages();
  console.log(`🖼️  Images : ${images.traitees} traitée(s) dont ${rattrapees} rattrapée(s), ${images.petites} petite(s) | refus ${JSON.stringify(images.refus)} | échecs ${JSON.stringify(images.echecs)}`);
  const ligneImages = ligneResumeImages(source, rattrapees, images);
  if (ligneImages) noterResume({ [`images-${source}`]: ligneImages });
  // Journal des écartés : produits déjà en base retirés, écriture et purge à
  // 30 jours. Table absente ou écriture en échec : signalé, jamais bloquant.
  let ecartesNouveaux = ecartes.lignes;
  try {
    ecartesNouveaux = await retirerDejaEnBase(client, ecartes.lignes, { enseigneId: enseigneTrace, fiches, empreintesInserees });
    const ecriture = await enregistrerEcartes(client, ecartesNouveaux);
    if (ecriture.statut === "absente") {
      noterResume({
        [`ecartes-absente-${source}`]: `⚠️ Journal des écartés : table pipeline_ecartes absente (migration 0048 non appliquée), ${ecartesNouveaux.length} écarté(s) de ${source} non enregistré(s). Deals insérés normalement.`,
      });
    } else {
      console.log(`🗑️  Journal des écartés : ${ecriture.ecrits} écrit(s), ${ecriture.purges} ligne(s) de plus de 30 jours purgée(s).`);
    }
  } catch (err) {
    noterResume({ [`ecartes-echec-${source}`]: `⚠️ Journal des écartés (${source}) non écrit : ${err.message}`.slice(0, 300) });
  }
  noterResume({ [`ecartes-${source}`]: ligneResumeEcartes(source, ecartesNouveaux) });

  const cause = classifierCause({ retenus, inseres: inseres + reactives + reportes, partielCrawlDelay: trace.partielCrawlDelay });
  await enregistrerRun(client, {
    source,
    cause,
    extraits,
    retenus,
    inseres,
    doublons,
    elementsLus: trace.lus,
    plafondAtteint: trace.plafondAtteint,
    interrompu: trace.interrompu,
    vus: idsVus.length,
  });
  console.log(`👁️  Passage : ${relevesEnCours.length} relevé(s), ${idsVus.length} deal(s) revu(s) (vu_le mis à jour).`);
  // Ligne structurée, capturée par le workflow après cette étape — pour que
  // l'annotation du run reflète la CAUSE réelle plutôt qu'un succès muet.
  console.log(`RESUME_JSON=${JSON.stringify({ source, cause, crawlDelayS: trace.crawlDelayS, extraits, retenus, inseres, doublons, reportesPlafond, reportesDisjoncteur, autre: inseresAutre.length, ignoresDateFinPassee: ignoresDateFin, exclusContenu: exclusion.nombre, ruptureInsertion: rupturesInsertion, prixBarreGonfle: prixBarreGonfles, bloquesRejetAdmin: rejetesMemoire, rejetsDoublon, reactives, misAJour: reconciliation.misAJour, expiresPrix: reconciliation.expires, expirationsBloquees: reconciliation.expirationsBloquees, imagesRattrapees: rattrapees, imagesPetites: images.petites, imagesRefus: images.refus, imagesEchecs: images.echecs })}`);
  if (remisesNonMesurables > 0) {
    console.log(
      `📉 ${remisesNonMesurables} deal(s) insérable(s) sans remise mesurable (prix barré absent) — ` +
        `le seuil ne s'y applique pas, ils ne sont pas silencieusement écartés.`
    );
  }
  if (descriptionsObtenues + descriptionsEchouees > 0) {
    console.log(
      `📄 Fiches produit : ${descriptionsObtenues} description(s) extraite(s) | ` +
        `${descriptionsEchouees} échec(s) (description restée null)`
    );
  }
  console.log(`→ Les deals sont en statut '${STATUT_AUTO}' : valide-les dans ton admin.`);
} catch (err) {
  console.error("❌ Échec :", err.message);
  if (err.message.includes("check constraint")) {
    console.error(
      "\n💡 Une contrainte CHECK a bloqué l'insertion (probablement 'statut')." +
      "\nVérifie tes contraintes avec la requête fournie, puis étends-les."
    );
  }
  process.exit(1);
} finally {
  await client.end();
}
