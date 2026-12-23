import type { Metadata } from "next";
import { SiteHeader } from "../../components/SiteHeader.js";
import { SiteFooter } from "../../components/SiteFooter.js";

/**
 * Page publique du robot (CONTRAT-V1 §3, 45ᵉ et 64ᵉ amendements, lots
 * BOT-1 et BOT-2). Texte fourni mot pour mot par Kamel, rien de plus ; chaque phrase
 * est éprouvée par apps/pipeline/tests/bot-2.test.mjs. noindex, hors
 * sitemap, aucun lien depuis l'en-tête ou le pied de page : elle est atteinte
 * par l'URL du User-Agent « FidwastafidBot/1.0 (+https://fidwastafid.com/robot) ».
 */
export const metadata: Metadata = {
  title: "FidwastafidBot",
  alternates: { canonical: "/robot" },
  robots: { index: false, follow: false },
};

export default function RobotPage() {
  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader />
      <main className="max-w-3xl mx-auto p-4">
        <div className="bg-surface rounded-2xl border border-border shadow-[0_1px_2px_rgba(26,24,21,0.05)] p-6 md:p-8 flex flex-col gap-4">
          <h1 className="text-2xl font-black">FidwastafidBot</h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            FidwastafidBot est le robot de Fidwastafid. Il consulte les pages de promotions et les catalogues publiés par les enseignes marocaines pour référencer leurs offres sur fidwastafid.com. Chaque offre renvoie vers le site de l&apos;enseigne.
          </p>
          <h2 className="text-lg font-bold">Identification</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Il s&apos;identifie toujours sous le nom « FidwastafidBot/1.0 ». Toutes ses requêtes sont signées selon le protocole Web Bot Auth. Une requête qui ne peut pas être signée n&apos;est pas envoyée.
          </p>
          <h2 className="text-lg font-bold">Rythme</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Il ne dépasse pas une requête par seconde sur un même site. Si votre fichier robots.txt indique un délai Crawl-delay plus long, il l&apos;applique.
          </p>
          <h2 className="text-lg font-bold">Fichier robots.txt</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Il lit le fichier robots.txt avant toute autre requête, puis le garde en mémoire pour la durée de la collecte, un jour au plus. S&apos;il existe des règles pour « FidwastafidBot », il suit uniquement celles-ci ; sinon, il suit les règles « User-agent: * ». Entre une règle Allow et une règle Disallow, la plus précise l&apos;emporte ; à égalité, Allow l&apos;emporte. Les caractères * et $ sont pris en compte.
          </p>
          <p className="text-sm text-ink-muted leading-relaxed">
            Si le fichier n&apos;existe pas, le site est considéré comme ouvert. S&apos;il est refusé, en erreur ou injoignable, rien n&apos;est lu sur le site ce jour-là. En cas de redirection, les règles de la page d&apos;arrivée sont vérifiées avant de la lire.
          </p>
          <h2 className="text-lg font-bold">Refus et pannes</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Au premier refus (401, 403 ou vérification anti-robot), il arrête ses requêtes sur le site jusqu&apos;à la collecte suivante. Il ne contourne aucun blocage. S&apos;il reçoit un délai Retry-After, il le respecte en entier. En cas de panne temporaire, il réessaie deux fois au plus.
          </p>
          <h2 className="text-lg font-bold">Limiter ou bloquer le robot</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Ajoutez une règle « User-agent: FidwastafidBot » à votre fichier robots.txt.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
