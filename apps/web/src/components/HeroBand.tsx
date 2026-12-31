import Link from "next/link";
import { FACES, type Langue } from "../lib/textesAccueil.js";
import { buttonClasses } from "./Button.js";
import { HeroAlternance } from "./HeroAlternance.js";

/**
 * Motif zellige — ornement de marque (CONTRAT-V1 §8, règle 4 : c'est l'un des
 * deux seuls emplacements où le `safran` est autorisé, avec le logotype).
 * Purement décoratif, donc `aria-hidden` ; masqué en mobile, où il n'y a pas
 * la place. Il occupe la place laissée libre à côté du titre et ne passe donc
 * derrière aucun texte, dans les deux langues. `id` : un motif par face, car
 * une face cachée ne doit pas porter le motif de l'autre.
 *
 * Attributs de présentation SVG uniquement, jamais de prop `style` : le CSP
 * (middleware.ts) n'autorise `style-src` que par nonce, qui ne s'applique pas
 * à l'attribut HTML `style`.
 */
function MotifZellige({ id }: { id: string }) {
  return (
    <div className="pointer-events-none relative hidden min-w-0 flex-1 md:block" aria-hidden="true">
      <div className="absolute -top-8 -bottom-5 start-0 -end-8 opacity-55">
        <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id={id} width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(45) scale(1.65)">
              <path d="M22 3 41 22 22 41 3 22Z" fill="none" stroke="#b07c2a" strokeWidth="1.1" opacity="0.45" />
              <circle cx="22" cy="22" r="5" fill="none" stroke="#2f6b57" strokeWidth="0.9" opacity="0.38" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${id})`} />
        </svg>
      </div>
    </div>
  );
}

/**
 * Tailles par langue : à corps égal, Scheherazade New se lit plus petit que la
 * police latine ; l'arabe est donc agrandi, y compris à 360 px.
 */
const STYLES = {
  fr: {
    titre: "text-xl md:text-[22px] leading-tight",
    sousTitre: "text-sm font-semibold",
    etape: "text-[13px]",
    texte: "text-xs font-semibold leading-relaxed mt-1",
  },
  ar: {
    titre: "font-arabic text-[26px] md:text-[29px] leading-tight",
    sousTitre: "font-arabic text-xl leading-snug",
    etape: "font-arabic text-lg leading-tight",
    texte: "font-arabic text-base leading-snug mt-1",
  },
} as const;

/** Une face complète. Un seul h1 dans la page, le titre français : le titre arabe est un paragraphe de même apparence. */
function Face({ langue }: { langue: Langue }) {
  const { titre, titreAccent, sousTitre, etapes } = FACES[langue];
  const styles = STYLES[langue];
  const Titre = langue === "fr" ? "h1" : "p";
  return (
    <>
      <div className="mb-5 flex gap-6">
        <div>
          <Titre className={`${styles.titre} font-black mb-1.5 hero-fr-anim text-ink`}>
            {titre}
            <br />
            <span className="text-accent">{titreAccent}</span>
          </Titre>
          <p className={`${styles.sousTitre} text-ink-muted`}>{sousTitre}</p>
        </div>
        <MotifZellige id={`zellige-${langue}`} />
      </div>

      <div className="relative grid grow grid-cols-1 md:grid-cols-3 gap-2.5 hero-steps-anim">
        {etapes.map((etape, i) => (
          <div key={etape.titre} className="flex md:block gap-3 items-start bg-surface border border-border rounded-2xl p-3.5 md:p-4">
            <div className="flex items-center gap-2 mb-0 md:mb-2.5">
              <span className="bg-accent text-white w-[26px] h-[26px] rounded-lg flex items-center justify-center text-xs font-black shrink-0">
                {i + 1}
              </span>
            </div>
            <div>
              <p className={`${styles.etape} font-black text-ink`}>{etape.titre}</p>
              <p className={`${styles.texte} text-ink-muted`}>{etape.texte}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * Bandeau hero : deux faces complètes, l'une en français, l'autre en arabe
 * (CONTRAT-V1, amendement 79). Composant serveur : les deux faces sont dans le
 * HTML, le français affiché d'abord, y compris sans JavaScript ; seul le cadre
 * qui les échange hydrate, cf. HeroAlternance. Le bandeau reste inline à
 * toutes les tailles.
 *
 * Charte Tadelakt (CONTRAT-V1 §8) : champ `accent-soft` — un plâtre très
 * légèrement teinté, pas un aplat vert — motif zellige à côté du titre,
 * segment de titre en `accent`. Les textes sont dans lib/textesAccueil.ts.
 */
export function HeroBand() {
  return (
    <HeroAlternance fr={<Face langue="fr" />} ar={<Face langue="ar" />}>
      {/*
       * Ligne de clôture du hero — RÉCUPÉRATION du lot 7 : ces deux entrées
       * vivaient dans le rail desktop supprimé par ce lot, et personne
       * n'avait décidé de les supprimer. Elles reviennent ici, qui est leur
       * place logique : le hero explique le concept en trois étapes, la
       * suite naturelle est d'en savoir plus ou de contribuer.
       *
       * Visibles en mobile ET en desktop, alors que le rail était
       * `hidden md:flex` — l'absence mobile était déjà un manque, pas une
       * décision.
       *
       * Libellé arabe repris VERBATIM du rail (git, Feed.tsx avant ce lot) :
       * `فيد و ستافيد`. Ce n'est pas « شارك دييل » — aucun libellé n'est
       * inventé ici.
       */}
      {/*
       * Ligne de clôture — MOBILE UNIQUEMENT (`md:hidden`) depuis le
       * 28/07/2026 : au-delà de md, la colonne latérale porte le CTA et le
       * lien concept à leur place d'origine (celle de main), et les garder
       * ici en ferait des doublons visibles côte à côte. Sous md il n'y a pas
       * de colonne — c'est le seul endroit où ces deux entrées existent, et
       * l'ancien rail ne les y a jamais offertes.
       *
       * Variante `brand` et NON `primary` : §8 règle 1 — une seule action
       * pleine par écran, et c'est « Soumettre un deal » dans l'en-tête, qui
       * est persistant là où ce hero se traverse une fois. Le rail d'origine
       * n'était pas non plus un aplat. Le lien concept reste un lien texte,
       * pour qu'il ne se confonde pas avec le bouton juste à côté.
       */}
      <div className="relative flex flex-col items-center gap-3 border-t border-accent-line pt-5 sm:flex-row sm:justify-center sm:gap-5 md:hidden">
        <Link
          href="/soumettre"
          aria-label="Partage un bon plan — soumettre un deal"
          className={buttonClasses({ variant: "brand", arabic: true })}
        >
          فيد و ستافيد
        </Link>
        <Link
          href="/concept"
          className="min-h-11 inline-flex items-center text-sm font-bold text-accent underline underline-offset-4 hover:text-accent-hi focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Le concept Fidwastafid
        </Link>
      </div>
    </HeroAlternance>
  );
}
