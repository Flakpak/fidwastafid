"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

/**
 * Liste des offres : tout est dans le HTML du serveur, les offres au-delà de `visibles` sont masquées.
 * « Charger plus de promos » en révèle `pas` de plus ; sans JavaScript, le même lien recharge la page
 * avec `?voir=` et le serveur en rend davantage visibles.
 */
export function ListePromos({
  cartes,
  ids,
  visibles,
  pas,
  suite,
}: {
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
