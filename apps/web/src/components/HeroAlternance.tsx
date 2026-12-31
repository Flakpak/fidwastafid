"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { BOUTON_LANGUE, type Langue } from "../lib/textesAccueil.js";
import { buttonClasses } from "./Button.js";

/** Temps d'affichage d'une face. Une pause le fait repartir de zéro : la face reprise reste toujours lisible en entier. */
const DUREE_FACE_MS = 12_000;

type Cause = "survol" | "toucher" | "clavier" | "onglet" | "ecran" | "mouvement";

/**
 * Cadre du bloc d'accueil : les deux faces, rendues par le serveur, sont superposées dans la même case de grille (la hauteur est
 * celle de la plus grande et ne bouge jamais) et s'échangent toutes les 12 secondes (CONTRAT-V1, amendement 79).
 *
 * L'alternance attend tant qu'une cause de pause est présente. Au toucher, la pause dure jusqu'à un toucher hors du bloc. Le
 * bouton change de langue et arrête l'alternance jusqu'au prochain chargement de la page : rien n'est gardé dans le navigateur.
 */
export function HeroAlternance({ fr, ar, children }: { fr: ReactNode; ar: ReactNode; children: ReactNode }) {
  const [langue, setLangue] = useState<Langue>("fr");
  const [arretee, setArretee] = useState(false);
  // « ecran » au départ : l'alternance ne commence qu'une fois le bloc vu à l'écran.
  const causes = useRef(new Set<Cause>(["ecran"]));
  const [enPause, setEnPause] = useState(true);
  const blocRef = useRef<HTMLDivElement>(null);

  const marquer = (cause: Cause, presente: boolean) => {
    if (presente) causes.current.add(cause);
    else causes.current.delete(cause);
    setEnPause(causes.current.size > 0);
  };

  useEffect(() => {
    const bloc = blocRef.current;
    if (!bloc) return;
    const mouvement = window.matchMedia("(prefers-reduced-motion: reduce)");
    const surMouvement = () => marquer("mouvement", mouvement.matches);
    const surOnglet = () => marquer("onglet", document.hidden);
    const surToucher = (e: globalThis.PointerEvent) => {
      if (e.pointerType === "touch") marquer("toucher", bloc.contains(e.target as Node));
    };
    const observateur = new IntersectionObserver((entrees) => {
      // État déjà présent quand la page devient interactive : aucun événement ne le signale.
      surMouvement();
      surOnglet();
      marquer("ecran", !entrees.at(-1)?.isIntersecting);
    });
    if (window.matchMedia("(hover: hover)").matches && bloc.matches(":hover")) causes.current.add("survol");
    if (bloc.contains(document.activeElement)) causes.current.add("clavier");
    observateur.observe(bloc);
    mouvement.addEventListener("change", surMouvement);
    document.addEventListener("visibilitychange", surOnglet);
    document.addEventListener("pointerdown", surToucher);
    return () => {
      observateur.disconnect();
      mouvement.removeEventListener("change", surMouvement);
      document.removeEventListener("visibilitychange", surOnglet);
      document.removeEventListener("pointerdown", surToucher);
    };
  }, []);

  useEffect(() => {
    if (arretee || enPause) return;
    const minuteur = setTimeout(() => setLangue((l) => (l === "fr" ? "ar" : "fr")), DUREE_FACE_MS);
    return () => clearTimeout(minuteur);
  }, [langue, arretee, enPause]);

  // Sans JavaScript, ou avant qu'il ne réponde, le bouton est visiblement inactif (même règle que « Charger plus », Feed.tsx).
  const monte = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const survol = (presente: boolean) => (e: PointerEvent) => {
    if (e.pointerType !== "touch") marquer("survol", presente);
  };
  const face = (l: Langue, contenu: ReactNode) => (
    <div
      className={`hero-face ${l === langue ? "" : "hero-face-cachee"}`}
      inert={l !== langue}
      aria-hidden={l !== langue || undefined}
      {...(l === "ar" ? { lang: "ar-MA", dir: "rtl" } : {})}
    >
      {contenu}
    </div>
  );

  return (
    <div
      ref={blocRef}
      onPointerEnter={survol(true)}
      onPointerLeave={survol(false)}
      onFocus={() => marquer("clavier", true)}
      onBlur={(e: FocusEvent<HTMLDivElement>) => marquer("clavier", e.currentTarget.contains(e.relatedTarget))}
      className="relative overflow-hidden bg-accent-soft border border-border rounded-2xl p-6 md:p-8 mb-4"
    >
      <div className="hero-faces">
        {face("fr", fr)}
        {face("ar", ar)}
      </div>
      <div className="mt-3 flex justify-center max-md:mb-4 md:-mb-3">
        <button
          type="button"
          disabled={!monte}
          onClick={() => {
            setLangue(langue === "fr" ? "ar" : "fr");
            setArretee(true);
          }}
          {...(langue === "fr" ? { lang: "ar-MA", dir: "rtl" } : { lang: "fr" })}
          className={buttonClasses({ variant: "brand", arabic: langue === "fr", className: "min-h-11 min-w-28" })}
        >
          {BOUTON_LANGUE[langue]}
        </button>
      </div>
      {children}
    </div>
  );
}
