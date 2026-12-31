import type { Metadata } from "next";
import { SiteHeader } from "../../components/SiteHeader.js";
import { SiteFooter } from "../../components/SiteFooter.js";

/**
 * Page publique du robot (CONTRAT-V1 §3, 45ᵉ, 64ᵉ et 82ᵉ amendements, lots
 * BOT-1 et BOT-2). Texte fourni mot pour mot par Kamel, rien de plus : il est
 * comparé en entier par apps/pipeline/tests/bot-2.test.mjs. noindex, hors
 * sitemap, aucun lien depuis l'en-tête ou le pied de page : elle est atteinte
 * par l'URL du User-Agent « FidwastafidBot/1.0 (+https://fidwastafid.com/robot) ».
 */
export const metadata: Metadata = {
  title: "FidwastafidBot",
  alternates: { canonical: "/robot" },
  robots: { index: false, follow: false },
};

function Courriel() {
  return (
    <a href="mailto:contact@fidwastafid.com" className="text-accent font-bold hover:underline">contact@fidwastafid.com</a>
  );
}

export default function RobotPage() {
  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader />
      <main className="max-w-3xl mx-auto p-4">
        <div className="bg-surface rounded-2xl border border-border shadow-[0_1px_2px_rgba(26,24,21,0.05)] p-6 md:p-8 flex flex-col gap-4">
          <h1 className="text-2xl font-black">FidwastafidBot</h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            FidwastafidBot est le robot de Fidwastafid. Il consulte les pages de promotions et les catalogues publiés par les enseignes marocaines pour référencer leurs offres sur fidwastafid.com.
          </p>
          <h2 className="text-lg font-bold">Qui l&apos;exploite</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            FidwastafidBot est exploité par Kamal Lazrek, à titre particulier, en France. Contact : <Courriel />.
          </p>
          <h2 className="text-lg font-bold">À quoi il sert</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Fidwastafid est une plateforme communautaire gratuite qui aide les Marocains à trouver les bonnes affaires. Le robot réunit au même endroit les promotions publiées par les enseignes. Les visiteurs peuvent les rechercher, les parcourir et suivre l&apos;évolution des prix.
          </p>
          <p className="text-sm text-ink-muted leading-relaxed">
            FidwastafidBot est d&apos;abord un robot de recherche : il indexe les offres publiques des enseignes pour que les visiteurs de fidwastafid.com puissent les trouver avec le moteur de recherche du site, puis se rendre chez l&apos;enseigne. Il relève aussi les prix, pour afficher leur historique.
          </p>
          <h2 className="text-lg font-bold">Ce qu&apos;il lit</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Il lit uniquement des pages et des catalogues publics, pour y relever les informations des produits, notamment : nom, marque, description, prix, ancien prix, disponibilité, rayon, date de fin de promotion, photo et adresse de la page. Il ne se connecte à aucun compte, ne passe aucune commande et ne collecte aucune donnée personnelle.
          </p>
          <h2 className="text-lg font-bold">Ce que nous en faisons</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Chaque offre publiée affiche le nom de l&apos;enseigne et, quand il est disponible, un lien vers la page de l&apos;offre. L&apos;achat se fait chez l&apos;enseigne. Les prix relevés servent aussi à afficher l&apos;historique des prix. Nous n&apos;utilisons pas ces données pour entraîner des modèles d&apos;intelligence artificielle.
          </p>
          <h2 className="text-lg font-bold">Identification</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Il s&apos;identifie toujours sous le nom « FidwastafidBot/1.0 ». Toutes ses requêtes sont signées selon le protocole Web Bot Auth. Une requête qui ne peut pas être signée n&apos;est pas envoyée. Sa clé publique est publiée à l&apos;adresse https://fidwastafid.com/.well-known/http-message-signatures-directory. Ce répertoire est signé de nouveau à chaque demande et n&apos;est jamais mis en cache.
          </p>
          <h2 className="text-lg font-bold">Rythme</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            La collecte a lieu une fois par jour. Le dimanche, une lecture supplémentaire met à jour la liste des rayons d&apos;une enseigne. Il ne dépasse pas une requête par seconde sur un même site. Si votre fichier robots.txt indique un délai Crawl-delay plus long, il l&apos;applique.
          </p>
          <h2 className="text-lg font-bold">Fichier robots.txt</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Il lit le fichier robots.txt avant toute autre requête, puis le garde en mémoire pour la durée de la collecte, un jour au plus. S&apos;il existe des règles pour « FidwastafidBot », il suit uniquement celles-ci ; sinon, il suit les règles « User-agent: * ». Entre une règle Allow et une règle Disallow, la plus précise l&apos;emporte ; à égalité, Allow l&apos;emporte. Les caractères * et $ sont pris en compte.
          </p>
          <p className="text-sm text-ink-muted leading-relaxed">
            Si le fichier n&apos;existe pas, ou si le serveur répond que la demande n&apos;est pas valide (code 400), le site est considéré comme ouvert. S&apos;il est refusé ou en erreur, rien n&apos;est lu sur le site lors de cette lecture. S&apos;il ne répond pas dans le délai prévu, une seule nouvelle tentative a lieu au moins deux minutes plus tard ; si elle échoue aussi, rien n&apos;est lu lors de cette lecture. Une seconde lecture peut alors avoir lieu le même jour, depuis une autre machine. En cas de redirection, il suit dix redirections au plus et vérifie les règles robots.txt de chaque adresse avant de la lire.
          </p>
          <h2 className="text-lg font-bold">Refus et pannes</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Au premier refus (401, 403 ou vérification anti-robot), il arrête ses requêtes sur le site jusqu&apos;à la prochaine lecture programmée. Il ne contourne aucun blocage.
          </p>
          <p className="text-sm text-ink-muted leading-relaxed">
            En cas d&apos;erreur temporaire (429 ou 503), il attend en entier le délai Retry-After demandé, ou 10 secondes si aucun délai n&apos;est indiqué, puis réessaie. Une requête est réessayée deux fois au plus. Si l&apos;erreur persiste, ou si l&apos;attente demandée dépasse le temps disponible, il laisse le site jusqu&apos;à la prochaine lecture programmée. Les autres erreurs ne sont pas réessayées, sauf un fichier robots.txt sans réponse, comme indiqué plus haut.
          </p>
          <h2 className="text-lg font-bold">Limiter ou bloquer le robot</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Ajoutez une règle « User-agent: FidwastafidBot » à votre fichier robots.txt. Pour signaler un problème ou demander le retrait de vos offres, écrivez à <Courriel />.
          </p>
          <h2 lang="en" className="text-lg font-bold">In English</h2>
          <p lang="en" className="text-sm text-ink-muted leading-relaxed">
            FidwastafidBot is operated by Kamal Lazrek, a private individual based in France. It reads public promotion pages and catalogues of Moroccan retailers once a day, with one extra category update for one retailer on Sundays. Offers are listed and searchable on fidwastafid.com, with the retailer&apos;s name and a link to the offer page when available. FidwastafidBot is primarily a search crawler: it indexes retailers&apos; public offers so that visitors can find them through the search engine on fidwastafid.com and then go to the retailer&apos;s website. It also collects prices to display price history. All requests are signed with Web Bot Auth; a request that cannot be signed is not sent. The bot obeys robots.txt, including Crawl-delay, and sends at most one request per second per site. It stops at the first 401, 403 or bot challenge until the next scheduled run. On 429 or 503 it honors the full Retry-After value and retries at most twice; if the wait exceeds the time available, it leaves the site until the next scheduled run. It collects no personal data, and the data is not used to train AI models. Contact: <Courriel />.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
