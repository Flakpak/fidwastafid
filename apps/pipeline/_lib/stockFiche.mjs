// ============================================================
// FIDWASTAFID — Stock lu sur la fiche avant l'insertion (CONTRAT-V1 §3, 65ᵉ amendement)
//
// Pour les sources dont la liste ne donne pas un stock fiable (Decathlon : liste muette ; Le Mobilier : 24 cartes
// sur 290 seulement). Lit les fiches des meilleures remises, puis d'une tranche des suivantes qui change chaque
// jour, pour que tout le catalogue finisse par passer sans relire toujours les mêmes.
//
// Une offre dont la fiche n'a pas été lue n'est JAMAIS proposée à l'insertion, ni comptée comme « revue » : au
// bout de trois jours, la vérification des disparus ouvre sa fiche et lit le stock.
// ============================================================

import { evaluerRemise } from "../remise.mjs";
import { FICHES_PAR_RUN } from "./sourcesSrc6.mjs";
import { memePrix } from "./lecteursProduit.mjs";
import { DISPARUE } from "../robots.mjs";
import { termeExclu } from "@fidwastafid/schemas";
import { termeNonNeuf } from "./produitNeuf.mjs";
import { termePirate } from "./produitPirate.mjs";

/** Fiches illisibles d'affilée au-delà desquelles la lecture s'arrête : la page a sans doute changé. */
export const ECHECS_DE_SUITE_MAX = 5;

/** Prix barré encore inconnu (variantes lues sur la fiche) : après les remises connues. */
const taux = (d) => (d.prix_normal > 0 ? 1 - d.prix_promo / d.prix_normal : 0);
const JOUR_MS = 86_400_000;

/**
 * Une seule offre par modèle (`cle(deal)`) : en stock d'abord, puis la plus forte remise, puis l'ordre du lien pour un
 * choix stable d'un jour à l'autre. L'ordre de la liste est conservé.
 */
export function unParModele(deals, cle) {
  const garde = new Map();
  // Le coloris déjà en ligne garde sa place : jamais deux fiches pour un modèle, d'un jour à l'autre.
  const mieux = (a, b) => Number(b.deja_en_ligne === true) - Number(a.deja_en_ligne === true) || Number(b.disponible !== false) - Number(a.disponible !== false) || taux(b) - taux(a) || a.lien.localeCompare(b.lien);
  for (const d of deals) {
    const k = cle(d);
    const actuel = garde.get(k);
    if (!actuel || mieux(actuel, d) > 0) garde.set(k, d);
  }
  return deals.filter((d) => garde.get(cle(d)) === d);
}

/** Fiches à lire aujourd'hui : les `meilleures` remises, puis `rotation` autres, décalées d'une tranche par jour. */
export function choisirFiches(deals, { meilleures, rotation, jour }) {
  const tries = [...deals].sort((a, b) => taux(b) - taux(a) || a.lien.localeCompare(b.lien));
  const reste = tries.slice(meilleures);
  const tranches = Math.max(1, Math.ceil(reste.length / Math.max(1, rotation)));
  const debut = (jour % tranches) * rotation;
  return [...tries.slice(0, meilleures), ...reste.slice(debut, debut + rotation)];
}

/**
 * @param {object[]} deals offres de la liste ; celles dont `disponible` est déjà connu ne sont pas relues.
 * @param {{ lire: (url: string, accept: string) => Promise<string>, lireFiche: (html: string, lien: string) => object | null,
 *   budget: { epuise: () => boolean }, enLigne?: Map<string, number> | null, modele?: (lien: string) => string, maintenant?: number, bornes?: { meilleures: number, rotation: number }, journaliser?: (l: string) => void }} p
 */
export async function confirmerStock(deals, { lire, lireFiche, budget, enLigne = null, modele = (lien) => lien, maintenant = Date.now(), bornes = FICHES_PAR_RUN, journaliser = console.log }) {
  const bilan = { dejaEnLigne: 0, lues: 0, enStock: 0, epuisees: 0, disparues: 0, prixDifferent: 0, illisibles: 0, nonLues: 0, partiel: false, interrompu: false, sansRemise: 0 };
  const connus = deals.filter((d) => typeof d.disponible === "boolean");
  // Seules les offres que l'insertion pourrait garder méritent une requête ; les autres restent, sans stock, pour être
  // écartées et journalisées avec leur vrai motif (remise, contenu, non neuf).
  const candidats = [];
  const ecartees = [];
  // Déjà en ligne au même prix : la vérification quotidienne relit ces fiches, le collecteur garde son temps pour les
  // nouvelles. Elles restent dans l'archive (comptées en doublon), jamais « revues ». Prix changé : lues en premier.
  const prixChanges = [];
  const modelesEnLigne = new Set([...(enLigne?.keys() ?? [])].map(modele));
  for (const d of deals.filter((x) => typeof x.disponible !== "boolean")) {
    // 69ᵉ amendement : prix par variante, inconnus avant la fiche ; la remise se juge après.
    const garde =
      (d.a_variantes === true || evaluerRemise(d.prix_promo, d.prix_normal, d.categorie).retenu) &&
      !termeExclu(d.titre, d.rayon, d.categorie) &&
      !termePirate({ textes: [d.titre, d.rayon], categorie: d.categorie }) &&
      !termeNonNeuf({ textes: [d.titre, d.rayon], categorie: d.categorie });
    if (!garde) ecartees.push(d);
    else if (enLigne?.has(d.lien)) {
      if (memePrix(enLigne.get(d.lien), d.prix_promo)) {
        connus.push({ ...d, deja_en_ligne: true });
        bilan.dejaEnLigne++;
      } else prixChanges.push(d);
    } else if (modelesEnLigne.has(modele(d.lien))) bilan.dejaEnLigne++; // autre coloris d'un modèle déjà en ligne
    else candidats.push(d);
  }
  const aLire = [...prixChanges, ...choisirFiches(candidats, { ...bornes, jour: Math.floor(maintenant / JOUR_MS) })];
  const confirmes = [];
  let deSuite = 0;
  for (const d of aLire) {
    if (budget.epuise()) {
      bilan.partiel = true;
      break;
    }
    let html;
    try {
      html = await lire(d.lien, "text/html,application/xhtml+xml", DISPARUE);
      bilan.lues++;
    } catch (err) {
      bilan.lues++;
      if (/HTTP (?:404|410)\b/.test(err.message)) {
        bilan.disparues++;
        continue;
      }
      // Refus, blocage, panne : arrêt de la lecture de ce site, ce qui est déjà lu est gardé.
      journaliser(`   ::warning::fiche en échec (${err.message}) — arrêt de la lecture des fiches.`);
      bilan.interrompu = true;
      break;
    }
    const offre = lireFiche(html, d.lien, d.categorie);
    if (!offre || (offre.disponible && !(offre.prix > 0))) {
      bilan.illisibles++;
      if (++deSuite >= ECHECS_DE_SUITE_MAX) {
        journaliser(`   ::warning::${ECHECS_DE_SUITE_MAX} fiches illisibles de suite — arrêt de la lecture des fiches.`);
        bilan.interrompu = true;
        break;
      }
      continue;
    }
    deSuite = 0;
    if (!offre.disponible) {
      bilan.epuisees++;
      confirmes.push({ ...d, disponible: false }); // écarté à l'insertion, motif « epuise »
      continue;
    }
    if (d.a_variantes === true) {
      if (!offre.variante) {
        bilan.sansRemise++; // aucune dimension en stock n'est remisée
        continue;
      }
      bilan.enStock++;
      confirmes.push({ ...d, titre: `${d.titre} – ${offre.variante.libelle}`, lien: offre.variante.lien, prix_promo: offre.prix, prix_normal: offre.barre, disponible: true, photo_url: offre.photo ?? d.photo_url ?? null, ...(offre.dateFin === undefined ? {} : { date_fin: offre.dateFin }) });
      continue;
    }
    const barreIdentique = offre.barre === undefined || (offre.barre !== null && memePrix(offre.barre, d.prix_normal));
    if (!memePrix(offre.prix, d.prix_promo) || !barreIdentique) {
      bilan.prixDifferent++; // jamais de prix deviné : la liste et la fiche se contredisent
      continue;
    }
    bilan.enStock++;
    if (offre.ecartDate) journaliser(`   ::warning::date de fin contradictoire (${offre.ecartDate}), la plus proche est gardée : ${d.lien}`);
    confirmes.push({ ...d, disponible: true, photo_url: offre.photo ?? d.photo_url ?? null, ...(offre.etatAffiche ? { etat_affiche: offre.etatAffiche } : {}), ...(offre.dateFin === undefined ? {} : { date_fin: offre.dateFin }) });
  }
  bilan.nonLues = prixChanges.length + candidats.length - bilan.lues;
  return { deals: [...connus, ...confirmes, ...ecartees], bilan };
}
