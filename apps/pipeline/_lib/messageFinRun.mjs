// ============================================================
// FIDWASTAFID — Message Discord unique de fin de run (lot CONF-1, 50ᵉ amendement)
//
// Un seul message par run, toujours envoyé : « run complet / partiel / échoué »,
// une ligne par source attendue, domaines injoignables et URL refusées en
// nombres exacts, sources sans insertion, étapes aval en échec, lien du run.
// Coupure propre sous la limite de Discord (« … et N autres »).
//
// Fonctions pures : les entrées (lignes pipeline_runs du run, incidents du
// robot, résumé du run, résultats des étapes) sont lues par signaler-fin-run.mjs.
// ============================================================

export const LIMITE_DISCORD = 2000;

/**
 * Sépare du résumé les ouvertures et fermetures d'édition (clés « edition-… », amendement 63) : elles partent dans
 * leur propre message, car le résumé est le dernier bloc du message de fin de run, le premier coupé à 2 000 caractères.
 */
// (les alertes de l'accueil des enseignes, amendement 75, sont regroupées : une ligne par libellé, jamais coupée)
const grouper = (lignes) => {
  const messages = [];
  for (const l of lignes.map((x) => x.slice(0, LIMITE_DISCORD))) {
    if (messages.length && messages.at(-1).length + 1 + l.length <= LIMITE_DISCORD) messages[messages.length - 1] += `\n${l}`;
    else messages.push(l);
  }
  return messages;
};
export function separerEditions(resume) {
  const editions = [];
  const accueils = [];
  const reste = [];
  for (const [cle, texte] of Object.entries(resume)) (cle.startsWith("edition-accueil-") ? accueils : cle.startsWith("edition-") ? editions : reste).push(texte);
  return { editions: [...editions.map((t) => t.slice(0, LIMITE_DISCORD)), ...grouper(accueils.flatMap((t) => t.split("\n")))], reste };
}

/** Étapes du workflow de chaque source attendue : [scraping, insertion] (ids dans son job). */
export const ETAPES_SOURCES = {
  "bringo-casablanca": ["scraping", "insertion"],
  inwi: ["scraping_inwi", "insertion_inwi"],
  universparadiscount: ["scraping_upd", "insertion_upd"],
  kiabi: ["scraping_kiabi", "insertion_kiabi"],
  carrefour: ["scraping_carrefour", "insertion_carrefour"],
  "ab-maroc": ["scraping_abmaroc", "insertion_abmaroc"],
  aswakassalam: ["scraping_aswak", "insertion_aswak"],
  biougnach: ["scraping_biougnach", "insertion_biougnach"],
  guzelhome: ["scraping_guzelhome", "insertion_guzelhome"],
  monjouet: ["scraping_monjouet", "insertion_monjouet"],
  vincicosmetique: ["scraping_vincicosmetique", "insertion_vincicosmetique"],
  mobilia: ["scraping_mobilia", "insertion_mobilia"],
  "ambiance-design": ["scraping_ambiance_design", "insertion_ambiance_design"],
  lematelas: ["scraping_lematelas", "insertion_lematelas"],
  diamantine: ["scraping_diamantine", "insertion_diamantine"],
  "yves-rocher": ["scraping_yves_rocher", "insertion_yves_rocher"],
  excellence: ["scraping_excellence", "insertion_excellence"],
  electrobousfiha: ["scraping_electrobousfiha", "insertion_electrobousfiha"],
  decathlon: ["scraping_decathlon", "insertion_decathlon"],
  istyle: ["scraping_istyle", "insertion_istyle"],
  playstore: ["scraping_playstore", "insertion_playstore"],
  lemobilier: ["scraping_lemobilier", "insertion_lemobilier"],
  mojaa: ["scraping_mojaa", "insertion_mojaa"],
  delonghi: ["scraping_delonghi", "insertion_delonghi"],
  puma: ["scraping_puma", "insertion_puma"],
  dolidol: ["scraping_dolidol", "insertion_dolidol"],
  "king-jouet": ["scraping_king_jouet", "insertion_king_jouet"],
  gobebe: ["scraping_gobebe", "insertion_gobebe"],
  skechers: ["scraping_skechers", "insertion_skechers"],
};

/** Jobs de collecte et sources des jobs à part ; toutes les autres sources sont dans « pipeline ». */
export const JOB_PRINCIPAL = "pipeline";
export const SOURCES_AUTRE_JOB = {
  "nouvelles-enseignes": ["delonghi", "puma", "dolidol", "king-jouet", "gobebe"],
  skechers: ["skechers"],
};
export const JOBS_COLLECTE = [JOB_PRINCIPAL, ...Object.keys(SOURCES_AUTRE_JOB)];
/** Relecture des sources muettes, seulement s'il y en a (77ᵉ amendement). */
export const JOBS_RATTRAPAGE = ["rattrapage", "second-rattrapage"];
export const jobDeSource = (source) => Object.keys(SOURCES_AUTRE_JOB).find((j) => SOURCES_AUTRE_JOB[j].includes(source)) ?? JOB_PRINCIPAL;

/** Étapes aval : exécutées quel que soit le résultat des sources (50ᵉ amendement). */
export const ETAPES_AVAL = {
  publication: "publication automatique",
  expiration_auto_draft: "expiration des auto_draft",
  revalidation: "revalidation Next.js",
};

/** Fragment de nom d'hôte propre à chaque source, pour rattacher un refus à sa source. */
export const HOTES_SOURCES = {
  "bringo-casablanca": "bringo.ma",
  inwi: "inwi.ma",
  universparadiscount: "universparadiscount.ma",
  kiabi: "kiabi.ma",
  carrefour: "carrefour.ma",
  "ab-maroc": "ab-maroc.com",
  aswakassalam: "aswakassalam.com",
  biougnach: "biougnach.ma",
  guzelhome: "guzelhome.ma",
  monjouet: "monjouet.ma",
  vincicosmetique: "vincicosmetique.ma",
  mobilia: "mobilia.ma",
  "ambiance-design": "ambiance-design.ma",
  lematelas: "lematelas.com",
  diamantine: "diamantine.com",
  "yves-rocher": "yves-rocher.ma",
  excellence: "excellence.ma",
  electrobousfiha: "electrobousfiha.com",
  decathlon: "decathlon.ma",
  istyle: "istyle.ma",
  playstore: "playstore.ma",
  lemobilier: "lemobilier.ma",
  mojaa: "mojaa.com",
  delonghi: "delonghi.ma",
  puma: "puma.com",
  dolidol: "dolidol.ma",
  "king-jouet": "king-jouet.ma",
  gobebe: "gobebe.ma",
  skechers: "skechers.ma",
};

const LIBELLES_CAUSE = {
  ok: "ok",
  deja_en_base: "déjà en base",
  rien_retenu: "rien retenu",
  injoignable: "injoignable",
  partiel_crawl_delay: "partiel (Crawl-delay)",
  coupee: "coupée par l'interrupteur",
};

/** Incidents du robot en une ligne, ou null (vérification des disparus : job séparé, après le message de fin de run). */
export function ligneIncidents({ domaines, urlsRefusees, suspendus, sansSignature, refus = new Map(), secondes = new Map() }) {
  const parties = [
    domaines.size ? `domaines injoignables : ${[...domaines].map(([h, c]) => `${h} (${c})`).join(", ")}` : null,
    urlsRefusees.length ? `URL refusées par robots.txt : ${urlsRefusees.length}` : null,
    suspendus ? `domaines suspendus : ${suspendus}` : null,
    refus.size ? `cause des refus : ${[...refus].map(([h, r]) => `${h} (${r.resume})`).join(", ")}` : null,
    secondes.size ? `répondu à la seconde tentative : ${[...secondes.keys()].join(", ")}` : null,
    sansSignature ? `signature impossible (Web Bot Auth), aucune requête envoyée : ${sansSignature} étape(s)` : null,
  ].filter(Boolean);
  return parties.length ? `🤖 ${parties.join(" · ")}` : null;
}

/** Liste de SOURCES_ATTENDUES (séparée par virgules et espaces). */
export function lireSourcesAttendues(texte) {
  return String(texte ?? "")
    .split(/[\s,]+/)
    .filter(Boolean);
}

const hoteDe = (texte) => {
  const m = String(texte).match(/https?:\/\/([^/\s)]+)/);
  return m ? m[1].toLowerCase() : null;
};

/**
 * Domaines et URL des incidents du robot, en nombres exacts.
 * Un domaine à robots.txt injoignable compte une fois (l'incident « injoignable » est écrit au
 * téléchargement ; le même domaine vu par plusieurs processus n'est pas recompté).
 */
export function analyserIncidents(incidents = []) {
  const domaines = new Map(); // hôte → cause
  const refus = [];
  let suspendus = 0;
  let sansSignature = 0;
  const causes = new Map(); // hôte → { resume, arret, nature } (76ᵉ amendement) : un arrêt l'emporte sur une page isolée
  const secondes = new Map(); // hôte → cause de la première tentative
  const degradees = new Map(); // source → motif
  for (const i of incidents) {
    if (i.type === "injoignable") {
      const hote = hoteDe(i.detail) ?? i.detail;
      const cause = (String(i.detail).match(/\(([^)]*)\)\s*$/) ?? [])[1] ?? "cause inconnue";
      if (!domaines.has(hote)) domaines.set(hote, cause);
    } else if (i.type === "refus") {
      refus.push(i.detail);
    } else if (i.type === "blocage") {
      suspendus++;
    } else if (i.type === "signature") {
      sansSignature++;
    } else if (i.type === "cause") {
      const hote = hoteDe(i.constat.adresse) ?? i.constat.adresse;
      if (!causes.has(hote) || (i.constat.arret && !causes.get(hote).arret)) causes.set(hote, i.constat);
    } else if (i.type === "seconde_tentative") {
      secondes.set(hoteDe(i.detail) ?? i.detail, i.detail);
    } else if (i.type === "degradee") {
      degradees.set(i.source, i.detail);
    }
  }
  const urlsRefusees = [...new Set(refus)];
  return { domaines, urlsRefusees, suspendus, sansSignature, refus: causes, secondes, degradees };
}

/** Refus à dire pour une source : celui qui l'arrête s'il existe, sinon le premier d'une page. */
const refusDe = (refus, fragment) => {
  const siens = fragment ? [...refus].filter(([h]) => h.endsWith(fragment)).map(([hote, r]) => ({ hote, ...r })) : [];
  return siens.find((r) => r.arret) ?? siens[0] ?? null;
};

/** Sites arrêtés qui ne sont l'hôte d'aucune source (photos) : leur cause est dite à part. */
export function lignesAutresRefus({ refus = new Map() }) {
  const connus = Object.values(HOTES_SOURCES);
  const autres = [...refus].filter(([h, r]) => r.arret && !connus.some((f) => h.endsWith(f)));
  return autres.length ? [`Autres sites arrêtés : ${autres.map(([h, r]) => `${h} (${r.resume})`).join(", ")}`] : [];
}

/** Pourquoi une source n'a laissé aucune ligne, vu de son job ; null si le job ne l'explique pas. */
function raisonJob(bilan) {
  if (!bilan) return null;
  if (bilan.resultat === "cancelled") return `job ${bilan.job} annulé ou coupé avant la fin`;
  if (bilan.resultat === "skipped") return `job ${bilan.job} non exécuté`;
  if (bilan.resultat === "failure") return `job ${bilan.job} en échec`;
  return bilan.lisible ? null : `état du job ${bilan.job} illisible`;
}

/**
 * Résultat de chaque source attendue.
 * @param {{ attendues: string[], lignes: Array<{ source: string, cause: string, extraits?: number, retenus?: number, inseres?: number, interrompu?: boolean | null }>,
 *   etapes?: Record<string, { outcome?: string }>, incidents?: ReturnType<typeof analyserIncidents>,
 *   bilans?: ReturnType<typeof import("./bilansJobs.mjs").lireBilans> }} entree `bilans` : pour dire pourquoi une source n'a pas de ligne.
 * `rattrapage` : sources muettes de la collecte et ce qu'a donné leur relecture (_lib/rattrapage.mjs, 77ᵉ amendement).
 * @returns {Array<{ source: string, statut: "ok" | "degrade" | "echec", cause: string | null, inseres: number, refus: number, detail: string, sansFiche?: boolean }>}
 */
export function evaluerSources({ attendues, lignes, etapes = {}, incidents = analyserIncidents([]), bilans = [], rattrapage = new Map() }) {
  return attendues.map((source) => {
    // Plusieurs lignes pour une source (étape rejouée) : la dernière du run.
    const ligne = [...lignes].reverse().find((l) => l.source === source);
    const fragment = HOTES_SOURCES[source];
    const refus = fragment ? incidents.urlsRefusees.filter((u) => (hoteDe(u) ?? "").endsWith(fragment)).length : 0;
    const hote = fragment ? [...incidents.domaines.keys()].find((h) => h.endsWith(fragment)) : undefined;
    // La cause lue dans la réponse (76ᵉ amendement) remplace le simple code du robots.txt.
    const constat = refusDe(incidents.refus ?? new Map(), fragment);
    const causeDomaine = constat
      ? `${constat.nature} de ${constat.hote} : ${constat.resume}`
      : hote
        ? `robots.txt de ${hote} : ${incidents.domaines.get(hote)}`
        : null;
    const relue = rattrapage.get(source)?.texte ?? null;
    const seconde = fragment && [...(incidents.secondes ?? new Map()).keys()].some((h) => h.endsWith(fragment)) ? "répondu à la seconde tentative" : null;
    const sansFiche = incidents.degradees?.get(source) ?? null;

    // Échec mis de côté par la collecte et pas encore enregistré : la source est muette, l'étape n'est pas en cause.
    if (!ligne && relue && !rattrapage.get(source).rattrapee) {
      return { source, statut: "echec", cause: "injoignable", inseres: 0, refus, detail: [relue, causeDomaine].filter(Boolean).join(" — ") };
    }
    if (!ligne) {
      const [scraping, insertion] = ETAPES_SOURCES[source] ?? [];
      const sortie = (id) => etapes[id]?.outcome;
      const etape =
        sortie(insertion) === "failure"
          ? "étape d'insertion en échec"
          : sortie(scraping) === "failure"
            ? "étape de collecte en échec"
            : sortie(scraping) === "skipped"
              ? "étape de collecte non exécutée"
              : [sortie(scraping), sortie(insertion)].includes("cancelled")
                ? "étape coupée avant la fin"
                : (raisonJob(bilans.find((b) => b.job === jobDeSource(source))) ?? "aucune ligne pipeline_runs");
      return { source, statut: "echec", cause: null, inseres: 0, refus, detail: [relue ?? etape, causeDomaine].filter(Boolean).join(" — ") };
    }
    const cause = ligne.cause;
    const inseres = ligne.inseres ?? 0;
    if (cause === "injoignable") {
      return { source, statut: "echec", cause, inseres, refus, detail: [relue ?? "injoignable", causeDomaine].filter(Boolean).join(" — ") };
    }
    const libelle = LIBELLES_CAUSE[cause] ?? cause;
    if (sansFiche) {
      return { source, statut: "degrade", cause, inseres, refus, sansFiche: true, detail: [sansFiche, causeDomaine, seconde, relue].filter(Boolean).join(" — ") };
    }
    if (ligne.interrompu === true || constat?.arret) {
      return { source, statut: "degrade", cause, inseres, refus, detail: [`${libelle}, parcours interrompu`, causeDomaine, seconde, relue].filter(Boolean).join(" — ") };
    }
    return { source, statut: "ok", cause, inseres, refus, detail: [libelle, seconde, relue].filter(Boolean).join(", ") };
  });
}

/** Collectée : ni en échec, ni arrêtée avant d'avoir lu une seule fiche. */
const collectee = (s) => s.statut !== "echec" && !s.sansFiche;

/** « complet » : tout est passé ; « échoué » : aucune source n'a collecté ; « partiel » : le reste. */
export function statutRun(sources, etapesAvalEnEchec = []) {
  const reussies = sources.filter(collectee).length;
  if (sources.length === 0 || reussies === 0) return "échoué";
  if (sources.every((s) => s.statut === "ok") && etapesAvalEnEchec.length === 0) return "complet";
  return "partiel";
}

/** Étapes aval dont le résultat n'est ni « success » ni « skipped » par choix : libellés des échecs. */
export function etapesAvalEnEchec(etapes = {}) {
  return Object.entries({ cle_robot: "contrôle de la clé du robot", ...ETAPES_AVAL })
    .filter(([id]) => ["failure", "cancelled"].includes(etapes[id]?.outcome))
    .map(([, libelle]) => libelle);
}

const ENTETES = {
  complet: "✅ fidwastafid — run COMPLET",
  partiel: "⚠️ fidwastafid — run PARTIEL",
  échoué: "❌ fidwastafid — run ÉCHOUÉ",
};

/**
 * Message unique de fin de run, ≤ 2 000 caractères.
 * Priorité de conservation : en-tête, lien, bilan chiffré, étapes aval, alertes, sources en échec,
 * offres non publiées faute de photo, puis le reste ; ce qui ne tient pas est remplacé par « … et N autres ».
 */
export function messageFinRun({ jour = "", run = "", sources, incidents, aval = [], jobs = [], alertes = [], photos = [], resume = [], limite = LIMITE_DISCORD, mode = null }) {
  const statut = statutRun(sources, [...aval, ...jobs]);
  const collectees = sources.filter(collectee).length;
  const inseresTotal = sources.reduce((n, s) => n + s.inseres, 0);
  const sansInsertion = sources.filter((s) => s.inseres === 0).map((s) => s.source);

  const entete = `${ENTETES[statut]}${jour ? ` du ${jour}` : ""} : ${collectees}/${sources.length} sources collectées, ${inseresTotal} deal(s) inséré(s)`;
  const tous = [...incidents.domaines].map(([hote, cause]) => `${hote} (${cause})`);
  const domaines = tous.length > 5 ? [...tous.slice(0, 5), `… et ${tous.length - 5} autres`] : tous;
  const bilan = [
    `Domaines injoignables : ${incidents.domaines.size}${domaines.length ? ` — ${domaines.join(", ")}` : ""}`,
    `URL refusées par robots.txt : ${incidents.urlsRefusees.length} · domaines suspendus : ${incidents.suspendus}` +
      (incidents.sansSignature ? ` · signature impossible (Web Bot Auth), aucune requête envoyée : ${incidents.sansSignature} étape(s)` : ""),
  ];
  const lignesSources = (statuts) =>
    sources
      .filter((s) => statuts.includes(s.statut))
      .map((s) => {
        const marque = s.statut === "echec" ? "ÉCHEC" : s.statut === "degrade" ? "dégradée" : "ok";
        const refus = s.refus ? `, ${s.refus} URL refusée(s)` : "";
        return `• ${s.source} : ${marque} — ${s.detail}, ${s.inseres} inséré(s)${refus}`;
      });

  // Blocs dans l'ordre de priorité, chacun coupé ligne par ligne si nécessaire.
  // Le contenu est celui d'avant DATA-3b ; la ligne « mode : base|api » (DATA-3b) s'y ajoute, après le lien du run, SEULEMENT
  // si elle tient sous la limite sans faire sortir une autre ligne : un message plein est identique dans les deux modes.
  const fixes = [entete, run, ...bilan].filter(Boolean);
  // Vingt-neuf sources ne tiennent pas toujours à une ligne chacune : si l'une d'elles devait être coupée, les sources ok
  // passent en forme groupée (nom et nombre inséré), avant les photos, pour qu'aucun résultat ne manque (SRC-8).
  const detaille = composer(fixes, blocsMessage(false), limite);
  const { sortie } = detaille.sourcesOmises ? composer(fixes, blocsMessage(true), limite) : detaille;
  if (mode) {
    const ligneMode = `mode : ${mode}`;
    const position = [entete, run].filter(Boolean).length;
    if (sortie.join("\n").length + 1 + ligneMode.length <= limite) sortie.splice(position, 0, ligneMode);
  }
  return sortie.join("\n").slice(0, limite);

  function blocsMessage(groupe) {
    const photosEtSources = [
      { titre: null, lignes: photos },
      { titre: "Sans insertion :", lignes: !groupe && sansInsertion.length ? [sansInsertion.join(", ")] : [] },
      { titre: "Sources ok :", lignes: groupe ? sourcesGroupees(sources) : lignesSources(["ok"]), sources: true },
    ];
    return [
      { titre: null, lignes: aval.length ? [`Étapes aval en échec : ${aval.join(", ")}`] : [] },
      { titre: null, lignes: jobs.length ? [`Collecte incomplète : ${jobs.join(", ")}`] : [] },
      { titre: null, lignes: alertes },
      { titre: "Sources en échec ou dégradées :", lignes: lignesSources(["echec", "degrade"]), sources: true },
      { titre: null, lignes: lignesAutresRefus(incidents) },
      ...(groupe ? photosEtSources.reverse() : photosEtSources),
      { titre: "Résumé du run :", lignes: resume },
    ].filter((b) => b.lignes.length > 0);
  }
}

/** Sources ok regroupées par résultat : « • déjà en base : inwi 0, kiabi 0 », en lignes courtes. */
function sourcesGroupees(sources) {
  const groupes = new Map();
  for (const s of sources.filter((x) => x.statut === "ok")) {
    const nom = `${s.source} ${s.inseres}${s.refus ? ` (${s.refus} URL refusée(s))` : ""}`;
    groupes.set(s.detail, [...(groupes.get(s.detail) ?? []), nom]);
  }
  const lignes = [];
  for (const [detail, noms] of groupes) {
    const debut = `• ${detail === "ok" ? "insérés" : detail} : `;
    let ligne = debut;
    for (const nom of noms) {
      if (ligne !== debut && ligne.length + 2 + nom.length > 280) {
        lignes.push(ligne);
        ligne = debut;
      }
      ligne += `${ligne === debut ? "" : ", "}${nom}`;
    }
    lignes.push(ligne);
  }
  return lignes;
}

/** Assemble les blocs sous la limite ; ce qui ne tient pas est compté. `sourcesOmises` : au moins une source coupée. */
function composer(fixes, blocs, limite) {
  const sortie = [...fixes];
  let longueur = sortie.join("\n").length;
  let omises = 0;
  let sourcesOmises = false;
  const RESERVE = "… et 99 autres".length + 1;
  for (const bloc of blocs) {
    const lignes = bloc.titre ? [bloc.titre, ...bloc.lignes] : bloc.lignes;
    for (const [i, ligne] of lignes.entries()) {
      const court = ligne.length > 300 ? `${ligne.slice(0, 297)}…` : ligne;
      if (longueur + 1 + court.length + RESERVE <= limite) {
        sortie.push(court);
        longueur += 1 + court.length;
        continue;
      }
      if (bloc.sources) sourcesOmises = true;
      if (bloc.titre && i === 0) {
        omises += lignes.length - 1; // titre non gardé : ses lignes non plus
        break;
      }
      omises++;
    }
  }
  if (omises > 0) sortie.push(`… et ${omises} autres`);
  return { sortie, sourcesOmises };
}
