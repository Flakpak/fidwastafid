import type { Metadata } from "next";
import { SiteHeader } from "../../components/SiteHeader.js";
import { SiteFooter } from "../../components/SiteFooter.js";

/**
 * Page publique du robot (CONTRAT-V1 §3, quarante-cinquième amendement, lot
 * BOT-1). Texte fourni mot pour mot par Kamel, rien de plus. noindex, hors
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
            FidwastafidBot est le robot de Fidwastafid. Il consulte les pages de promotions et les catalogues publiés
            par les enseignes marocaines pour référencer leurs offres sur fidwastafid.com.
          </p>
          <p className="text-sm text-ink-muted leading-relaxed">
            Il respecte le fichier robots.txt de chaque site, ne dépasse pas une requête par seconde sur un même site
            et s&apos;identifie toujours sous le nom « FidwastafidBot/1.0 ». Ses requêtes sont signées selon le
            protocole Web Bot Auth.
          </p>
          <p className="text-sm text-ink-muted leading-relaxed">
            Pour limiter ou bloquer son accès à votre site, ajoutez une règle « User-agent: FidwastafidBot » à votre
            fichier robots.txt.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
