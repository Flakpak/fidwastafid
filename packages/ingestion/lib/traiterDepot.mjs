// ============================================================
// FIDWASTAFID — Traitement d'un dépôt : une source entière (archive + trace)
// (lot DATA-3a, amendement 57)
//
// Logique d'insert-deals.mjs déplacée ici SANS changer une règle : le pipeline
// (mode direct, script insert-deals.mjs) et l'API d'ingestion (mode API)
// appellent cette même fonction. Elle ne lit aucun fichier ni aucune variable
// d'environnement et n'appelle jamais process.exit : tout lui est fourni.
//
// Effets (ce qui sort de la base) :
//   effets.image(photoUrl, publicId, { rattrapee? }) → verdict { statut, motif? }
//   effets.description(lien, publicId) → { texte } (obtenue) ou { differee: true }
//   effets.bilanImages()               → { traitees, petites, refus, echecs }
// Mode direct : exécutés immédiatement (téléchargement chez l'enseigne, stockage).
// Mode API    : rassemblés (creerEffetsApi) et renvoyés à la collecte, qui les exécute.
// ============================================================

import { randomInt } from "node:crypto";
import { ligneARattraper, ligneResumeImages, rattraperImage } from "./rattrapageImage.mjs";
import { validateDeal } from "./validation.mjs";
import { evaluerRemise, MOTIFS_REMISE } from "./remise.mjs";
import { creerJournalEcartes, enregistrerEcartes, ligneResumeEcartes, retirerDejaEnBase } from "./journalEcartes.mjs";
import { decoderEntitesHtml } from "./entites-html.mjs";
import { classifierCause, enregistrerRun } from "./pipelineRuns.mjs";
import { marquerReleves } from "./vuLe.mjs";
import { jourMarocSql, retirerPromosTerminees } from "./promoTerminee.mjs";
import { compterOrigines, ligneAutre } from "./categories-origine.mjs";
import { creerFiltreExclusion } from "./exclusionInsertion.mjs";
import { creerFiltreNeuf } from "./produitNeuf.mjs";
import { creerFiltrePirate } from "./produitPirate.mjs";
import { ecrireQualite, enregistrerReleves, ligneQualite, lierDeals } from "./produits.mjs";
import { reclasser } from "./reclasser.mjs";
import { parRemise, compterActifs } from "./plafondInsertion.mjs";
import { estPurgeSql } from "./rejetPurge.mjs";
import { chargerFiches, choisirLigneReactivable, porteeRejet, reactiverLigne, reconcilierActives } from "./ficheProduit.mjs";
import { chargerPrixAilleurs, clesPlates, clesProduit, prixBarreGonfle } from "./prixBarreGonfle.mjs";
import { estEpuise, indexerReleves } from "./disponibilite.mjs";
import { marquerEvenements } from "./evenementsBase.mjs";

// ---------- Description depuis la fiche produit (Bringo uniquement) ----------
const BRINGO_LIEN_RE = /^https:\/\/(www\.)?bringo\.ma\//i;

// ---------- public_id (CONTRAT-V1 §1) ----------
// Alphabet et longueur répliqués tels quels depuis packages/schemas/src/common.ts.
const PUBLIC_ID_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";
const PUBLIC_ID_LENGTH = 10;
export function generatePublicId() {
  let id = "";
  for (let i = 0; i < PUBLIC_ID_LENGTH; i++) {
    id += PUBLIC_ID_ALPHABET[randomInt(PUBLIC_ID_ALPHABET.length)];
  }
  return id;
}

const STATUT_AUTO = "auto_draft"; // doit être autorisé par la contrainte CHECK sur statut
const TYPE_DEFAUT = "physique"; // minuscule — imposé par deals_type_check
const VILLE_DEFAUT = "National";

// ---------- Enseignes (magasin texte → enseigne_id) ----------
export function normaliser(s) {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

export async function chargerEnseignes(pgClient) {
  const { rows } = await pgClient.query("select id, slug, nom from enseignes");
  const map = new Map();
  for (const r of rows) {
    map.set(normaliser(r.slug), r.id);
    map.set(normaliser(r.nom), r.id);
  }
  // rows.length, pas map.size : slug et nom normalisent souvent à la même clé.
  return { map, count: rows.length };
}

// ---------- Mapping extraction → schéma table deals (v2) ----------
export function mapDeal(d) {
  return {
    // Décodage des entités HTML (lot SEO-2) AVANT trim/slice.
    titre: d.titre == null ? d.titre : decoderEntitesHtml(d.titre).trim().slice(0, 200),
    enseigneRaw: d.enseigne?.trim(),
    ville: d.ville || VILLE_DEFAUT,
    categorie: d.categorie,
    prix_promo: d.prix_promo,
    prix_normal: d.prix_normal,
    description: d.description?.trim().slice(0, 1000) || null,
    photo_url: d.photo_url || null,
    lien: d.lien || null,
    type: TYPE_DEFAUT,
    statut: STATUT_AUTO,
    score: 0,
    date_fin: d.date_fin || null,
    rayon: d.rayon || null,
  };
}

/** Effets du mode API : rien n'est exécuté, tout est renvoyé à la collecte. */
export function creerEffetsApi({ imagesActives = true } = {}) {
  const images = new Map();
  const descriptions = new Map();
  const effets = {
    images,
    descriptions,
    async description(lien, publicId) {
      descriptions.set(publicId, { public_id: publicId, lien });
      return { differee: true };
    },
    bilanImages: () => ({ traitees: 0, petites: 0, refus: {}, echecs: {} }),
  };
  if (imagesActives) {
    effets.image = async (photoUrl, publicId, options) => {
      // `rattrapee` : image d'un brouillon revu (rattrapage, lot BIOU-1) ; la collecte la compte comme telle.
      images.set(publicId, { public_id: publicId, photo_url: photoUrl, ...(options?.rattrapee ? { rattrapee: true } : {}) });
      return { statut: "attendue" };
    };
  }
  return effets;
}

/**
 * Marquage des événements (amendement 63) : jamais bloquant. Un échec est annulé seul, puis noté : les deals, les prix
 * et le bilan du dépôt restent écrits. Mode API : le dépôt est déjà dans une transaction, d'où le point de reprise.
 */
async function marquerSansBloquer(client, { dansTransaction, noter, journal, ...p }) {
  const [debut, fin, annuler] = dansTransaction
    ? ["savepoint marquage", "release savepoint marquage", "rollback to savepoint marquage"]
    : ["begin", "commit", "rollback"];
  const lignes = [];
  await client.query(debut);
  try {
    await marquerEvenements(client, { ...p, journal, noter: (l) => lignes.push(l) });
    await client.query(fin);
  } catch (err) {
    await client.query(annuler);
    const texte = `⚠️ Marquage des événements ${p.source} non fait : ${err.message}`.slice(0, 300);
    journal(texte);
    noter({ [`evenement-${p.source}`]: texte });
    return;
  }
  for (const l of lignes) noter(l); // seulement une fois le marquage acquis
}

/**
 * Traite une source entière. Lève en cas d'échec (le run échoue, aucun repli silencieux).
 *
 * @param {import("pg").Client | import("pg").PoolClient} client
 * @param {{
 *   source: string, runId: number, archive: object[],
 *   trace: { lus: number, plafondAtteint: boolean, interrompu: boolean, enseigne: string, releves: object[], partielCrawlDelay?: boolean, crawlDelayS?: number | null },
 *   budget: ReturnType<typeof import("./plafondInsertion.mjs").creerBudget> | ((enseigneId: unknown) => unknown),
 *   effets: object,
 *   purgerEcartes?: boolean,
 *   jourEvenements?: string | null,   // essais seulement : jour simulé du marquage des événements
 *   noter?: (lignes: Record<string, string>) => void,
 *   journal?: (ligne: string) => void,
 * }} p
 */
export async function traiterDepot(client, { source, runId, archive, trace, budget, effets, purgerEcartes = true, uneSeuleLigneParRunEtSource = false, erreursBloquantes = false, jourEvenements = null, noter = () => {}, journal = console.log }) {
  const deals = archive;
  const imagesActivees = Boolean(effets?.image);

  // Une promo terminée à la source est ignorée (lot SEO-2l), AVANT toute autre étape.
  const { dealsEnCours, relevesEnCours, ignores: ignoresDateFin, ignoresArchive } = retirerPromosTerminees(
    { deals, releves: trace.releves },
    await jourMarocSql(client)
  );
  journal(`⏭️  Ignorés : date de fin passée : ${ignoresDateFin} élément(s) lu(s).`);
  journal("🔌 Connecté à la base.");

  const { map: enseignes, count: nbEnseignes } = await chargerEnseignes(client);
  journal(`🏷️  ${nbEnseignes} enseigne(s) chargée(s) depuis la base (par slug + nom).`);

  let inseres = 0, doublons = 0, rejetes = 0, rejetesEnseigne = 0;
  let rejetesRemise = 0, remisesNonMesurables = 0, rejetesMemoire = 0;
  let descriptionsObtenues = 0, descriptionsEchouees = 0;
  let rupturesInsertion = 0, prixBarreGonfles = 0;
  const inseresAutre = [];
  const exclusion = creerFiltreExclusion();
  const neuf = creerFiltreNeuf();
  const pirate = creerFiltrePirate();

  // « Revu » = présent à la source (lot SEO-2e-bis) : AVANT tout filtre.
  const enseigneTrace = enseignes.get(normaliser(trace.enseigne));
  if (!enseigneTrace) throw new Error(`enseigne de la trace inconnue en base : "${trace.enseigne}"`);

  // Un produit, une fiche (lot SEO-2i).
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
    effets: imagesActivees ? effets : null,
  });
  if (reconciliation.expirationsBloquees > 0) {
    noter({ [`bloquees-${source}`]: `⏳ ${source} : ${reconciliation.expirationsBloquees} expiration(s) prévue(s), plus de 25 % des offres en ligne : la vérification des offres disparues ouvre leurs fiches.` });
  }
  let reactives = 0;
  let reclasses = 0;
  let rattrapees = 0;
  let rejetsDoublon = 0;
  const empreintesInserees = new Set();
  const idsVus = await marquerReleves(client, { releves: relevesEnCours, enseigneId: enseigneTrace });

  // Historique des prix (lot SEO-5a) : jamais bloquant pour les deals.
  let prixReleves = null;
  try {
    prixReleves = await enregistrerReleves(client, { source, enseigneId: enseigneTrace, releves: trace.releves });
  } catch (err) {
    if (erreursBloquantes) throw err; // mode API : une erreur SQL rend la transaction inutilisable, le dépôt échoue avec son motif d'origine
    noter({ [`releves-${source}`]: `⚠️ Relevés de prix ${source} non écrits : ${err.message}`.slice(0, 300) });
  }
  journal("📉 Règle de remise : 44ᵉ amendement (evaluerRemise, remise.mjs, règle unique).");

  const relevesParLien = indexerReleves(trace.releves);
  const clesDe = (raw) => {
    const r = relevesParLien.get(raw.lien) ?? {};
    return clesPlates(clesProduit({ ean: raw.ean ?? r.ean, sku: raw.sku ?? r.sku, titre: raw.titre }));
  };
  let prixAilleurs = new Map();
  try {
    prixAilleurs = await chargerPrixAilleurs(client, { enseigneId: enseigneTrace, cles: dealsEnCours.flatMap(clesDe) });
  } catch (err) {
    if (erreursBloquantes) throw err;
    noter({ [`prix-gonfle-${source}`]: `⚠️ Contrôle du prix barré (${source}) sauté : ${err.message}`.slice(0, 300) });
  }

  // Budget du run : fourni par l'appelant (fichier en mode direct, cumul des dépôts en mode API).
  const budgetRun = typeof budget === "function" ? budget({ actifs: await compterActifs(client), enseigne: normaliser(trace.enseigne) }) : budget;
  const ecartes = creerJournalEcartes({ source, runId });

  for (const raw of parRemise(dealsEnCours)) {
    const d = mapDeal(raw);

    const validation = validateDeal(d);
    if (!validation.ok) {
      rejetes++;
      journal(`  ⤫ Rejeté (validation) : ${d.titre || raw.titre || "sans titre"} — ${validation.message}`);
      continue;
    }

    if (exclusion.ecarter(d)) {
      ecartes.noter(d, "contenu_exclu");
      continue;
    }

    // 65ᵉ amendement : produit piraté ou modifié pour contourner une protection.
    if (pirate.ecarter(d)) {
      ecartes.noter(d, "produit_pirate");
      continue;
    }

    // 65ᵉ amendement : le texte affiché décide, jamais les données techniques. Rien n'est retiré de ce qui est en ligne.
    if (neuf.ecarter(d, raw.etat_affiche)) {
      ecartes.noter(d, "non_neuf");
      continue;
    }

    if (estEpuise(raw, relevesParLien)) {
      rupturesInsertion++;
      ecartes.noter(d, "epuise");
      journal(`  ⤫ Rejeté (rupture_insertion, épuisé à la source) : ${d.titre}`);
      continue;
    }

    const remise = evaluerRemise(d.prix_promo, d.prix_normal, d.categorie);
    if (remise.motif === MOTIFS_REMISE.barreAbsent) {
      remisesNonMesurables++;
    } else if (!remise.retenu) {
      rejetesRemise++;
      ecartes.noter(d, remise.motif);
      journal(`  ⤫ Rejeté (${remise.motif} : remise ${remise.remise?.toFixed(1) ?? "?"} %, économie ${remise.economie ?? "?"} DH) : ${d.titre}`);
      continue;
    }

    const gonfle = prixBarreGonfle({ prixNormal: d.prix_normal, cles: clesDe(raw) }, prixAilleurs);
    if (gonfle) {
      prixBarreGonfles++;
      ecartes.noter(d, "prix_barre_gonfle");
      journal(`  ⤫ Rejeté (prix_barre_gonfle : barré ${d.prix_normal} > 2 × ${gonfle.prixAilleurs} ailleurs, ${gonfle.cle}) : ${d.titre}`);
      continue;
    }

    const enseigneId = enseignes.get(normaliser(d.enseigneRaw));
    if (!enseigneId) {
      rejetesEnseigne++;
      journal(`  ⤫ Rejeté (enseigne "${d.enseigneRaw || "?"}" inconnue en base) : ${d.titre}`);
      continue;
    }

    // Mémoire de curation (lot 2) — AVANT le dédoublonnage titre+enseigne+prix.
    const empreinte = await client.query(`select empreinte_curation($1, $2, $3) as empreinte`, [d.lien || null, d.titre, enseigneId]);
    const rejet = porteeRejet(fiches, empreinte.rows[0].empreinte);
    if (rejet === "jamais_publie" || rejet === "retire") {
      rejetesMemoire++;
      journal(`  ⤫ Rejeté (déjà rejeté par l'admin — mémoire de curation) : ${d.titre}`);
      continue;
    }
    if (rejet === "doublon") rejetsDoublon++;

    // Un produit, une fiche (lot SEO-2i).
    const lignesFiche = (fiches.parEmpreinte.get(empreinte.rows[0].empreinte) ?? []).filter((l) => l.statut !== "rejete");
    if (lignesFiche.some((l) => l.statut !== "expire")) {
      const autre = d.categorie === "Autre" ? null : lignesFiche.find((l) => l.statut === "auto_draft" && l.categorie === "Autre");
      if (autre && (await reclasser(client, { id: autre.id, categorie: d.categorie, rayon: d.rayon }))) reclasses++;
      const aRattraper = imagesActivees && d.photo_url ? ligneARattraper(lignesFiche) : null;
      if (aRattraper) {
        if (!budgetRun.prendre()) continue;
        const verdict = await rattraperImage(client, aRattraper, d.photo_url, {
          traiter: (deal, publicId) => effets.image(deal.photo_url, publicId, { rattrapee: true }),
        });
        if (verdict.statut === "ok") rattrapees++;
      }
      doublons++;
      continue;
    }
    // SRC-6 : passée sans lecture de sa fiche parce qu'elle était en ligne. Si elle ne l'est plus, son stock est inconnu.
    if (raw.deja_en_ligne === true) {
      doublons++;
      continue;
    }
    const aReactiver = choisirLigneReactivable(lignesFiche);
    if (aReactiver) {
      if (!budgetRun.prendre()) continue;
      await reactiverLigne(
        client,
        aReactiver,
        { prix: d.prix_promo, prixNormal: d.prix_normal ?? null, dateFin: d.date_fin ?? null, photoUrl: d.photo_url, lien: d.lien },
        imagesActivees ? effets : null
      );
      reactives++;
      if (d.categorie !== "Autre" && aReactiver.categorie === "Autre") {
        if (await reclasser(client, { id: aReactiver.id, categorie: d.categorie, rayon: d.rayon })) reclasses++;
      }
      continue;
    }
    if (lignesFiche.length > 0) {
      doublons++;
      continue;
    }

    if (empreintesInserees.has(empreinte.rows[0].empreinte)) {
      doublons++;
      continue;
    }

    const publicId = generatePublicId();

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
      if (dup.rows[0].statut === "rejete") {
        rejetesMemoire++;
        journal(`  ⤫ Rejeté (même produit déjà rejeté par l'admin, autre lien) : ${d.titre}`);
      } else {
        doublons++;
      }
      continue;
    }

    // Plafond par enseigne ou disjoncteur : nouveau produit reporté, journalisé.
    if (!budgetRun.prendre()) {
      ecartes.noter(d, "report_plafond");
      continue;
    }

    // Description depuis la fiche produit — Bringo uniquement, jamais bloquant.
    if (effets?.description && d.lien && BRINGO_LIEN_RE.test(d.lien)) {
      const resultat = await effets.description(d.lien, publicId);
      if (!resultat.differee) {
        d.description = resultat.texte;
        if (resultat.texte) descriptionsObtenues++;
        else descriptionsEchouees++;
      }
    }

    await client.query(
      `INSERT INTO deals
         (public_id, titre, enseigne_id, ville, categorie, type, prix_promo,
          prix_normal, description, lien, image_key, statut, score, date_fin, rayon)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [publicId, d.titre, enseigneId, d.ville, d.categorie, d.type, d.prix_promo, d.prix_normal, d.description, d.lien, null, d.statut, d.score, d.date_fin, d.rayon]
    );
    inseres++;
    empreintesInserees.add(empreinte.rows[0].empreinte);
    if (d.categorie === "Autre") inseresAutre.push({ titre: d.titre, rayon: d.rayon });

    if (imagesActivees && d.photo_url) {
      await effets.image(d.photo_url, publicId);
    }
  }

  journal(
    `\n✅ Terminé : ${inseres} insérés | ${doublons} doublons ignorés | ` +
      `${rejetes} rejetés (validation) | ${rejetesRemise} rejetés (remise, 44ᵉ amendement) | ` +
      `${rejetesEnseigne} rejetés (enseigne inconnue) | ${rejetesMemoire} rejetés (mémoire de curation) | ` +
      `${rupturesInsertion} rejetés (rupture_insertion) | ${prixBarreGonfles} rejetés (prix_barre_gonfle)`
  );
  journal(
    `♻️  Fiches : ${reactives} réactivée(s) | ${reconciliation.misAJour} prix mis à jour | ` +
      `${reconciliation.expires} expirée(s) (prix hors critères) | ${reconciliation.expirationsBloquees} expiration(s) bloquée(s)`
  );
  journal(`🗂️  Catégorie « Autre » (repli) : ${inseresAutre.length} inséré(s) sur ${inseres}.`);
  for (const autre of inseresAutre.slice(0, 5)) journal(ligneAutre(source, autre));
  for (const ligne of exclusion.lignes()) journal(ligne);
  for (const ligne of pirate.lignes()) journal(ligne);
  for (const ligne of neuf.lignes()) journal(ligne);

  if (prixReleves) {
    try {
      const { lies, delies } = await lierDeals(client, enseigneTrace, [
        ...prixReleves.liens,
        ...dealsEnCours.map((x) => [x.lien, prixReleves.produitDe(x.lien)]).filter(([lien, id]) => lien && id),
      ]);
      journal(ligneQualite(source, prixReleves.bilan));
      journal(`🔗 Deals rattachés à leur produit : ${lies}${delies ? `, ${delies} détaché(s) (produit exclu)` : ""}.`);
      const alerte = await ecrireQualite(client, { runId, source, bilan: prixReleves.bilan });
      if (alerte) noter({ [`mediane-${source}`]: alerte });
    } catch (err) {
      if (erreursBloquantes) throw err;
      noter({ [`qualite-${source}`]: `⚠️ Qualité des relevés ${source} non écrite : ${err.message}`.slice(0, 300) });
    }
  }

  await marquerSansBloquer(client, {
    dansTransaction: erreursBloquantes,
    source,
    enseigneId: enseigneTrace,
    evenements: trace.evenements,
    jour: jourEvenements ?? (await jourMarocSql(client)),
    noter,
    journal,
  });

  if (reclasses > 0) journal(`🗂️  ${reclasses} brouillon(s) « Autre » reclassé(s).`);
  const inconnues = compterOrigines(dealsEnCours.filter((d) => d.categorie === "Autre").map((d) => ({ source, rayon: d.rayon })));
  for (const o of inconnues) journal(`🗂️  Origine absente de la table : ${o.libelle} (${o.source}) — ${o.nombre} « Autre » lu(s) sur ce run`);

  const extraits = deals.length;
  const retenus = extraits - ignoresArchive - rejetes - exclusion.nombre - pirate.nombre - neuf.nombre - rupturesInsertion - rejetesRemise - prixBarreGonfles - rejetesEnseigne - rejetesMemoire;
  const { reportesPlafond, reportesDisjoncteur } = budgetRun.bilan;
  const reportes = reportesPlafond + reportesDisjoncteur;
  noter(budgetRun.lignes(source));
  const images = effets?.bilanImages ? effets.bilanImages() : { traitees: 0, petites: 0, refus: {}, echecs: {} };
  journal(`🖼️  Images : ${images.traitees} traitée(s) dont ${rattrapees} rattrapée(s), ${images.petites} petite(s) | refus ${JSON.stringify(images.refus)} | échecs ${JSON.stringify(images.echecs)}`);
  const ligneImages = ligneResumeImages(source, rattrapees, images);
  // Mode API : la ligne dépend des résultats que seule la collecte connaît ; sa place dans l'ordre est réservée (null).
  if (ligneImages) noter({ [`images-${source}`]: ligneImages });
  else if (effets?.images) noter({ [`images-${source}`]: null });
  let ecartesNouveaux = ecartes.lignes;
  try {
    ecartesNouveaux = await retirerDejaEnBase(client, ecartes.lignes, { enseigneId: enseigneTrace, fiches, empreintesInserees });
    const ecriture = await enregistrerEcartes(client, ecartesNouveaux, { purger: purgerEcartes });
    if (ecriture.statut === "absente") {
      noter({
        [`ecartes-absente-${source}`]: `⚠️ Journal des écartés : table pipeline_ecartes absente (migration 0048 non appliquée), ${ecartesNouveaux.length} écarté(s) de ${source} non enregistré(s). Deals insérés normalement.`,
      });
    } else {
      if (ecriture.motifsInconnus > 0) {
        noter({
          [`ecartes-motif-${source}`]: `⚠️ Journal des écartés : ${ecriture.motifsInconnus} écarté(s) de ${source} non enregistré(s), motif « non_neuf » ou « produit_pirate » inconnu de la base (migration 0055 non appliquée). Deals insérés normalement.`,
        });
      }
      journal(`🗑️  Journal des écartés : ${ecriture.ecrits} écrit(s), ${ecriture.purges} ligne(s) de plus de 30 jours purgée(s).`);
    }
  } catch (err) {
    if (erreursBloquantes) throw err;
    noter({ [`ecartes-echec-${source}`]: `⚠️ Journal des écartés (${source}) non écrit : ${err.message}`.slice(0, 300) });
  }
  noter({ [`ecartes-${source}`]: ligneResumeEcartes(source, ecartesNouveaux) });

  const cause = classifierCause({ retenus, inseres: inseres + reactives + reportes, partielCrawlDelay: trace.partielCrawlDelay });
  await enregistrerRun(client, {
    source,
    runId,
    uneSeuleLigneParRunEtSource,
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
  journal(`👁️  Passage : ${relevesEnCours.length} relevé(s), ${idsVus.length} deal(s) revu(s) (vu_le mis à jour).`);

  const bilan = {
    source,
    cause,
    crawlDelayS: trace.crawlDelayS,
    extraits,
    retenus,
    inseres,
    doublons,
    reportesPlafond,
    reportesDisjoncteur,
    autre: inseresAutre.length,
    ignoresDateFinPassee: ignoresDateFin,
    exclusContenu: exclusion.nombre,
    ...(pirate.nombre > 0 ? { pirates: pirate.nombre } : {}),
    ...(neuf.nombre > 0 ? { nonNeufs: neuf.nombre } : {}),
    ruptureInsertion: rupturesInsertion,
    prixBarreGonfle: prixBarreGonfles,
    bloquesRejetAdmin: rejetesMemoire,
    rejetsDoublon,
    reactives,
    misAJour: reconciliation.misAJour,
    expiresPrix: reconciliation.expires,
    expirationsBloquees: reconciliation.expirationsBloquees,
    imagesRattrapees: rattrapees,
    imagesPetites: images.petites,
    imagesRefus: images.refus,
    imagesEchecs: images.echecs,
  };
  journal(`RESUME_JSON=${JSON.stringify(bilan)}`);
  if (remisesNonMesurables > 0) {
    journal(
      `📉 ${remisesNonMesurables} deal(s) insérable(s) sans remise mesurable (prix barré absent) — ` +
        `le seuil ne s'y applique pas, ils ne sont pas silencieusement écartés.`
    );
  }
  if (descriptionsObtenues + descriptionsEchouees > 0) {
    journal(`📄 Fiches produit : ${descriptionsObtenues} description(s) extraite(s) | ${descriptionsEchouees} échec(s) (description restée null)`);
  }
  journal(`→ Les deals sont en statut '${STATUT_AUTO}' : valide-les dans ton admin.`);

  return {
    bilan,
    budgetPris: budgetRun.pris?.() ?? 0,
    enseigne: normaliser(trace.enseigne),
    offresBloquees: reconciliation.bloquees,
    imagesAttendues: effets?.images ? [...effets.images.values()] : [],
    descriptionsAttendues: effets?.descriptions ? [...effets.descriptions.values()] : [],
  };
}
