"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { track } from "@vercel/analytics";
import { lireConsentement } from "../lib/consentement.js";

/**
 * Lien vers une page événement ou le calendrier, dont le clic est mesuré
 * seulement si la mesure d'audience est consentie (lot EV-1a).
 */
export function LienEvenement({
  href,
  evenement,
  emplacement,
  className,
  children,
}: {
  href: string;
  evenement: string;
  emplacement: "ligne-mobile" | "en-tete" | "carte-accueil";
  className: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() => {
        if (lireConsentement()?.finalites.mesureAudience) track("clic-evenement", { evenement, emplacement });
      }}
    >
      {children}
    </Link>
  );
}
