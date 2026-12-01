import Link from "next/link";
import { dateEnCours, dateProchaine, nombrePromos, type LigneEnCours, type LigneProchaine } from "../lib/calendrier.js";

function Rubrique({ titre, lignes }: { titre: string; lignes: { nom: string; chemin: string; details: string[] }[] }) {
  if (lignes.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-black">{titre}</h2>
      <ul className="overflow-hidden rounded-2xl border border-border bg-surface">
        {lignes.map((l) => (
          <li key={`${l.chemin}-${l.nom}`} className="border-t border-border first:border-t-0">
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2">
              <Link href={l.chemin} className="flex min-h-11 items-center font-bold text-accent hover:underline">
                {l.nom}
              </Link>
              <span className="flex flex-wrap gap-x-4 text-ink-muted">
                {l.details.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Contenu de /bons-plans (lot EV-1a). Une rubrique vide n'est pas affichée. */
export function ListeCalendrier({
  enCours,
  prochaines,
  nombre,
}: {
  enCours: readonly LigneEnCours[];
  prochaines: readonly LigneProchaine[];
  /** Deals affichés sur la page d'un événement en cours. */
  nombre: number;
}) {
  return (
    <>
      <Rubrique
        titre="En ce moment"
        lignes={enCours.map((l) => ({ nom: l.nom, chemin: l.chemin, details: [dateEnCours(l), nombrePromos(nombre)] }))}
      />
      <Rubrique
        titre="Prochainement"
        lignes={prochaines.map((l) => ({ nom: l.nom, chemin: l.chemin, details: [dateProchaine(l)] }))}
      />
    </>
  );
}
