"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Deal, VoteSens } from "@fidwastafid/schemas";
import { DealCard } from "../components/DealCard.js";
import { construireParamsFeed, fusionnerSansDoublon, messageErreurFeed } from "../lib/feedPagination.js";
import {
  ANCRE_RESULTATS,
  FILTRES_PAR_DEFAUT,
  ecrireFiltresUrl,
  filtresParDefaut,
  lireFiltresUrl,
  nbFiltresActifs,
  normaliserFiltres,
  resumeFiltres,
  type EtatFiltres,
  type LienCategorieFiltre,
  type LienEvenementFiltre,
} from "../lib/filtresFeed.js";
import { BarreFiltres } from "./BarreFiltres.js";
import { ColonneFiltres } from "./ColonneFiltres.js";
import { FeuilleFiltres, type SectionFeuille } from "./FeuilleFiltres.js";
import { CONTENEUR, MARGES_CONTENU } from "./controlesFiltres.js";
import { useTotalResultats } from "./useTotalResultats.js";


/** Délai avant qu'une frappe dans le champ de recherche ne parte au serveur.
 *  La recherche est un filtre serveur depuis le lot 7 : sans ce délai, chaque
 *  caractère déclencherait une requête de liste ET une de compteurs. */
const DELAI_RECHERCHE_MS = 350;

export function Feed({
  initialDeals,
  initialCursor,
  initialFiltres,
  initialTotal,
  hero,
  estConnecte,
  liensCategories,
  categorieFigee = "",
  lienEvenement = null,
  evenement = null,
  initialComplement = [],
}: {
  /** Catégories du filtre, rendues en liens `/categorie/[slug]` (lot
   *  SEO-3b) — calculées serveur : celles qui ont au moins 1 deal actif. */
  liensCategories: LienCategorieFiltre[];
  /** Page catégorie : la catégorie vient du chemin, pas de l'URL ni de
   *  l'état client. Elle reste appliquée quoi qu'il arrive (réinitialiser,
   *  retour arrière) et n'est jamais écrite en paramètre. "" = accueil. */
  categorieFigee?: string;
  /** Page événement (amendement 54) : mêmes filtres et même pagination ; les
   *  offres rattachées, puis le complément après son séparateur. */
  evenement?: { slug: string; titreAnnonces: React.ReactNode; titreAutres: React.ReactNode; vide: string } | null;
  initialComplement?: (Deal & { vuLe?: string | null })[];
  /** Entrée ponctuelle du filtre (Black Friday en saison, accueil). */
  lienEvenement?: LienEvenementFiltre | null;
  initialDeals: (Deal & { vuLe?: string | null })[];
  /** Curseur de la page suivante, tel que renvoyé par l'API — `null` si la
   *  première page épuise déjà la liste. */
  initialCursor: string | null;
  /** Filtres lus dans l'URL par le rendu serveur : un feed filtré partagé
   *  s'ouvre déjà filtré, sans passe client. */
  initialFiltres: EtatFiltres;
  initialTotal: number | null;
  /** Rendu AU-DESSUS de la barre de filtres, donc au-dessus du contenu
   *  collant : le hero et ses trois cartes restent en haut de page. */
  hero: React.ReactNode;
  /** Calculé serveur (`resolveCurrentUser()`, page.tsx) — jamais déduit côté
   *  client. Un visiteur anonyme (`false`) n'émet AUCUNE requête vers
   *  `/api/v1/deals/mes-votes` : coût strictement nul (CONTRAT-V1 §4,
   *  seizième amendement conscient). */
  estConnecte: boolean;
}) {
  const [deals, setDeals] = useState(initialDeals);
  const [complement, setComplement] = useState(initialComplement);
  const slugEvenement = evenement?.slug ?? null;
  /** Curseur courant. Retransmis verbatim à l'API : il encode `asOf` (fige le
   *  classement pendant la navigation), `publicId` (départage les ex æquo) et
   *  la signature des filtres qui l'ont produit. */
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [filtres, setFiltres] = useState<EtatFiltres>(initialFiltres);
  /** Valeur immédiate du champ de recherche — `filtres.q` ne la reçoit
   *  qu'après le délai de frappe. */
  const [saisie, setSaisie] = useState(initialFiltres.q);
  /** La feuille retient AUSSI son déclencheur : c'est sur lui que le focus
   *  revient à la fermeture, et il n'est plus identifiable une fois la
   *  feuille ouverte (`showModal()` déplace le focus à l'intérieur). */
  const [feuille, setFeuille] = useState<{ section: SectionFeuille; declencheur: HTMLElement | null } | null>(null);
  const resumeRef = useRef<HTMLDivElement>(null);
  const sentinelleRef = useRef<HTMLDivElement>(null);
  /** Barre collée en haut du cadre — pilote la seule ombre, rien d'autre. */
  const [epinglee, setEpinglee] = useState(false);

  const total = useTotalResultats(filtres, initialTotal, slugEvenement);

  /**
   * Le bouton « Charger plus » est rendu par le SSR mais ne répond qu'une fois
   * React monté. Sur une connexion mobile lente — l'essentiel de l'audience —
   * cette fenêtre est bien réelle : un clic pendant celle-ci ne fait rien, et
   * le bouton paraît cassé. Il est donc `disabled` jusqu'au montage. Un bouton
   * visiblement inactif est honnête ; un bouton actif qui ne répond pas ne
   * l'est pas.
   *
   * `useSyncExternalStore` plutôt qu'un `setState` dans un effet : c'est la
   * sonde d'hydratation canonique (`false` au rendu serveur, `true` côté
   * client), sans passe de rendu supplémentaire et sans déroger à la règle
   * `react-hooks/set-state-in-effect`. Le store ne change jamais après
   * l'hydratation, d'où un abonnement vide.
   */
  const monte = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  /**
   * Applique un état de filtres ET l'écrit dans l'URL (étape 8) : le retour
   * arrière du navigateur redevient fonctionnel, et un feed filtré se partage
   * tel quel. `pushState` natif plutôt que `router.push` — Next 15 le prend en
   * charge explicitement pour ce cas, et il évite un aller-retour RSC complet
   * alors que la liste est déjà rechargée en fetch ci-dessous.
   */
  const appliquer = useCallback(
    (next: EtatFiltres) => {
      // Page catégorie : la catégorie du chemin s'impose, et ne s'écrit pas
      // en paramètre (la canonical reste /categorie/[slug] sans paramètre).
      const normalise = normaliserFiltres(categorieFigee ? { ...next, categorie: categorieFigee } : next);
      setFiltres(normalise);
      setSaisie(normalise.q);
      const pourUrl = categorieFigee ? { ...normalise, categorie: "" } : normalise;
      window.history.pushState(null, "", `${window.location.pathname}${ecrireFiltresUrl(pourUrl)}`);
    },
    [categorieFigee]
  );

  /** La sentinelle sort du cadre par le haut <=> la barre est collée. */
  useEffect(() => {
    const sentinelle = sentinelleRef.current;
    if (!sentinelle) return;
    const observateur = new IntersectionObserver(
      ([entree]) => setEpinglee(!!entree && !entree.isIntersecting),
      { threshold: 0 }
    );
    observateur.observe(sentinelle);
    return () => observateur.disconnect();
  }, []);

  /** Retour/avance du navigateur : l'URL redevient la source de vérité. */
  useEffect(() => {
    const onPop = () => {
      const lu = lireFiltresUrl(new URLSearchParams(window.location.search));
      const depuisUrl = categorieFigee ? { ...lu, categorie: categorieFigee } : lu;
      setFiltres(depuisUrl);
      setSaisie(depuisUrl.q);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [categorieFigee]);

  /** Frappe -> filtre serveur, après un temps de pause. */
  useEffect(() => {
    const q = saisie.trim();
    if (q === filtres.q) return;
    const timer = setTimeout(() => appliquer({ ...filtres, q }), DELAI_RECHERCHE_MS);
    return () => clearTimeout(timer);
  }, [saisie, filtres, appliquer]);

  /** Le premier rendu a déjà les données SSR (mêmes filtres) — refetch uniquement quand un filtre change réellement. */
  const premierRendu = useRef(true);
  const cleFiltres = construireParamsFeed({ ...filtres, evenement: slugEvenement }).toString();

  useEffect(() => {
    if (premierRendu.current) {
      premierRendu.current = false;
      return;
    }

    // Un changement de filtre en cours de scroll ramène le haut de la liste
    // filtrée sous le bloc collant — sinon l'utilisateur reste au milieu
    // d'une liste qui vient de changer sous ses yeux. La cible est la
    // SENTINELLE : c'est le dernier élément AU-DESSUS du bloc collant à avoir
    // une position propre dans le document. Viser le bloc lui-même ne ferait
    // rien dès qu'il est épinglé, puisqu'il est déjà en haut du cadre.
    sentinelleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

    let cancelled = false;
    setChargement(true);
    setErreur(null);
    // Le curseur du jeu de filtres PRÉCÉDENT est abandonné immédiatement : il
    // pointe une position dans une liste qui n'existe plus. Le serveur le
    // refuserait de toute façon (signature de filtres embarquée dans le
    // curseur), mais rien ne doit dépendre de cette seconde ligne de défense.
    setCursor(null);

    void (async () => {
      try {
        const res = await fetch(`/api/v1/deals?${cleFiltres}`);
        if (!res.ok) {
          // Jamais un `catch` muet qui laisserait la liste précédente en place
          // en faisant comme si de rien n'était (incident du 26/07/2026) : le
          // statut part dans les logs, l'utilisateur voit un message et peut
          // relancer.
          console.error(`[feed] filtrage échoué — HTTP ${res.status} sur ${cleFiltres}`);
          if (!cancelled) setErreur(messageErreurFeed(res.status));
          return;
        }
        const body = (await res.json()) as { data: Deal[]; nextCursor: string | null; complement?: Deal[] };
        if (cancelled) return;
        // Changement de filtre = nouvelle liste, donc nouveau curseur.
        setDeals(body.data);
        setComplement(body.complement ?? []);
        setCursor(body.nextCursor);
      } catch (err) {
        console.error("[feed] filtrage échoué — erreur réseau", err);
        if (!cancelled) setErreur(messageErreurFeed());
      } finally {
        if (!cancelled) setChargement(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cleFiltres]);

  /**
   * État voté persistant (CONTRAT-V1 §4, seizième amendement conscient) —
   * batché, jamais un appel par carte. `idsConnus` (state, pas une ref : lu
   * au rendu ci-dessous) retient les `publicId` déjà résolus (votés OU
   * non — l'absence d'une clé dans `mesVotes` une fois `idsConnus` SIGNIFIE
   * « non voté », jamais « pas encore su ») : sans cette distinction, un
   * deal réellement voté pourrait recevoir `null` (non voté) avant que la
   * vraie réponse n'arrive, et `CardVote` — qui n'applique `monVote` qu'UNE
   * fois — figerait ce faux négatif. `idsInterrogesRef` (une vraie ref,
   * jamais lue au rendu) évite seulement de redemander deux fois le même id
   * si l'effet se rejoue. Se déclenche au montage ET après chaque « Charger
   * plus » (nouveaux `publicId` uniquement). Anonyme (`estConnecte` faux) :
   * cet effet ne fait RIEN, aucune requête n'est jamais émise.
   */
  const [mesVotes, setMesVotes] = useState<Record<string, VoteSens>>({});
  const [idsConnus, setIdsConnus] = useState<Set<string>>(new Set());
  const idsInterrogesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!estConnecte) return;
    const manquants = [...deals, ...complement].map((d) => d.publicId).filter((id) => !idsInterrogesRef.current.has(id));
    if (manquants.length === 0) return;
    for (const id of manquants) idsInterrogesRef.current.add(id);

    void (async () => {
      try {
        const res = await fetch(`/api/v1/deals/mes-votes?ids=${manquants.join(",")}`);
        // Best-effort : un échec laisse simplement ces deals « non voté »
        // (comportement identique à avant ce lot), jamais une erreur
        // bloquante — l'état voté persistant est un confort, pas une
        // garantie fonctionnelle critique. Les ids restent alors ABSENTS de
        // `idsConnus` : un futur rendu (ex. après un nouveau montage) peut
        // les redemander plutôt que les figer « non voté » à tort.
        if (!res.ok) {
          for (const id of manquants) idsInterrogesRef.current.delete(id);
          return;
        }
        const body = (await res.json()) as { votes: Record<string, VoteSens> };
        setMesVotes((prev) => ({ ...prev, ...body.votes }));
        setIdsConnus((prev) => {
          const next = new Set(prev);
          for (const id of manquants) next.add(id);
          return next;
        });
      } catch {
        for (const id of manquants) idsInterrogesRef.current.delete(id);
      }
    })();
  }, [deals, complement, estConnecte]);

  /**
   * Page suivante — le curseur est réémis tel quel, jamais reconstruit. Les
   * résultats sont fusionnés en écartant les `publicId` déjà présents : un
   * curseur mal départagé republierait des lignes sans lever d'erreur.
   */
  const chargerPlus = useCallback(async () => {
    if (!cursor || chargement) return;
    setChargement(true);
    setErreur(null);
    const params = construireParamsFeed({ ...filtres, cursor, evenement: slugEvenement });
    try {
      const res = await fetch(`/api/v1/deals?${params.toString()}`);
      if (!res.ok) {
        console.error(`[feed] page suivante échouée — HTTP ${res.status}`);
        setErreur(messageErreurFeed(res.status));
        return;
      }
      const body = (await res.json()) as { data: Deal[]; nextCursor: string | null };
      setDeals((prev) => fusionnerSansDoublon(prev, body.data));
      setCursor(body.nextCursor);
    } catch (err) {
      console.error("[feed] page suivante échouée — erreur réseau", err);
      setErreur(messageErreurFeed());
    } finally {
      setChargement(false);
    }
  }, [cursor, chargement, filtres, slugEvenement]);

  const reinitialiser = useCallback(() => appliquer({ ...FILTRES_PAR_DEFAUT }), [appliquer]);
  /** Stables : la feuille les garde en dépendances d'effet, une identité
   *  changeante rejouerait l'effet (et son retour de focus) à chaque rendu. */
  const fermerFeuille = useCallback(() => setFeuille(null), []);
  const ouvrirFeuille = useCallback(
    (section: SectionFeuille, declencheur: HTMLElement) => setFeuille({ section, declencheur }),
    []
  );

  // La catégorie d'une page catégorie n'est pas un filtre « actif » au sens
  // du badge ni de « Réinitialiser » : c'est la page elle-même.
  const nbActifs = nbFiltresActifs(categorieFigee ? { ...filtres, categorie: "" } : filtres);
  const resume = resumeFiltres(filtres);
  // Même raison que nbActifs : sur une page catégorie vide sans autre filtre,
  // « Élargir » ramènerait à la même page — c'est un feed vide, pas une
  // recherche infructueuse.
  const parDefaut = filtresParDefaut(categorieFigee ? { ...filtres, categorie: "" } : filtres);
  const Principal = evenement ? "div" : "main";
  const carte = (deal: Deal & { vuLe?: string | null }) => (
    <DealCard
      key={deal.publicId}
      deal={deal}
      variant={evenement ? "evenement" : undefined}
      vuLe={deal.vuLe}
      monVote={estConnecte && idsConnus.has(deal.publicId) ? (mesVotes[deal.publicId] ?? null) : undefined}
    />
  );


  return (
    <>
      {/*
       * Grille reprise de main À L'IDENTIQUE : colonne latérale de 220px au
       * BORD GAUCHE DE LA FENÊTRE (aucun conteneur centré, aucune largeur
       * maximale qui laisserait des marges vides des deux côtés), contenu
       * dans le reste. Le hero est DANS la colonne de contenu, à droite de la
       * colonne latérale — pas au-dessus d'elle.
       */}
      <div className="md:grid md:grid-cols-[220px_1fr] md:items-start">
        {/*
         * Colonne latérale — panneau `surface` (blanc, pas le plâtre de la
         * page), filet à droite, pleine hauteur, son propre défilement.
         * Traitement visuel et positionnement REPRIS DE MAIN sans
         * modification ; seul le contenu change.
         *
         * Seul écart, imposé : `top-0`/`h-screen` au lieu du `top-[70px]`/
         * `h-[calc(100vh-70px)]` de main. Cet offset compensait un en-tête
         * alors collant ; l'en-tête ne colle plus, et le conserver rouvrirait
         * en haut de la colonne exactement la bande de 70px par laquelle le
         * feed passait — le bug d'origine de ce lot.
         */}
        <aside className="hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen md:overflow-y-auto bg-surface border-r border-border py-5">
          <ColonneFiltres
            filtres={filtres}
            liensCategories={liensCategories}
            lienEvenement={lienEvenement}
            nbActifs={nbActifs}
            onChange={(patch) => appliquer({ ...filtres, ...patch })}
            onReinitialiser={reinitialiser}
            categoriesEnBoutons={evenement !== null}
          />
        </aside>

        <div className={CONTENEUR}>
          <div className={`${MARGES_CONTENU} pt-4`}>{hero}</div>

          {/* Sentinelle d'épinglage : 1px juste au-dessus du bloc. Quand elle
              quitte le haut du cadre, le bloc est collé — c'est le seul moyen
              portable de le savoir (il n'existe pas de sélecteur `:stuck`
              largement disponible). Purement visuel : l'ombre en dépend,
              jamais le collage lui-même. */}
          <div ref={sentinelleRef} aria-hidden="true" className="h-px" />
          {/*
           * UN SEUL bloc collant pour la colonne de contenu : la recherche,
           * et rien d'autre. `top-0`, fond OPAQUE.
           *
           * Le bloc va d'un BORD À L'AUTRE de la colonne et porte les marges
           * à l'intérieur (`MARGES_CONTENU`), les mêmes que `<main>`. Deux
           * raisons, et les deux comptent : son fond opaque couvre alors
           * toute la largeur — sinon il reste de chaque côté une bande non
           * peinte où le feed défile visiblement à côté du bloc — et son
           * contenu s'aligne au pixel sur les cartes, par construction et non
           * par deux valeurs à garder en phase.
           *
           * Le rembourrage supérieur est lui aussi À L'INTÉRIEUR (`pt-4`) :
           * avec un `top-16px` ou une marge externe, il resterait une bande
           * de 16px où le contenu défile au-dessus du bloc. C'était le bug
           * d'origine, et aucune valeur de décalage n'existe donc dans cette
           * page — ni ici, ni sur la colonne, ni sur l'en-tête (qui ne colle
           * plus du tout).
           *
           * Fond `surface-base` sans transparence ni flou : sur iOS un fond
           * translucide laisse voir le contenu en transit. Filet en bas du
           * bloc, et ombre une fois épinglé seulement.
           */}
          <div
            className={`sticky top-0 z-20 border-b border-border bg-surface-base ${MARGES_CONTENU} py-4 transition-shadow duration-[130ms] motion-reduce:transition-none ${
              epinglee ? "shadow-[0_2px_10px_-4px_rgba(26,24,21,0.30)]" : ""
            }`}
          >
            <BarreFiltres saisie={saisie} nbActifs={nbActifs} onSaisie={setSaisie} onOuvrir={ouvrirFeuille} />
          </div>

          {/*
           * Le compteur de résultats VISIBLE est retiré. Son annonce, elle,
           * est reportée ici : sans région live, un changement de filtre
           * devenait imperceptible au lecteur d'écran — la liste se
           * remplaçait en silence, sans qu'aucun élément focalisé ne bouge.
           * Cette région ne coûte aucune place à l'écran et dit la seule
           * chose utile : combien de deals répondent aux filtres.
           *
           * Elle porte aussi l'ancre de repli du focus à la fermeture de la
           * feuille (`ANCRE_RESULTATS`) — le focus y atterrit et l'annonce
           * est lue, ce qui est précisément l'information attendue après
           * avoir appliqué des filtres.
           */}
          <div
            ref={resumeRef}
            id={ANCRE_RESULTATS}
            tabIndex={-1}
            aria-live="polite"
            className="sr-only"
          >
            {total === null ? "" : `${total === 1 ? "1 deal" : `${total} deals`}${resume.length > 0 ? ` — ${resume.join(", ")}` : ""}`}
          </div>

          <Principal className={`${MARGES_CONTENU} py-4`}>
            <div className="flex flex-col gap-3">
            {deals.length === 0 && complement.length === 0 && !chargement && !erreur && (
              // État vide EXPLIQUÉ : ce qui a été filtré, et de quoi élargir.
              // Sans filtre actif, le message d'origine est conservé — c'est
              // un feed réellement vide, pas une recherche infructueuse.
              <div className="py-16 text-center">
                {parDefaut ? (
                  <p className="text-ink-muted">{evenement ? evenement.vide : <>Aucun bon plan pour l&apos;instant.</>}</p>
                ) : (
                  <>
                    <p className="text-ink-muted">
                      Aucun deal ne correspond {resume.length > 0 ? `à ${resume.join(" · ")}` : "à cette recherche"}.
                    </p>
                    <button
                      type="button"
                      onClick={reinitialiser}
                      className="mt-3 min-h-11 rounded-full border border-border-strong bg-surface px-5 text-sm font-bold text-ink hover:bg-surface-subtle"
                    >
                      Élargir : voir tous les deals
                    </button>
                  </>
                )}
              </div>
            )}
            {!evenement && deals.map(carte)}
            {evenement && deals.length > 0 && (
              <div id="bloc-annonces" className="flex flex-col gap-3">
                {evenement.titreAnnonces}
                {deals.map(carte)}
              </div>
            )}
            {evenement && complement.length > 0 && (
              <div id="bloc-autres" className="flex flex-col gap-3">
                {evenement.titreAutres}
                {complement.map(carte)}
              </div>
            )}
          </div>

          {/* Échec de chargement — message honnête + reprise. Jamais un
              silence : avant ce lot, un rechargement en échec laissait la
              liste précédente à l'écran sans rien signaler. */}
          {erreur && (
            <div
              role="alert"
              className="mt-4 flex flex-col items-center gap-2 rounded-xl border border-warn/40 bg-surface p-4 text-sm"
            >
              <p className="text-center font-bold text-warn">{erreur}</p>
              <button
                type="button"
                onClick={() => void chargerPlus()}
                disabled={chargement}
                className="rounded-full border border-border-strong bg-surface px-4 py-2 text-xs font-bold text-ink hover:bg-surface-subtle disabled:opacity-50"
              >
                Réessayer
              </button>
            </div>
          )}

          {/* « Charger plus » — bouton et non scroll infini : le pied de page
              porte les mentions CNDP et loi 09-08, un scroll infini les rendrait
              inatteignables. Disparaît quand l'API ne renvoie plus de curseur. */}
          {cursor && !erreur && (
            <div className="flex justify-center py-6">
              <button
                type="button"
                onClick={() => void chargerPlus()}
                disabled={!monte || chargement}
                aria-busy={chargement}
                className="min-h-11 rounded-full border border-border-strong bg-surface px-6 py-2 text-sm font-bold text-ink hover:bg-surface-subtle disabled:cursor-default disabled:opacity-50"
              >
                {chargement ? "Chargement…" : "Charger plus de deals"}
              </button>
            </div>
          )}

          {/* Fin de liste explicite : sans elle, l'absence de bouton est
              ambiguë (fin réelle ou bouton disparu ?). */}
            {!evenement && !cursor && !erreur && deals.length > 0 && (
              <p className="py-6 text-center text-xs text-ink-subtle">Tu as vu tous les bons plans du moment.</p>
            )}
          </Principal>
        </div>
      </div>

      {/* Montée UNIQUEMENT à l'ouverture, et remontée à chaque changement de
          section : le brouillon de la feuille repart donc toujours des
          filtres appliqués, sans effet de réinitialisation à maintenir. */}
      {feuille && (
        <FeuilleFiltres
          key={feuille.section}
          section={feuille.section}
          declencheur={feuille.declencheur}
          filtres={filtres}
          liensCategories={liensCategories}
          lienEvenement={lienEvenement}
          totalInitial={total}
          evenement={slugEvenement}
          onFermer={fermerFeuille}
          onAppliquer={appliquer}
        />
      )}
    </>
  );
}
