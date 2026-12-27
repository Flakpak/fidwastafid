"use client";

import { useEffect } from "react";
import {
  AFFICHAGES_MAX,
  contextePage,
  provenanceVisite,
  typeAppareil,
  typePage,
  type PageMesure,
} from "../lib/mesureClics.js";

/**
 * Mesure sans cookie des clics vers les enseignes et des affichages (CLICS-1, amendement 70). N'affiche rien, n'écrit rien dans le
 * navigateur : tout reste dans la mémoire de l'onglet et disparaît avec lui. Le lien de l'enseigne reste direct : le message part à
 * côté, et son échec ne change rien à l'ouverture.
 *
 * Un seul écouteur sur le document : les cartes restent des composants serveur, repérées par des attributs « data- ».
 */

// Lue au premier chargement du site : l'adresse perd ensuite ses codes de campagne au fil des pages.
const VISITE = typeof window === "undefined" ? null : provenanceVisite(document.referrer, window.location.search);

/** Offres déjà comptées pendant la visite (type de page + offre) : une liste retrouvée au retour ne recompte rien. */
const vues = new Set<string>();
let attente: { page: PageMesure; offre: string }[] = [];

function envoyer(quoi: "clics" | "affichages", corps: unknown) {
  try {
    const texte = JSON.stringify(corps);
    if (navigator.sendBeacon?.(`/api/v1/mesures/${quoi}`, new Blob([texte], { type: "application/json" }))) return;
    fetch(`/api/v1/mesures/${quoi}`, { method: "POST", body: texte, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  } catch {
    // La mesure n'empêche jamais rien.
  }
}

function surClic(e: MouseEvent) {
  // « click » : bouton gauche et clavier ; « auxclick » : bouton du milieu (le clic droit n'ouvre pas l'enseigne).
  if (e.type === "auxclick" && e.button !== 1) return;
  const lien = e.target instanceof Element ? e.target.closest<HTMLElement>("a[data-clic]") : null;
  if (!lien) return;
  const carte = lien.closest("[data-offre]");
  const rang = carte ? [...document.querySelectorAll("[data-offre]")].indexOf(carte) + 1 : undefined;
  envoyer("clics", {
    offre: lien.dataset.clicOffre,
    bouton: lien.dataset.clic,
    rang,
    ...contextePage(window.location.pathname, window.location.search),
    ...VISITE,
    appareil: typeAppareil(window.innerWidth, window.matchMedia("(pointer: coarse)").matches),
  });
}

function vider() {
  while (attente.length > 0) {
    envoyer("affichages", { vues: attente.slice(0, AFFICHAGES_MAX) });
    attente = attente.slice(AFFICHAGES_MAX);
  }
}

function compter(offre: string | undefined) {
  if (!offre || document.visibilityState !== "visible") return;
  const page = typePage(window.location.pathname);
  const cle = `${page}|${offre}`;
  if (vues.has(cle)) return;
  vues.add(cle);
  attente.push({ page, offre });
  if (attente.length >= AFFICHAGES_MAX) vider();
}

const offreDe = (e: Element) => (e as HTMLElement).dataset.offre ?? (e as HTMLElement).dataset.offreMini;

/** Fiches ouvertes, et cartes visibles à moitié pendant une seconde. */
function suivreAffichages(): () => void {
  if (!("IntersectionObserver" in window)) return () => {};
  const suivies = new WeakSet<Element>();
  const minuteurs = new Map<Element, number>();
  const observateur = new IntersectionObserver(
    (entrees) => {
      for (const { target, isIntersecting } of entrees) {
        window.clearTimeout(minuteurs.get(target));
        minuteurs.delete(target);
        if (!isIntersecting) continue;
        minuteurs.set(
          target,
          window.setTimeout(() => {
            minuteurs.delete(target);
            compter(offreDe(target));
          }, 1000)
        );
      }
    },
    { threshold: 0.5 }
  );
  let prevu = 0;
  const chercher = () => {
    prevu = 0;
    compter(document.querySelector<HTMLElement>("[data-fiche]")?.dataset.fiche);
    for (const c of document.querySelectorAll("[data-offre],[data-offre-mini]")) {
      if (suivies.has(c)) continue;
      suivies.add(c);
      observateur.observe(c);
    }
  };
  // Nouvelle page, « Charger plus », filtre : une recherche au plus toutes les 300 ms.
  const prevoir = () => {
    prevu ||= window.setTimeout(chercher, 300);
  };
  const mutations = new MutationObserver(prevoir);
  mutations.observe(document.body, { childList: true, subtree: true });
  prevoir();
  const envoiRegulier = window.setInterval(vider, 15_000);
  const surVisibilite = () => (document.visibilityState === "hidden" ? vider() : prevoir());
  document.addEventListener("visibilitychange", surVisibilite);
  window.addEventListener("pagehide", vider);
  return () => {
    observateur.disconnect();
    mutations.disconnect();
    window.clearTimeout(prevu);
    window.clearInterval(envoiRegulier);
    minuteurs.forEach((m) => window.clearTimeout(m));
    document.removeEventListener("visibilitychange", surVisibilite);
    window.removeEventListener("pagehide", vider);
  };
}

export function MesureClics() {
  useEffect(() => {
    // Capture : aucun composant de la page ne peut cacher le clic.
    document.addEventListener("click", surClic, true);
    document.addEventListener("auxclick", surClic, true);
    const arreter = suivreAffichages();
    return () => {
      document.removeEventListener("click", surClic, true);
      document.removeEventListener("auxclick", surClic, true);
      arreter();
    };
  }, []);
  return null;
}
