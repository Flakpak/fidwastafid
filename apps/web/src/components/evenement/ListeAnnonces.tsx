"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { Deal, VoteSens } from "@fidwastafid/schemas";
import { fusionnerSansDoublon, messageErreurFeed } from "../../lib/feedPagination.js";
import { lireMesVotes } from "../../lib/mesVotes.js";
import { estListePaginee, type DonneesPaginees, type ListeGardee } from "../../lib/retourListe.js";
import { useGarderListe, useListeRetrouvee } from "../../lib/useRetourListe.js";
import { DealCard } from "../DealCard.js";

type DealCarte = Deal & { vuLe?: string | null };

/**
 * Offres rattachées d'une page événement : première page rendue par le serveur,
 * puis « Charger plus » par curseur (amendement 54). À remonter (`key`) quand le
 * filtre change. Au retour d'une page du site, la liste déjà chargée revient (RETOUR-FIL-1, comme le fil).
 */
export function ListeAnnonces(props: Omit<ComponentProps<typeof Liste>, "retrouvee">) {
  const retrouvee = useListeRetrouvee((d): d is DonneesPaginees<DealCarte> => estListePaginee(d));
  if (!retrouvee) return <Liste key="serveur" {...props} retrouvee={null} />;
  const { deals, curseur } = retrouvee.donnees;
  return <Liste key={retrouvee.id} {...props} initial={deals} curseurInitial={curseur} retrouvee={retrouvee} />;
}

function Liste({
  slug,
  filtre,
  initial,
  curseurInitial,
  mesVotes,
  connecte,
  badge,
  retrouvee,
}: {
  retrouvee: ListeGardee<DonneesPaginees<DealCarte>> | null;
  slug: string;
  badge?: string;
  filtre: string;
  initial: DealCarte[];
  curseurInitial: string | null;
  mesVotes: Record<string, VoteSens>;
  connecte: boolean;
}) {
  const [deals, setDeals] = useState(initial);
  const [curseur, setCurseur] = useState(curseurInitial);
  /** Clé absente = pas encore su, `null` = non voté. Liste retrouvée : la page n'a lu que les votes de sa première partie. */
  const [votes, setVotes] = useState<Record<string, VoteSens | null>>(() =>
    retrouvee ? {} : Object.fromEntries(initial.map((d) => [d.publicId, mesVotes[d.publicId] ?? null]))
  );
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    if (!connecte || !retrouvee) return;
    void lireMesVotes(retrouvee.donnees.deals.map((d) => d.publicId)).then((lus) => setVotes((prec) => ({ ...prec, ...lus })));
  }, [connecte, retrouvee]);

  const liste = useRef<HTMLDivElement>(null);
  useGarderListe(
    liste,
    deals.map((d) => d.publicId),
    { deals, curseur },
    retrouvee
  );

  const chargerPlus = async () => {
    if (!curseur || chargement) return;
    setChargement(true);
    setErreur(null);
    try {
      const params = new URLSearchParams({ evenement: slug, filtre, cursor: curseur });
      const res = await fetch(`/api/v1/deals?${params}`);
      if (!res.ok) {
        console.error(`[evenement] page suivante échouée — HTTP ${res.status}`);
        setErreur(messageErreurFeed(res.status));
        return;
      }
      const body = (await res.json()) as { data: DealCarte[]; nextCursor: string | null };
      if (connecte && body.data.length > 0) {
        // Avant l'ajout : la carte n'applique l'état voté qu'à son montage.
        const lus = await lireMesVotes(body.data.map((d) => d.publicId));
        setVotes((prec) => ({ ...prec, ...lus }));
      }
      setDeals((prec) => fusionnerSansDoublon(prec, body.data));
      setCurseur(body.nextCursor);
    } catch (err) {
      console.error("[evenement] page suivante échouée — erreur réseau", err);
      setErreur(messageErreurFeed());
    } finally {
      setChargement(false);
    }
  };

  return (
    <div ref={liste} className="flex flex-col gap-3">
      {deals.map((d) => (
        <DealCard
          key={d.publicId}
          deal={d}
          variant="evenement"
          vuLe={d.vuLe}
          badge={badge}
          monVote={connecte ? votes[d.publicId] : undefined}
        />
      ))}
      {erreur && (
        <p role="alert" className="text-center text-sm font-bold text-warn">
          {erreur}
        </p>
      )}
      {curseur && (
        <div className="flex justify-center py-3">
          <button
            type="button"
            onClick={() => void chargerPlus()}
            disabled={chargement}
            aria-busy={chargement}
            className="min-h-11 rounded-full border border-border-strong bg-surface px-6 py-2 text-sm font-bold text-ink hover:bg-surface-subtle disabled:cursor-default disabled:opacity-50"
          >
            {chargement ? "Chargement…" : "Charger plus de deals"}
          </button>
        </div>
      )}
    </div>
  );
}
