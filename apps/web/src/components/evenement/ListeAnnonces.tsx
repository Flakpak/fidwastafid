"use client";

import { useState } from "react";
import type { Deal, VoteSens } from "@fidwastafid/schemas";
import { fusionnerSansDoublon, messageErreurFeed } from "../../lib/feedPagination.js";
import { DealCard } from "../DealCard.js";

type DealCarte = Deal & { vuLe?: string | null };

/**
 * Offres rattachées d'une page événement : première page rendue par le serveur,
 * puis « Charger plus » par curseur (amendement 54). À remonter (`key`) quand le
 * filtre change.
 */
export function ListeAnnonces({
  slug,
  filtre,
  initial,
  curseurInitial,
  mesVotes,
  connecte,
  badge,
}: {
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
  const [votes, setVotes] = useState(mesVotes);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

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
        const v = await fetch(`/api/v1/deals/mes-votes?ids=${body.data.map((d) => d.publicId).join(",")}`);
        if (v.ok) {
          const lus = (await v.json()) as { votes: Record<string, VoteSens> };
          setVotes((prec) => ({ ...prec, ...lus.votes }));
        }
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
    <div className="flex flex-col gap-3">
      {deals.map((d) => (
        <DealCard
          key={d.publicId}
          deal={d}
          variant="evenement"
          vuLe={d.vuLe}
          badge={badge}
          monVote={connecte ? (votes[d.publicId] ?? null) : undefined}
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
