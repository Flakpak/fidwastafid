"use client";

import { EVENEMENT_OUVRIR_CONSENTEMENT } from "../lib/consentement.js";

const MESURE_AUDIENCE_ACTIVE = false as boolean;

/** Accès permanent depuis le pied de page pour revenir sur son choix — sans
 *  lui, un refus initial serait définitif faute de tout autre chemin. */
export function GererConsentement() {
  // SITE-1 : plus aucune mesure d'audience, donc plus de choix à gérer : élément masqué.
  if (!MESURE_AUDIENCE_ACTIVE) return null;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENEMENT_OUVRIR_CONSENTEMENT))}
      className="cursor-pointer border-none bg-transparent p-0 text-xs text-ink-muted hover:text-ink"
    >
      Cookies
    </button>
  );
}
