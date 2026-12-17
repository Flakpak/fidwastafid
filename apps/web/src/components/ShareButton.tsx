"use client";

import { useEffect, useState } from "react";
import { buildShareText } from "./shareText.js";

interface ShareButtonProps {
  titre: string;
  prixPromo: number;
  prixNormal?: number;
  dealHref: string;
  /**
   * Libellé « Partager » / « Copié » visible à toutes les largeurs (fiche deal). Par défaut,
   * sur les cartes de liste, il n'est visible qu'à partir de sm : en dessous, l'icône seule
   * (libellé lu par les lecteurs d'écran) libère la ligne du bas pour le bouton principal.
   */
  libelleToujoursVisible?: boolean;
}

/**
 * Bouton partage — Web Share API avec repli copie du lien si l'API est
 * absente (toujours une action proposée, jamais masqué). Composant client
 * minimal et isolé, réutilisé sur la carte du feed ET la page deal.
 */
export function ShareButton({ titre, prixPromo, prixNormal, dealHref, libelleToujoursVisible = false }: ShareButtonProps) {
  const [canShare, setCanShare] = useState(false);
  const [copie, setCopie] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- détection de feature volontairement post-montage, seule façon d'éviter un mismatch SSR/client sur `navigator`
    setCanShare(typeof navigator.share === "function");
  }, []);

  async function partager(e: React.MouseEvent) {
    e.preventDefault();
    const url = `${window.location.origin}${dealHref}`;
    const text = buildShareText(prixPromo, prixNormal, url);

    if (canShare) {
      // `text` inclut déjà l'URL (buildShareText) : pas de champ `url`
      // séparé, pour ne jamais risquer un doublon selon la façon dont
      // l'app receveuse recompose `text`+`url` (incident du 20/07/2026,
      // même logique que la suppression du titre/préfixe redondants).
      void navigator.share({ title: titre, text });
      return;
    }
    await navigator.clipboard.writeText(text);
    setCopie(true);
    setTimeout(() => setCopie(false), 2000);
  }

  // Sous sm, sur une carte de liste : zone tactile de 44 px, libellé en sr-only.
  const classeLibelle = libelleToujoursVisible ? "" : "sr-only sm:not-sr-only";
  return (
    <button
      type="button"
      onClick={(e) => void partager(e)}
      className={`flex items-center gap-1 text-ink-muted hover:text-ink ${
        libelleToujoursVisible ? "" : "max-sm:min-h-11 max-sm:min-w-11 max-sm:justify-center"
      }`}
    >
      {copie ? (
        <>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true" className="h-3.5 w-3.5">
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <span className={classeLibelle}>Copié</span>
        </>
      ) : (
        <>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true" className="h-3.5 w-3.5">
            <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
            <path d="M12 3v13" />
            <path d="m8 7 4-4 4 4" />
          </svg>
          <span className={classeLibelle}>Partager</span>
        </>
      )}
    </button>
  );
}
