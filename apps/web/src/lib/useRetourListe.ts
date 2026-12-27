"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  CLE_HISTORIQUE,
  adresseListe,
  garderListe,
  heureGardee,
  relireListe,
  type ListeGardee,
  type Repere,
} from "./retourListe.js";

/**
 * Retour à une liste (RETOUR-FIL-1), branché au navigateur. Deux moitiés, communes au fil, aux pages événement et aux pages prix :
 * `useListeRetrouvee` rend la liste gardée au premier affichage, `useGarderListe` la garde au départ et la remet en place.
 */

/** `sessionStorage` peut lever à la simple lecture de la propriété (stockage interdit). */
function essayer<R>(f: (stockage: Storage) => R): R | null {
  try {
    return f(window.sessionStorage);
  } catch {
    return null;
  }
}

function idHistorique(): string | null {
  const id = (window.history.state as Record<string, unknown> | null)?.[CLE_HISTORIQUE];
  return typeof id === "string" ? id : null;
}

/** Ajoute ou retire l'identifiant sans toucher au reste de l'état, qui appartient à Next. */
function marquer(id: string | null) {
  const { [CLE_HISTORIQUE]: _ancien, ...reste } = (window.history.state ?? {}) as Record<string, unknown>;
  window.history.replaceState(id ? { ...reste, [CLE_HISTORIQUE]: id } : reste, "");
}

const adresseCourante = () => adresseListe(window.location.pathname, window.location.search);
const sansAbonnement = () => () => {};

/**
 * La liste gardée pour l'entrée d'historique courante, sinon `null`. Lue une fois par montage.
 *
 * L'adresse vient du ROUTEUR : pendant un clic, le nouvel écran est rendu avant que Next ne change l'historique, et
 * `window.location` désigne encore la page quittée. Les deux doivent concorder.
 *
 * `useSyncExternalStore` : `null` pour le serveur et l'hydratation (HTML inchangé), puis la vraie valeur ; après une navigation
 * dans le site, la vraie valeur dès le premier rendu, donc avant tout affichage.
 */
export function useListeRetrouvee<T>(valide: (donnees: unknown, adresse: string) => donnees is T): ListeGardee<T> | null {
  // Les deux sont `null` hors du routeur (tests de rendu).
  const adresse = adresseListe(usePathname() ?? "", useSearchParams()?.toString() ?? "");
  const [lire] = useState(() => {
    let lue: ListeGardee<T> | null | undefined;
    return () => {
      if (lue === undefined) {
        const id = idHistorique();
        lue = id && adresseCourante() === adresse ? essayer((s) => relireListe(s, id, adresse, Date.now(), valide)) : null;
      }
      return lue;
    };
  });
  return useSyncExternalStore(sansAbonnement, lire, () => null);
}

/** Repère : l'offre qui contient `cible`, sinon la première encore visible sous le haut du cadre, sinon la dernière. */
function choisirRepere(conteneur: HTMLElement, ids: readonly string[], cible: Element | null): Repere | null {
  let dernier: Repere | null = null;
  const cartes = [...conteneur.children].slice(0, ids.length);
  const ouverte = cible ? cartes.findIndex((c) => c.contains(cible)) : -1;
  if (ouverte >= 0) return { id: ids[ouverte]!, haut: cartes[ouverte]!.getBoundingClientRect().top };
  for (const [i, carte] of cartes.entries()) {
    const { top, bottom, height } = carte.getBoundingClientRect();
    if (height === 0) continue;
    dernier = { id: ids[i]!, haut: top };
    if (bottom > 0) break;
  }
  return dernier;
}

/** Signes d'un défilement voulu : on ne déplace plus la page. */
const GESTES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
/** Au-delà, une photo qui arrive ne déplace plus la page. */
const DUREE_CALAGE_MS = 3000;

/** Remet `carte` à `haut` pixels du haut du cadre, et l'y tient pendant que les photos voisines arrivent. */
function caler(carte: Element, haut: number): () => void {
  let attendu = 0;
  let actif = true;
  const ecart = () => carte.getBoundingClientRect().top - haut;
  const placer = () => {
    if (!actif) return;
    const e = ecart();
    if (Math.abs(e) >= 1) window.scrollBy({ top: e, behavior: "instant" });
    attendu = window.scrollY;
  };
  const arreter = () => {
    actif = false;
    tailles.disconnect();
    clearTimeout(minuterie);
    for (const g of GESTES) window.removeEventListener(g, arreter, true);
  };
  const tailles = new ResizeObserver(() => {
    // Page déplacée sans que l'offre soit restée en place : c'est le visiteur (barre de défilement, élan), pas une photo.
    if (Math.abs(window.scrollY - attendu) > 1 && Math.abs(ecart()) >= 1) arreter();
    else placer();
  });
  const minuterie = setTimeout(arreter, DUREE_CALAGE_MS);
  for (const g of GESTES) window.addEventListener(g, arreter, { capture: true, passive: true });

  placer();
  tailles.observe(document.body);
  // Le navigateur remet parfois sa propre position juste après.
  requestAnimationFrame(() => {
    placer();
    requestAnimationFrame(placer);
  });
  return arreter;
}

/** Garde la liste affichée, si une liste l'est. */
let garderAffichee: (() => void) | null = null;

/** À appeler avant de quitter la page autrement que par un lien (vote d'un visiteur non connecté). */
export function garderAvantDepart() {
  garderAffichee?.();
}

/**
 * Garde la liste quand le visiteur ouvre une autre page du site, et remet le repère en place au montage d'une liste retrouvée.
 * Les `ids.length` premiers enfants de `conteneur` sont les offres, dans l'ordre. `donnees` à `null` : liste en cours de
 * changement, rien n'est gardé. Un lien vers la même page (filtre, ancre) ne garde rien : retour entre filtres inchangé.
 * `surLogo` : clic sur un lien de l'en-tête vers la page affichée, avec l'adresse visée. Next ne remonte alors pas la liste.
 */
export function useGarderListe<T>(
  conteneur: RefObject<HTMLElement | null>,
  ids: readonly string[],
  donnees: T | null,
  retrouvee: ListeGardee<T> | null,
  surLogo?: (adresse: string) => void
) {
  const affichee = useRef({ ids, donnees, surLogo, id: null as string | null, adresse: "" });

  useLayoutEffect(() => {
    if (!retrouvee?.repere) return;
    const carte = conteneur.current?.children[ids.indexOf(retrouvee.repere.id)];
    return carte ? caler(carte, retrouvee.repere.haut) : undefined;
    // Au montage seulement : ensuite, la page appartient au visiteur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Next réécrit l'état de l'entrée quand il doit redemander la page au serveur (fiche rechargée, puis retour).
    if (retrouvee && idHistorique() !== retrouvee.id && adresseCourante() === retrouvee.adresse) marquer(retrouvee.id);
  }, [retrouvee]);

  // À chaque rendu : la liste affichée et l'entrée d'historique à laquelle elle appartient. Pendant un départ, l'historique
  // désigne déjà l'autre page : l'entrée connue est gardée.
  const chemin = usePathname();
  useEffect(() => {
    const ici = window.location.pathname === chemin;
    const { id, adresse } = ici ? { id: idHistorique(), adresse: adresseCourante() } : affichee.current;
    affichee.current = { ids, donnees, surLogo, id, adresse };
  });

  // « layout » : au démontage, les offres sont encore dans la page.
  useLayoutEffect(() => {
    let y = window.scrollY;
    let ouverte: Element | null = null;
    const garder = (id: string, adresse: string, cible: Element | null, decalage: number, memeHeure = false): boolean => {
      const { ids, donnees } = affichee.current;
      const boite = conteneur.current;
      if (!donnees || !boite) return false;
      const repere = choisirRepere(boite, ids, cible);
      if (repere) repere.haut += decalage;
      return (
        essayer((s) => garderListe(s, { id, adresse, repere, donnees }, (memeHeure && heureGardee(s, id)) || Date.now())) ?? false
      );
    };
    const quitter = (cible: Element | null) => {
      ouverte = cible;
      const adresse = adresseCourante();
      const id = idHistorique() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const garde = garder(id, adresse, cible, 0);
      if (garde !== (idHistorique() !== null)) marquer(garde ? id : null);
      affichee.current = { ...affichee.current, id: garde ? id : null, adresse };
    };

    const surDefilement = () => {
      y = window.scrollY;
    };
    const surClic = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !(e.target instanceof Element)) return;
      const lien = e.target.closest<HTMLAnchorElement>("a[href]");
      if (!lien || (lien.target && lien.target !== "_self") || lien.origin !== window.location.origin) return;
      if (lien.pathname !== window.location.pathname) return quitter(lien);
      if (lien.hash || !lien.closest("header")) return;
      const visee = adresseListe(lien.pathname, lien.search);
      if (visee === adresseCourante() && idHistorique()) marquer(null);
      affichee.current.surLogo?.(visee);
    };
    // Départ par retour ou avance : l'historique désigne déjà l'autre page, la liste est encore à l'écran. Le navigateur a pu
    // déplacer la page avant de prévenir, d'où la dernière position connue. Sans identifiant posé avant, rien à garder.
    // Appelé par « popstate » et au démontage : selon le navigateur et l'état du cache, Next change d'écran avant ou après.
    const surHistorique = () => {
      const { id, adresse } = affichee.current;
      if (id && adresse.split("?")[0] !== window.location.pathname) garder(id, adresse, ouverte, window.scrollY - y);
    };
    // Rechargement après un retour : place à jour, âge de la liste inchangé.
    const surDepart = () => {
      const { id, adresse } = affichee.current;
      if (id && id === idHistorique()) garder(id, adresse, null, 0, true);
    };

    const garderIci = () => quitter(null);
    garderAffichee = garderIci;
    window.addEventListener("scroll", surDefilement, { passive: true });
    document.addEventListener("click", surClic, true);
    window.addEventListener("popstate", surHistorique);
    window.addEventListener("pagehide", surDepart);
    return () => {
      surHistorique();
      if (garderAffichee === garderIci) garderAffichee = null;
      window.removeEventListener("scroll", surDefilement);
      document.removeEventListener("click", surClic, true);
      window.removeEventListener("popstate", surHistorique);
      window.removeEventListener("pagehide", surDepart);
    };
  }, [conteneur]);
}
