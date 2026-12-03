/**
 * Décor des pages événement (lot EV-1b) : SVG et formes CSS, tous en
 * aria-hidden. Couleurs par variables `.ev` (globals.css). Animations par
 * classes (`ev-*`), coupées sous prefers-reduced-motion.
 */

const DELAIS = ["", "ev-delai-1", "ev-delai-2", "ev-delai-3", "ev-delai-4", "ev-delai-5"];

/** Étoiles blanches de 3 à 5 px ; `positions` : classes Tailwind de placement et de taille. */
export function Etoiles({ positions }: { positions: readonly string[] }) {
  return (
    <>
      {positions.map((p, i) => (
        <span
          key={p}
          aria-hidden="true"
          className={`ev-scintille ${DELAIS[(i + 1) % DELAIS.length]} pointer-events-none absolute rounded-full bg-white ${p}`}
        />
      ))}
    </>
  );
}

/** Croissant safran. */
export function Lune({ className = "", lueur = true }: { className?: string; lueur?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      className={`pointer-events-none text-(--ev-safran) ${lueur ? "ev-lueur" : ""} ${className}`}
    >
      <path fill="currentColor" d="M62 6a46 46 0 1 0 32 62A38 38 0 1 1 62 6Z" />
    </svg>
  );
}

/** Lanterne safran suspendue (balancement depuis le haut). Proportions 34 × 84. */
export function Lanterne({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 34 84"
      className={`ev-balance pointer-events-none text-(--ev-safran) ${className}`}
    >
      <line x1="17" y1="0" x2="17" y2="22" stroke="currentColor" strokeWidth="1.5" />
      <path fill="currentColor" d="M11 22h12l3 6H8z" />
      <path fill="currentColor" d="M7 29h20c2 8 2 26 0 36H7c-2-10-2-28 0-36Z" />
      <path fill="var(--ev-lueur)" opacity="0.85" d="M12 34h4v26h-4zM18 34h4v26h-4z" />
      <path fill="currentColor" d="M8 66h18l-3 6H11z" />
      <circle cx="17" cy="77" r="3" fill="currentColor" />
    </svg>
  );
}

/** Cloche (boutons de prévenance). */
export function Cloche({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-5 w-5 shrink-0 ${className}`}
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
