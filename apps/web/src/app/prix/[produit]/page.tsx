import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { dealUrlSlug } from "@fidwastafid/schemas";
import { FOYERS, TEXTES_PRIX } from "../../../../content/prix.js";
import { LIENS_PRIX, PRODUITS_PRIX, TITRE_VOIR_AUSSI, cheminPrix, type ProduitPrix } from "../../../../content/prixLiens.js";
import { JsonLd } from "../../../components/JsonLd.js";
import { SiteFooter } from "../../../components/SiteFooter.js";
import { SiteHeader } from "../../../components/SiteHeader.js";
import { CartePrix, PhotoPrix } from "../../../components/prix/CartePrix.js";
import { Foyer, Illustration } from "../../../components/prix/Dessins.js";
import { ListePromos } from "../../../components/prix/ListePromos.js";
import { formatPrix } from "../../../lib/format.js";
import { breadcrumbJsonLd, hubParSlug } from "../../../lib/hubs.js";
import { OG_IMAGES_DEFAUT } from "../../../lib/ogDefaut.js";
import {
  PAS_LISTE_PRIX,
  SEUIL_INDEXATION_PRIX,
  TAILLES,
  chiffresPage,
  dateEnLettres,
  libelleModele,
  lireTaille,
  lireVoir,
  tranchesPrix,
} from "../../../lib/pagesPrix.js";
import { SITE_URL } from "../../../lib/siteUrl.js";
import { nettoyerTitre } from "../../../lib/titre.js";
import { fetchOffresPrix } from "../../api/v1/_lib/pagesPrix.js";
import { CLASSE_ANTON } from "../../polices.js";

/**
 * /prix/[produit] — CONTRAT-V1 amendement 66 (lot SEO-9). Un seul modèle : textes dans
 * content/prix.ts, règles et chiffres dans lib/pagesPrix.ts. Tout produit hors liste → 404.
 */
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ produit: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const lireProduit = (brut: string): ProduitPrix | null => PRODUITS_PRIX.find((p) => p === brut) ?? null;
const promos = (n: number) => (n === 1 ? "1 promo" : `${n} promos`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const produit = lireProduit((await params).produit);
  if (!produit) notFound();
  const { titre, description } = TEXTES_PRIX[produit];
  const canonical = cheminPrix(produit);
  const offres = await fetchOffresPrix(produit);
  return {
    title: { absolute: titre },
    description,
    alternates: { canonical },
    ...(offres.length < SEUIL_INDEXATION_PRIX ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title: titre, description, url: canonical, type: "website", images: OG_IMAGES_DEFAUT },
  };
}

export default async function PagePrix({ params, searchParams }: Props) {
  const produit = lireProduit((await params).produit);
  if (!produit) notFound();
  const recherche = await searchParams;
  const t = TEXTES_PRIX[produit];
  const chemin = cheminPrix(produit);
  const offres = await fetchOffresPrix(produit);
  const chiffres = chiffresPage(offres);

  const tuiles = TAILLES.map((id) => {
    const duGroupe = offres.filter((o) => o.tuile === id);
    return { id, nom: t.tailles[id], nombre: duGroupe.length, moinsChere: duGroupe[0] };
  }).filter((x) => x.moinsChere);

  // Un filtre sans offre (ou inconnu) est ignoré : jamais de liste vide.
  const taille = lireTaille(recherche.taille);
  const active = tuiles.find((x) => x.id === taille) ?? null;
  const liste = active ? offres.filter((o) => o.tuile === active.id) : offres;
  const visibles = lireVoir(recherche.voir);
  const suite = `${chemin}?${active ? `taille=${active.id}&` : ""}voir=${visibles + PAS_LISTE_PRIX}#promo-${visibles + 1}`;

  const tranches = tranchesPrix(produit, offres.map((o) => o.prixPromo));
  const plusHaute = Math.max(1, ...tranches.map((x) => x.nombre));
  const electromenager = hubParSlug("electromenager")!;
  const ariane = [
    { nom: "Accueil", chemin: "/" },
    { nom: electromenager.categorie, chemin: `/categorie/${electromenager.slug}` },
    { nom: t.nom },
  ];

  return (
    <div className="px-page min-h-screen bg-surface-base text-ink">
      <JsonLd donnees={breadcrumbJsonLd(ariane)} />
      {offres.length > 0 && (
        <JsonLd
          donnees={{
            "@context": "https://schema.org",
            "@type": "ItemList",
            numberOfItems: offres.length,
            itemListElement: offres.map((o, i) => ({
              "@type": "ListItem",
              position: i + 1,
              url: new URL(`/deal/${dealUrlSlug(o.titre, o.publicId)}`, SITE_URL).toString(),
              name: nettoyerTitre(o.titre, o.enseigneNom),
            })),
          }}
        />
      )}
      <SiteHeader collant={false} />
      <main>
        <div className="px-haut">
          <div className="px-in">
            <div className="px-haut-texte">
              <nav aria-label="Fil d'Ariane" className="px-fil">
                <ol>
                  {ariane.map((m, i) => (
                    <li key={m.nom}>
                      {i > 0 && <span aria-hidden="true">›</span>}
                      {m.chemin ? <Link href={m.chemin}>{m.nom}</Link> : <span aria-current="page">{m.nom}</span>}
                    </li>
                  ))}
                </ol>
              </nav>
              <h1 className={CLASSE_ANTON}>
                {t.h1.map((morceau, i) => (
                  <Fragment key={morceau}>
                    {i > 0 && " "}
                    <span className={i > 0 ? "px-insecable" : undefined}>{morceau}</span>
                  </Fragment>
                ))}
              </h1>
              <p lang="ar-MA" dir="rtl" className="px-arabe font-arabic">
                {t.arabe}
              </p>
              <p className="px-intro">{t.intro}</p>
              {chiffres && (
                <div className="px-appel">
                  <a href="#promos">{chiffres.nombre === 1 ? "Voir la promo" : `Voir les ${chiffres.nombre} promos`}</a>
                  <span>
                    {chiffres.enseignes > 0 &&
                      (chiffres.enseignes === 1 ? "1 enseigne. " : `${chiffres.enseignes} enseignes comparées. `)}
                    Mis à jour le {dateEnLettres(chiffres.releve)}.
                  </span>
                </div>
              )}
            </div>
            <div className="px-haut-dessin">
              <Illustration produit={produit} texte={t.illustration} prixMin={chiffres?.min ?? null} />
            </div>
          </div>
        </div>

        <div className="px-in px-corps">
          {tuiles.length > 0 && (
            <section className="px-sec" aria-labelledby="px-tailles">
              <div>
                <h2 id="px-tailles">Prix par taille</h2>
                <p className="px-sous">Le moins cher de chaque taille. Touchez une taille pour voir ses promos.</p>
              </div>
              <div className="px-trois">
                {tuiles.map(({ id, nom, nombre, moinsChere }) => (
                  <Link
                    key={id}
                    href={id === active?.id ? `${chemin}#promos` : `${chemin}?taille=${id}#promos`}
                    prefetch={false}
                    aria-current={id === active?.id ? "true" : undefined}
                    className="px-tuile"
                  >
                    <PhotoPrix offre={moinsChere!} alt="" cote={108} />
                    <span>
                      <span className="px-tuile-nom">{nom}</span>
                      <span>dès</span>
                      <span className={`px-tuile-prix ${CLASSE_ANTON}`}>{formatPrix(moinsChere!.prixPromo)} DH</span>
                      <span className="line-clamp-2">{libelleModele(moinsChere!, t.unite)}</span>
                      <span className="px-tuile-nb">{promos(nombre)}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {liste.length > 0 && (
            <section id="promos" className="px-sec" aria-labelledby="px-promos">
              <div className="px-tete">
                <div>
                  <h2 id="px-promos">Toutes les promos</h2>
                  <p className="px-sous">
                    {promos(liste.length)}
                    {active && `, ${active.nom.toLowerCase()}`}, de la moins chère à la plus chère.
                  </p>
                </div>
                {active && (
                  <Link href={`${chemin}#promos`} prefetch={false} className="px-toutes">
                    Voir toutes les tailles
                  </Link>
                )}
              </div>
              <ListePromos
                key={`${active?.id ?? "toutes"}-${visibles}`}
                cartes={liste.map((o) => (
                  <CartePrix key={o.publicId} offre={o} />
                ))}
                ids={liste.map((o) => o.publicId)}
                visibles={visibles}
                pas={PAS_LISTE_PRIX}
                suite={suite}
              />
            </section>
          )}

          {chiffres && offres.length >= SEUIL_INDEXATION_PRIX && (
            <section className="px-budget" aria-labelledby="px-budget">
              <div>
                <h2 id="px-budget">Combien prévoir ?</h2>
                <p>
                  Aujourd&apos;hui, {chiffres.nombre} promos de {formatPrix(chiffres.min)} à {formatPrix(chiffres.max)} DH. La
                  moitié coûte {formatPrix(chiffres.mediane)} DH ou moins.
                </p>
              </div>
              <div
                className="px-graphe"
                role="img"
                aria-label={`Nombre de promos par prix : ${tranches.map((x) => `${x.nombre} ${x.lu}`).join(", ")}.`}
              >
                {tranches.map((x) => (
                  <div key={x.nom} className="px-tranche">
                    <span>{x.nom}</span>
                    <div>
                      {x.nombre > 0 && (
                        <svg width={`${((x.nombre / plusHaute) * 84).toFixed(2)}%`} height="24">
                          <rect width="100%" height="24" rx="4" />
                        </svg>
                      )}
                      <strong>{x.nombre}</strong>
                    </div>
                  </div>
                ))}
                <small>Nombre de promos dans chaque tranche de prix.</small>
              </div>
            </section>
          )}

          {t.blocArabe && chiffres && (
            <section lang="ar-MA" dir="rtl" className="px-bloc-arabe font-arabic" aria-labelledby="px-arabe">
              <h2 id="px-arabe">{t.blocArabe.titre}</h2>
              <p>
                {t.blocArabe.offres} <strong dir="ltr">{chiffres.nombre}</strong>. {t.blocArabe.mini}{" "}
                <strong dir="ltr">{formatPrix(chiffres.min)}</strong> {t.blocArabe.devise}. {t.blocArabe.maxi}{" "}
                <strong dir="ltr">{formatPrix(chiffres.max)}</strong> {t.blocArabe.devise}.
                <br />
                {t.blocArabe.source}
              </p>
            </section>
          )}

          <section className="px-sec" aria-labelledby="px-choisir">
            <h2 id="px-choisir">Bien choisir</h2>
            <div className="px-trois">
              {FOYERS.map((qui, i) => (
                <div key={qui} className="px-foyer">
                  <Foyer taille={i as 0 | 1 | 2} />
                  <p>
                    <span>{qui}</span> <strong>{t.foyers[i]}</strong>
                  </p>
                </div>
              ))}
            </div>
            <div className="px-trois px-conseils">
              {t.conseils.map((c) => (
                <p key={c.titre}>
                  <strong>{c.titre}</strong> {c.texte}
                </p>
              ))}
            </div>
            <div className="px-guides">
              <span>Pour aller plus loin, deux guides d&apos;associations de consommateurs :</span>
              {t.guides.map((g) => (
                <a key={g.href} href={g.href} target="_blank" rel="noopener" className="px-lien">
                  {g.nom} {"↗\uFE0E"}
                </a>
              ))}
            </div>
          </section>

          <section className="px-sec" aria-labelledby="px-questions">
            <h2 id="px-questions">Questions fréquentes</h2>
            <div className="px-questions">
              {t.questions.map((q, i) => (
                <details key={q.question} open={i === 0}>
                  <summary>{q.question}</summary>
                  <p>{q.reponse}</p>
                </details>
              ))}
            </div>
          </section>

          <section className="px-aussi" aria-labelledby="px-aussi">
            <h2 id="px-aussi">{TITRE_VOIR_AUSSI}</h2>
            {t.voirAussi.map((p) => (
              <Link key={p} href={cheminPrix(p)} prefetch={false} className="px-lien">
                {LIENS_PRIX[p]}
              </Link>
            ))}
          </section>
        </div>
      </main>
      {chiffres && (
        <p className="px-releve">
          Prix relevés sur les sites des enseignes. Dernière mise à jour : {dateEnLettres(chiffres.releve, true)}.
        </p>
      )}
      <SiteFooter />
    </div>
  );
}
