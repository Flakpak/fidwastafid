"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { Button } from "./Button.js";
import {
  EVENEMENT_OUVRIR_CONSENTEMENT,
  abonnerConsentement,
  ecrireConsentement,
  lireConsentement,
  lireConsentementBrut,
  mesureAutorisee,
} from "../lib/consentement.js";

/**
 * Le choix vit en `localStorage`, que le serveur ne lit pas. Le serveur et le
 * rendu d'hydratation ne montrent donc rien (`undefined` : choix inconnu) ; le
 * choix est lu juste après. Rendre le bandeau côté serveur le laissait dans la
 * page après un refus : React ne retire pas un nœud que l'hydratation ne
 * connaît pas, et ses boutons n'avaient plus d'effet (défaut constaté le
 * 01/12/2026).
 *
 * `<Analytics />` n'est monté que sur acceptation, et `beforeSend` relit le
 * choix à chaque envoi : le script, une fois chargé, resterait actif après un
 * refus ultérieur.
 *
 * Script (même origine, cf. `/confidentialite` pour le détail technique) et
 * endpoint de collecte — déjà couverts par le CSP existant
 * (`script-src 'strict-dynamic'`, `connect-src 'self'`, `middleware.ts`).
 * Aucun ajustement CSP requis par ce composant.
 *
 * Le bandeau ne nomme aucun prestataire ni aucune finalité inactive : c'est
 * le rôle de `/confidentialite` d'être exhaustive, pas celui d'un bandeau
 * qu'on lit en une seconde.
 */
const choixInconnu = (): string | null | undefined => undefined;
const filtrerEnvoi = (envoi: BeforeSendEvent) => (mesureAutorisee() ? envoi : null);

export function Consentement() {
  const brut = useSyncExternalStore(abonnerConsentement, lireConsentementBrut, choixInconnu);
  const [rouvert, setRouvert] = useState(false);
  const consentement = brut === undefined ? undefined : lireConsentement();
  const ouvert = consentement === null || (consentement !== undefined && rouvert);

  useEffect(() => {
    const ouvrir = () => setRouvert(true);
    window.addEventListener(EVENEMENT_OUVRIR_CONSENTEMENT, ouvrir);
    return () => window.removeEventListener(EVENEMENT_OUVRIR_CONSENTEMENT, ouvrir);
  }, []);

  function choisir(mesureAudience: boolean) {
    ecrireConsentement({ mesureAudience });
    setRouvert(false);
  }

  return (
    <>
      {consentement?.finalites.mesureAudience && <Analytics beforeSend={filtrerEnvoi} />}
      {ouvert && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="consentement-titre"
            className="w-full max-w-2xl rounded-2xl border border-border bg-surface p-5 shadow-[0_4px_16px_rgba(26,24,21,0.12)] flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex flex-col gap-1">
              <p id="consentement-titre" className="text-sm font-black text-ink">
                Cookies
              </p>
              <p className="text-sm text-ink-muted leading-relaxed">
                Nous mesurons l&apos;audience du site pour l&apos;améliorer. Vous pouvez refuser, ça ne change
                rien à votre navigation.{" "}
                <Link href="/confidentialite" className="text-ink-subtle underline hover:text-ink">
                  En savoir plus
                </Link>
              </p>
            </div>
            {/* Deux actions du même poids visuel (`secondary` pour les deux) —
                refuser ne doit pas se lire comme le choix par défaut ni comme
                le moins engageant des deux. §8 règle 1 (une seule action
                pleine par écran) reste respectée : zéro action pleine ici. */}
            <div className="flex gap-2 shrink-0">
              <Button variant="secondary" onClick={() => choisir(false)}>
                Refuser
              </Button>
              <Button variant="secondary" onClick={() => choisir(true)}>
                Accepter
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
