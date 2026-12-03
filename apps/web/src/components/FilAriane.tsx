import Link from "next/link";
import { breadcrumbJsonLd, type MaillonAriane } from "../lib/hubs.js";

/**
 * Fil d'Ariane visible + JSON-LD BreadcrumbList (lot SEO-3). Le dernier
 * maillon est la page courante : texte simple, `aria-current="page"`.
 */
/** Teintes sur les en-têtes d'événement (lot EV-1b) : `ink-muted` n'y atteint pas l'AA. */
const TEINTES = {
  defaut: { nav: "text-ink-muted", lien: "hover:text-ink", courant: "text-ink" },
  "ev-texte": { nav: "text-(--ev-texte)", lien: "underline-offset-2 hover:underline", courant: "" },
  blanc: { nav: "text-white", lien: "underline-offset-2 hover:underline", courant: "" },
} as const;

export function FilAriane({
  maillons,
  teinte = "defaut",
}: {
  maillons: readonly MaillonAriane[];
  teinte?: keyof typeof TEINTES;
}) {
  const t = TEINTES[teinte];
  // `<` échappé : un nom de deal soumis par un utilisateur ne doit jamais
  // pouvoir fermer la balise script (même garde que le JSON-LD de la fiche).
  const jsonLd = JSON.stringify(breadcrumbJsonLd(maillons)).replace(/</g, "\\u003c");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <nav aria-label="Fil d'Ariane" className={`text-sm ${t.nav}`}>
        <ol className="flex flex-wrap items-center gap-1">
          {maillons.map((m, i) => (
            <li key={`${i}-${m.nom}`} className="flex items-center gap-1 min-w-0">
              {i > 0 && <span aria-hidden="true">›</span>}
              {m.chemin ? (
                <Link href={m.chemin} className={`font-bold ${t.lien}`}>
                  {m.nom}
                </Link>
              ) : (
                <span aria-current="page" className={`${t.courant} truncate max-w-[60vw]`}>
                  {m.nom}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
