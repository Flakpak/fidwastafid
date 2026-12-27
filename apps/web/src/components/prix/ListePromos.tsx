"use client";

import { useEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import type { ListeGardee } from "../../lib/retourListe.js";
import { useGarderListe, useListeRetrouvee } from "../../lib/useRetourListe.js";

/** Nombre d'offres visibles. */
const estNombre = (d: unknown): d is number => Number.isInteger(d) && (d as number) > 0;

/**
 * Liste des offres : tout est dans le HTML du serveur, les offres au-delà de `visibles` sont masquées.
 * « Charger plus de promos » en révèle `pas` de plus ; sans JavaScript, le même lien recharge la page
 * avec `?voir=` et le serveur en rend davantage visibles. Au retour d'une page du site, le même nombre d'offres reste visible
 * (RETOUR-FIL-1, comme le fil).
 */
export function ListePromos(props: Omit<ComponentProps<typeof Liste>, "retrouvee">) {
  const retrouvee = useListeRetrouvee(estNombre);
  if (!retrouvee) return <Liste key="serveur" {...props} retrouvee={null} />;
  return <Liste key={retrouvee.id} {...props} visibles={retrouvee.donnees} retrouvee={retrouvee} />;
}

function Liste({
  cartes,
  ids,
  visibles,
  pas,
  suite,
  retrouvee,
}: {
  retrouvee: ListeGardee<number> | null;
  cartes: ReactNode[];
  ids: string[];
  visibles: number;
  pas: number;
  /** Adresse de la suite sans JavaScript. */
  suite: string;
}) {
  const [nombre, setNombre] = useState(visibles);
  const aFocaliser = useRef<number | null>(null);
  const liste = useRef<HTMLUListElement>(null);
  useGarderListe(liste, ids, nombre, retrouvee);

  // Le bouton descend ou disparaît : le clavier reprend sur la première offre révélée.
  useEffect(() => {
    if (aFocaliser.current === null) return;
    liste.current?.children[aFocaliser.current]?.querySelector("a")?.focus({ preventScroll: true });
    aFocaliser.current = null;
  }, [nombre]);

  const plus = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    aFocaliser.current = nombre;
    setNombre(nombre + pas);
  };

  return (
    <>
      <ul className="px-liste" ref={liste}>
        {cartes.map((carte, i) => (
          <li key={ids[i]} id={`promo-${i + 1}`} hidden={i >= nombre}>
            {carte}
          </li>
        ))}
      </ul>
      {nombre < cartes.length && (
        <a className="px-plus" href={suite} onClick={plus} rel="nofollow">
          Charger plus de promos
        </a>
      )}
    </>
  );
}
