import Link from "next/link";
import { dealUrlSlug, type Deal } from "@fidwastafid/schemas";
import { formatPrix } from "../../lib/format.js";
import { nettoyerTitre } from "../../lib/titre.js";
import { remisePct, texteRemise } from "../../lib/evenementVisuel.js";
import { Badge } from "../Badge.js";
import { Lune } from "./Decor.js";

/** Image d'un deal, ou rien (fond blanc) : jamais d'image inventée. */
function Image({
  deal,
  alt,
  className,
  largeur,
  hauteur,
}: {
  deal: Deal;
  alt: string;
  className: string;
  /** Dimensions réservées (CLS nul) ; l'image est contenue dans son cadre fixe. */
  largeur: number;
  hauteur: number;
}) {
  return deal.imageKey ? (
    <img
      src={`/img/deals/${deal.publicId}`}
      alt={alt}
      width={largeur}
      height={hauteur}
      loading="lazy"
      className={`object-contain ${className}`}
    />
  ) : null;
}

/** Vignette blanche (image, prix, remise) — décor des cartes du calendrier et de l'accueil. */
export function Vignette({ deal, largeur = "w-24" }: { deal: Deal; largeur?: string }) {
  const p = remisePct(deal);
  return (
    <div className={`flex ${largeur} shrink-0 flex-col overflow-hidden rounded-xl bg-white text-(--ev-texte)`}>
      <div className="flex h-16 items-center justify-center p-1.5">
        <Image deal={deal} alt="" largeur={84} hauteur={52} className="max-h-full max-w-full" />
      </div>
      {/* Empilés : côte à côte, prix et remise se cassaient dans 96 px (« 9,90 / DH »). */}
      <div className="flex flex-col px-2 pb-1.5 text-xs leading-tight">
        <span className="whitespace-nowrap font-bold tabular-nums">{formatPrix(deal.prixPromo)} DH</span>
        {p !== null && <span className="whitespace-nowrap font-black text-(--ev-lien) tabular-nums">{texteRemise(p)}</span>}
      </div>
    </div>
  );
}

/**
 * Bande défilante : contenu dupliqué, la copie en aria-hidden ; toute la bande
 * est un décor (aria-hidden). Sous prefers-reduced-motion, elle reste fixe.
 */
export function BandeDefilante({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" className={`overflow-hidden ${className}`}>
      <div className="ev-defile flex w-max">
        <div className="flex shrink-0 items-center">{children}</div>
        <div aria-hidden="true" className="flex shrink-0 items-center">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Bandeau blanc des remises réelles, sous l'en-tête (aria-hidden, fixe sous
 * prefers-reduced-motion). Commerce : Anton vert, séparateur « ★ » vert.
 * Autres événements : Scheherazade gras --ev-texte ; séparateur croissant safran
 * de 14 px pour les fêtes religieuses, « ★ » vert (neutre) sinon.
 * Rien sous 3 remises. `badge` : sur les `nombreRattachees` premières remises,
 * celles des offres que l'enseigne rattache à l'événement (amendement 63).
 */
export function BandeauRemises({
  remises,
  nombreRattachees = 0,
  badge,
  commerce,
  lunaire,
  classeAnton,
}: {
  remises: readonly number[];
  nombreRattachees?: number;
  badge?: string;
  commerce: boolean;
  lunaire: boolean;
  classeAnton: string;
}) {
  if (remises.length < 3) return null;
  return (
    <BandeDefilante className="ev border-b border-border bg-white py-2">
      {remises.map((r, i) => (
        <span
          key={i}
          className={`flex items-center gap-4 pr-4 text-lg ${commerce ? `${classeAnton} text-(--ev-vert)` : "font-arabic font-bold text-(--ev-texte)"}`}
        >
          <span className="tabular-nums">{texteRemise(r)}</span>
          {badge && i < nombreRattachees && (
            <Badge variant="accent" className="-ml-2 font-sans">
              {badge}
            </Badge>
          )}
          {lunaire ? <Lune lueur={false} className="h-[14px] w-[14px] shrink-0" /> : <span className={commerce ? undefined : "text-(--ev-vert)"}>★</span>}
        </span>
      ))}
    </BandeDefilante>
  );
}

/**
 * Carte de la ligne des meilleures promos (« Les meilleures promos », « TOP
 * REMISES ») : pastille de remise en haut à gauche, image carrée, titre
 * nettoyé sur 2 lignes au plus, prix, prix barré, enseigne. Lien vers la fiche ;
 * `horsTabulation` pour la copie aria-hidden de la ligne défilante.
 */
export function CarteDealGrille({
  deal,
  bordure,
  horsTabulation = false,
  badge,
}: {
  deal: Deal;
  /** Offre que l'enseigne rattache à l'événement (amendement 63). */
  badge?: string;
  bordure: "fine" | "vert";
  horsTabulation?: boolean;
}) {
  const p = remisePct(deal);
  const titre = nettoyerTitre(deal.titre, deal.enseigneNom);
  return (
    <Link
      href={`/deal/${dealUrlSlug(deal.titre, deal.publicId)}`}
      tabIndex={horsTabulation ? -1 : undefined}
      data-offre-mini={deal.publicId}
      className={`relative flex h-full w-full flex-col overflow-hidden rounded-[14px] bg-white text-ink focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ev-vert) ${
        bordure === "vert" ? "border-2 border-(--ev-vert)" : "border border-border"
      }`}
    >
      {p !== null && (
        <span className="absolute left-2 top-2 z-[1] rounded-full bg-(--ev-or) px-[9px] py-[3px] text-[13px] font-extrabold text-(--ev-texte) tabular-nums">
          {texteRemise(p)}
        </span>
      )}
      <div className="flex aspect-square items-center justify-center border-b border-border p-3">
        <Image deal={deal} alt={titre} largeur={156} hauteur={156} className="max-h-full max-w-full" />
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        {badge && (
          <Badge variant="accent" className="self-start">
            {badge}
          </Badge>
        )}
        <h3 className="line-clamp-2 text-sm font-bold leading-snug">{titre}</h3>
        <div className="mt-auto flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-black tabular-nums">{formatPrix(deal.prixPromo)} DH</span>
          {deal.prixNormal && deal.prixNormal > deal.prixPromo ? (
            <s className="text-xs text-ink-muted tabular-nums">{formatPrix(deal.prixNormal)} DH</s>
          ) : null}
        </div>
        {deal.enseigneNom && <span className="text-xs text-ink-muted">{deal.enseigneNom}</span>}
      </div>
    </Link>
  );
}
