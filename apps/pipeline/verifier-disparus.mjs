// ============================================================
// FIDWASTAFID — Expiration des deals disparus chez l'enseigne (lot SEO-2f)
// Usage : node verifier-disparus.mjs [--dry-run]
//
// Job séparé, après la collecte (SRC-6) : sa propre limite de temps, les sites lus en parallèle, jamais plus d'une
// requête par seconde sur un même site, une part de lecture par source. Une source coupée (SOURCES_COUPEES) n'est pas lue.
//
// Règles et requêtes : _lib/verifierDisparus.mjs. --dry-run : vraies requêtes
// HTTP, transaction en LECTURE SEULE, aucune écriture, toutes les décisions
// en sortie (JSON), aucune alerte.
//
// Aucun repli silencieux : une erreur annule la transaction et sort en code 1 ;
// une alerte Discord qui ne part pas sort en code 1 (les écritures restent).
//
// Prérequis : DATABASE_URL ; DISCORD_ALERTE_WEBHOOK hors --dry-run.
// ============================================================

import { noterResume } from "./_lib/resumeRun.mjs";
import { analyserIncidents, ligneIncidents, lireSourcesAttendues } from "./_lib/messageFinRun.mjs";
import { lireIncidents } from "./robots.mjs";
import { enregistrerReleves, ligneQualite } from "./_lib/produits.mjs";
import {
  appliquer,
  chargerCandidats,
  creerOuvreur,
  envoyerAlerte,
  evaluer,
  lignesNonLues,
  messageAlerte,
  messageReportees,
  relevesVerification,
} from "./_lib/verifierDisparus.mjs";
import { demarrer } from "./_lib/acces.mjs";
import { appliquerVerifications, lireCandidats } from "./_lib/collecteApi.mjs";

const aBlanc = process.argv.includes("--dry-run");

const acces = demarrer();
acces.exigerBase();

/** Ce qui doit se voir hors du journal : le message de fin de run est déjà parti, tout va dans l'alerte de ce job. */
const notes = [];
const noter = (cle, texte) => {
  noterResume({ [cle]: texte.slice(0, 300) });
  notes.push(texte.slice(0, 300));
};
const incidentsAvant = process.env.RUNNER_TEMP ? lireIncidents(process.env.RUNNER_TEMP).length : 0;
/** Au plus par envoi à l'API (verificationsSchema). */
const LOT_API = 300;
/** Envois refusés ou sans réponse d'affilée au-delà desquels on n'insiste plus : l'API est en panne, pas une source. */
const ECHECS_API_MAX = 3;

/** Enseignes qu'aucune lecture n'atteint depuis 21 jours : en tête du message, jamais coupées par sa limite. */
let nonLues = [];

/** Un seul message : expirations anormales, reports, incidents du robot. Rien à dire : rien d'envoyé. */
async function alerter(sources) {
  const incidents = process.env.RUNNER_TEMP ? lireIncidents(process.env.RUNNER_TEMP).slice(incidentsAvant) : [];
  const lignes = [...notes, ligneIncidents(analyserIncidents(incidents))].filter(Boolean);
  const alerte = messageAlerte(sources);
  if (!alerte && lignes.length === 0 && nonLues.length === 0) return;
  const message = [...nonLues, alerte ?? "⚠️ fidwastafid — vérification des deals disparus", ...lignes].join("\n").slice(0, 2000);
  await envoyerAlerte(message, process.env.DISCORD_ALERTE_WEBHOOK);
}

let client = null;
let code = 0;
try {
  let selection;
  if (acces.mode === "api") selection = await lireCandidats(acces.api());
  else {
    client = await acces.ouvrirBase();
    // Lecture close avant les requêtes HTTP : aucune transaction ouverte pendant
    // plusieurs minutes.
    await client.query("begin read only");
    selection = await chargerCandidats(client);
    await client.query("commit");
  }
  const coupees = new Set(lireSourcesAttendues(process.env.SOURCES_COUPEES));
  if (coupees.size > 0) {
    const avant = selection.candidats.length;
    selection.candidats = selection.candidats.filter((d) => !coupees.has(d.source));
    console.log(`::warning::source(s) coupée(s) par SOURCES_COUPEES : ${[...coupees].join(", ")}, ${avant - selection.candidats.length} offre(s) non vérifiée(s).`);
  }
  console.log(`🔎 ${selection.candidats.length} candidat(s) sur ${selection.totalCandidats}${aBlanc ? " — à blanc" : ""}.`);

  const { verifications, sources, horsBudget } = await evaluer(selection, { ouvrirUrl: creerOuvreur() });
  const reportees = messageReportees({ auDela: selection.auDela, horsBudget });
  if (reportees) {
    if (aBlanc) console.log(reportees);
    else noter("verifications", reportees);
  }
  const nonVerifiables = Object.entries(selection.nonVerifiables ?? {});
  if (nonVerifiables.length > 0) {
    const ligne = `⚠️ Expirations prévues dont la fiche ne peut pas être ouverte, offres conservées : ${nonVerifiables.map(([s, n]) => `${s} ${n}`).join(", ")}.`;
    if (aBlanc) console.log(ligne);
    else noter("bloquees-non-verifiables", ligne);
  }
  nonLues = lignesNonLues({ ...selection, verifications });
  for (const ligne of nonLues) console.log(ligne);
  for (const [nom, s] of Object.entries(sources)) console.log(`   ${nom} : ${JSON.stringify(s)}`);

  if (aBlanc) {
    const decisions = verifications.map(({ deal, reponse: { texte: _texte, ...reponse }, offre, decision }) => ({
      source: deal.source,
      publicId: deal.public_id,
      titre: deal.titre,
      age: Math.round(deal.age * 10) / 10,
      url: deal.lien,
      prix: deal.prix,
      prixNormal: Number(deal.prix_normal),
      ...reponse,
      offre,
      decision,
    }));
    console.log(`DECISIONS_JSON=${JSON.stringify(decisions)}`);
  } else if (acces.mode === "api") {
    // Le texte des pages visitées ne part jamais (allegerVerifications) ; les relevés de prix sont écrits côté serveur.
    // Par source, puis par lots : un envoi refusé n'emporte pas les autres sources, et fait échouer le job à la fin.
    const total = { expirations: 0, misesAJour: 0, revus: 0, tracees: 0 };
    let echecs = 0;
    for (const source of Object.keys(sources)) {
      if (echecs >= ECHECS_API_MAX) {
        noter("verification-api", `❌ Vérification des disparus : ${echecs} envois en échec d'affilée, sources suivantes non envoyées à partir de ${source}. Les offres restent en ligne.`);
        break;
      }
      const lot = verifications.filter((v) => v.deal.source === source);
      for (let i = 0; i < lot.length; i += LOT_API) {
        try {
          const r = await appliquerVerifications(acces.api(), lot.slice(i, i + LOT_API));
          for (const cle of ["expirations", "misesAJour", "revus"]) total[cle] += r[cle];
          total.tracees += r.verifications;
          echecs = 0;
          for (const [s, bilan] of Object.entries(r.releves ?? {})) console.log(ligneQualite(`${s}, vérification`, bilan));
          for (const raison of Object.values(r.releves_en_echec ?? {})) noter(`releves-verification-${source}`, `⚠️ Relevés de prix de la vérification non écrits : ${raison}`);
        } catch (err) {
          console.error(`❌ ${source} : décisions non appliquées : ${err.message}`);
          noter(`verification-${source}`, `❌ Vérification des disparus, ${source} : décisions non appliquées (${err.message})`);
          code = 1;
          echecs++;
          break; // la suite de cette source attend le prochain run
        }
      }
    }
    console.log(`✅ ${total.expirations} deal(s) expiré(s), ${total.misesAJour} prix mis à jour, ${total.revus} revu(s), ${total.tracees} vérification(s) tracée(s).`);
    await alerter(sources);
  } else {
    await client.query("begin");
    const { expirations, misesAJour, revus } = await appliquer(client, verifications);
    await client.query("commit");
    console.log(`✅ ${expirations} deal(s) expiré(s), ${misesAJour} prix mis à jour, ${revus} revu(s), ${verifications.length} vérification(s) tracée(s).`);
    // Historique des prix (lot SEO-5a) : les offres lues, jamais bloquant.
    try {
      for (const [source, lot] of relevesVerification(verifications)) {
        const { bilan } = await enregistrerReleves(client, { source, enseigneId: lot.enseigneId, releves: lot.releves, sourceReleve: "verification" });
        console.log(ligneQualite(`${source}, vérification`, bilan));
      }
    } catch (err) {
      noter("releves-verification", `⚠️ Relevés de prix de la vérification non écrits : ${err.message}`);
    }
    await alerter(sources);
  }
} catch (err) {
  await client?.query("rollback").catch(() => {});
  console.error("❌ Échec :", err.message);
  code = 1;
} finally {
  await client?.end();
}
process.exit(code);
