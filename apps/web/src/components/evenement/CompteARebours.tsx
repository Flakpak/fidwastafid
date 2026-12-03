"use client";

import { useEffect, useState } from "react";
// Jamais evenementVisuel.js ici : il tire @fidwastafid/schemas (zod) dans le bundle client.
import { decomposer, texteLecteurDecompte } from "../../lib/decompte.js";

/**
 * Compte à rebours Black Friday (lot EV-1b) — composant client minimal :
 * valeurs initiales rendues par le serveur (aucun décalage, aucun écart
 * d'hydratation), un setInterval d'une seconde nettoyé au démontage. Le temps
 * écoulé est mesuré depuis le montage, ce qui reste juste avec ?date_test.
 * À 0, le compte à rebours disparaît. Ce n'est pas un mouvement : il continue
 * sous prefers-reduced-motion.
 *
 * Lecteur d'écran : une phrase à la minute (« Fin dans … min ») ; les chiffres
 * qui changent chaque seconde sont en aria-hidden.
 */
export function CompteARebours({
  secondesInitiales,
  taille,
  libelle = false,
}: {
  secondesInitiales: number;
  /** "page" : chiffres 28 px ; "carte" : 22 px (accueil). */
  taille: "page" | "carte";
  /** Affiche « Fin dans » au-dessus des cases (page Black Friday) : disparaît avec elles. */
  libelle?: boolean;
}) {
  const [restantes, setRestantes] = useState(secondesInitiales);

  useEffect(() => {
    const depart = Date.now();
    const id = setInterval(() => {
      const r = Math.max(0, secondesInitiales - Math.floor((Date.now() - depart) / 1000));
      setRestantes(r);
      if (r === 0) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [secondesInitiales]);

  if (restantes <= 0) return null;
  const d = decomposer(restantes);
  const cases: [number, string][] = [
    [d.jours, "jours"],
    [d.heures, "heures"],
    [d.minutes, "min"],
    [d.secondes, "s"],
  ];
  const chiffres = taille === "page" ? "text-[28px]" : "text-[22px]";

  return (
    <div className="flex flex-col gap-1.5">
      {libelle && (
        <p aria-hidden="true" className="text-sm font-bold">
          Fin dans
        </p>
      )}
      <div role="timer" className="flex gap-2">
        <span className="sr-only">{texteLecteurDecompte(restantes)}</span>
      {cases.map(([valeur, unite]) => (
        <div
          key={unite}
          aria-hidden="true"
          className="flex min-w-[58px] flex-col items-center rounded-[10px] bg-(--ev-vert-fonce) px-2 py-1.5 text-white"
        >
          <span className={`${chiffres} font-black leading-tight tabular-nums`}>{String(valeur).padStart(2, "0")}</span>
          <span className="text-[10px] font-bold uppercase tracking-wide">{unite}</span>
        </div>
      ))}
      </div>
    </div>
  );
}
