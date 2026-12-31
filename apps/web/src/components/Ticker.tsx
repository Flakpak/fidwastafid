import { MESSAGES_BANDE } from "../lib/textesAccueil.js";

function Messages({ copie = false }: { copie?: boolean }) {
  return (
    <div className="flex shrink-0 items-center" aria-hidden={copie || undefined}>
      {MESSAGES_BANDE.map((m) => (
        <span
          key={m.texte}
          className="inline-flex items-center px-8 text-xs font-bold text-ink-muted border-r border-border"
        >
          {m.langue === "ar" ? (
            <span lang="ar-MA" dir="rtl" className="font-arabic text-accent font-bold text-[13px]">
              {m.texte}
            </span>
          ) : (
            m.texte
          )}
        </span>
      ))}
    </div>
  );
}

/**
 * Bandeau défilant sous le header : messages en français et en arabe, un sur deux, jamais les deux langues dans le même
 * message (CONTRAT-V1, amendement 79). Animation CSS pure (translateX en boucle, cf. globals.css) : la liste est doublée pour
 * boucler sans à-coup (translateX(-50%) ramène exactement au début de la copie), et la copie est cachée aux lecteurs d'écran.
 * Composant serveur — rien à hydrater, la pause au survol et l'arrêt sous prefers-reduced-motion sont gérés en CSS pur
 * (:hover / media query).
 *
 * Charte Tadelakt (CONTRAT-V1 §8) : bandeau clair (`surface` + filet `border`), cohérent avec l'en-tête.
 */
export function Ticker() {
  return (
    <div className="bg-surface overflow-hidden h-[34px] flex items-center border-b border-border">
      <div className="ticker-track flex items-center whitespace-nowrap will-change-transform">
        <Messages />
        <Messages copie />
      </div>
    </div>
  );
}
