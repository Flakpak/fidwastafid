import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Tuiles des rayons de /ar (amendement 60) : couleur par position, icône par rayon, libellé = la
 * ligne arabe du rayon (inchangée). Le premier rayon occupe deux colonnes sur ordinateur.
 */

const COULEURS = ["g", "s", "n", "t", "l", "s", "n", "t", "l"] as const;

const ICONES: Record<string, ReactNode> = {
  electromenager: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <circle cx="12" cy="13" r="4.5" />
      <path d="M8 6.2h3M16 6.2h.01" />
    </>
  ),
  maison: (
    <>
      <path d="M4 11 12 4l8 7v9H4z" />
      <path d="M10 20v-6h4v6" />
    </>
  ),
  "high-tech": (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M9 21h6M12 17v4" />
    </>
  ),
  mode: <path d="m8 4-5 4 2 4 2-1v9h10v-9l2 1 2-4-5-4a4 4 0 0 1-8 0z" />,
  beaute: (
    <>
      <path d="M9 9h6v11H9z" />
      <path d="M10 9V6h4v3M14 4h4" />
    </>
  ),
  "bricolage-jardin": (
    <>
      <path d="m14 7 3-3 3 3-3 3z" />
      <path d="M15.5 8.5 5 19" />
    </>
  ),
  "fournitures-scolaires": (
    <>
      <path d="M4 20l1-5L16 4l4 4L9 19z" />
      <path d="m14 6 4 4" />
    </>
  ),
  sport: <path d="M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12" />,
};

const ICONE_DEFAUT = (
  <>
    <path d="M3 12V4h8l10 10-8 8z" />
    <circle cx="7.5" cy="8.5" r="1" />
  </>
);

export function RayonsAr({ rayons }: { rayons: readonly { slug: string; libelle: string }[] }) {
  return (
    <ul className="ar-rays">
      {rayons.map((r, i) => (
        <li key={r.slug} className={i === 0 ? "ar-w2" : undefined}>
          <Link href={`/categorie/${r.slug}`} className={`ar-ry ar-c-${COULEURS[i % COULEURS.length]}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {ICONES[r.slug] ?? ICONE_DEFAUT}
            </svg>
            <span>{r.libelle}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
