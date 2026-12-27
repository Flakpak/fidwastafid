import { OG_IMAGES_DEFAUT } from "../../lib/ogDefaut.js";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "../../components/SiteHeader.js";
import { SiteFooter } from "../../components/SiteFooter.js";

const DESCRIPTION =
  "Quelles données Fidwastafid conserve, ce que ton navigateur reçoit, où elles sont hébergées, et comment exercer tes droits (loi 09-08 et RGPD).";

export const metadata: Metadata = {
  title: "Confidentialité",
  description: DESCRIPTION,
  alternates: { canonical: "/confidentialite" },
  openGraph: { title: "Confidentialité — Fidwastafid", description: DESCRIPTION, url: "/confidentialite", images: OG_IMAGES_DEFAUT },
};

function Section({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-black">{titre}</h2>
      <div className="text-sm text-ink-muted leading-relaxed flex flex-col gap-2">{children}</div>
    </section>
  );
}

export default function ConfidentialitePage() {
  return (
    <div className="min-h-screen bg-surface-base text-ink">
      <SiteHeader />
      <main className="max-w-3xl mx-auto p-4">
        <div className="bg-surface rounded-2xl border border-border shadow-[0_1px_2px_rgba(26,24,21,0.05)] p-6 md:p-8 flex flex-col gap-6">
          <div>
            <h1 className="text-2xl font-black mb-1">Confidentialité</h1>
            <p className="text-sm text-ink-muted">
              Cette page explique simplement quelles données Fidwastafid conserve à ton sujet, ce que ton
              navigateur reçoit techniquement, où tout ça est hébergé, et comment garder la main dessus.
            </p>
          </div>

          <Section titre="Ce que tu nous confies">
            <p>Uniquement ce qui est nécessaire au fonctionnement du compte et de la communauté :</p>
            <ul className="list-disc pl-5 flex flex-col gap-1">
              <li>ton email, utilisé pour te connecter — jamais affiché publiquement ;</li>
              <li>ton pseudo et la couleur de ton avatar, affichés à côté de tes contributions ;</li>
              <li>l&apos;historique de tes contributions (deals partagés, votes, commentaires) ;</li>
              <li>
                le numéro WhatsApp d&apos;un vendeur, quand tu le renseignes en soumettant un bon plan — il
                n&apos;est publié sur la page du deal que si tu as explicitement coché l&apos;autorisation
                d&apos;affichage public au moment de la soumission ; sans cette case cochée, il reste visible
                uniquement par la modération. Tu peux demander son retrait à tout moment en{" "}
                <Link href="/contact" className="text-accent font-bold hover:underline">
                  contactant la modération
                </Link>{" "}
                ;
              </li>
              <li>
                ton adresse IP, une empreinte de ton email et le nombre de tes actions récentes, pour limiter les
                abus (par exemple des votes, commentaires, soumissions ou connexions en rafale) — effacés du site
                au bout d&apos;un jour environ.
              </li>
            </ul>
          </Section>

          <Section titre="Ce que ton navigateur reçoit">
            <p>Trois choses seulement, qui servent au fonctionnement du site :</p>
            <ul className="list-disc pl-5 flex flex-col gap-1">
              <li>
                <strong className="text-ink">un cookie de session</strong> (<code>fid_session</code>) une fois
                connecté — il porte ta connexion, rien d&apos;autre. Illisible en JavaScript, transmis
                uniquement en HTTPS, et supprimé quand ta session expire ;
              </li>
              <li>
                <strong className="text-ink">un brouillon de soumission</strong>, uniquement sur la page{" "}
                <Link href="/soumettre" className="text-accent font-bold hover:underline">
                  Soumettre un deal
                </Link>{" "}
                — gardé le temps de l&apos;onglet ouvert (stockage local du navigateur, jamais transmis à nos
                serveurs), effacé à la fermeture de l&apos;onglet ou une fois la soumission envoyée ;
              </li>
              <li>
                <strong className="text-ink">la liste que tu parcourais</strong>, pour te remettre au même endroit
                quand tu reviens d&apos;une offre — utilisée pendant 30 minutes au plus, jamais transmise à nos
                serveurs, effacée à la fermeture de l&apos;onglet.
              </li>
            </ul>
          </Section>

          <Section titre="Mesure d'audience">
            <p>
              Le site mesure sa fréquentation avec Cloudflare Web Analytics : nombre de visites, pages vues,
              provenance et pays. Cet outil ne dépose aucun cookie et ne suit pas les visiteurs d&apos;un site
              à l&apos;autre.
            </p>
          </Section>

          {/* Amendement 70 (CLICS-1) : textes validés mot pour mot par Kamel, français puis arabe. */}
          <Section titre="Clics vers les enseignes">
            <p>
              Quand tu ouvres une offre chez une enseigne, on enregistre l&apos;offre et son rang dans la page, le
              bouton utilisé, l&apos;heure, la page du site et sa langue, les filtres, le tri et les mots
              recherchés, le site ou la campagne d&apos;où tu viens, le type d&apos;appareil et le pays. On compte
              aussi combien de fois chaque offre est affichée. On n&apos;enregistre ni ton adresse IP ni ton
              compte : on ne sait pas qui a cliqué. Le détail est gardé 25 mois au plus sur le site, puis
              jusqu&apos;à 12 mois dans nos sauvegardes chiffrées.
            </p>
          </Section>
          <div lang="ar" dir="rtl" className="font-arabic">
            <Section titre="النقرات نحو المتاجر">
              <p>
                عندما تفتح عرضا عند متجر، نسجل العرض وترتيبه في الصفحة، والزر المستعمل، والساعة، وصفحة الموقع
                ولغتها، والفلاتر والترتيب المختار وكلمات البحث، والموقع أو الحملة التي جئت منها، ونوع الجهاز
                والبلد. ونحسب أيضا عدد مرات ظهور كل عرض. لا نسجل عنوان IP ولا حسابك: لا نعرف من نقر. نحتفظ
                بالتفاصيل 25 شهرا على الأكثر في الموقع، ثم حتى 12 شهرا في نسخنا الاحتياطية المشفرة.
              </p>
            </Section>
          </div>

          <Section titre="Vérification anti-robot">
            <p>
              Sur la page{" "}
              <Link href="/soumettre" className="text-accent font-bold hover:underline">
                Soumettre un deal
              </Link>{" "}
              uniquement, un widget Cloudflare Turnstile vérifie que ta soumission vient bien d&apos;une
              personne avant de l&apos;accepter. Cloudflare qualifie les signaux qu&apos;il recueille à cette
              fin (adresse IP, empreinte technique du navigateur) de « strictement nécessaires » à la détection
              de robots, et affirme ne pas pouvoir identifier directement une personne à partir d&apos;eux. Ce
              widget est un service tiers : ce qu&apos;il dépose exactement dans ton navigateur (cookie ou
              état technique) est régi par la politique de Cloudflare, pas par nous.
            </p>
          </Section>

          <Section titre="Où sont hébergées tes données">
            <p>
              Le site, sa base de données et ses images sont hébergés chez OVHcloud en Allemagne, dans
              l&apos;Union européenne. Une copie de l&apos;ancienne base, arrêtée au 22 décembre 2026, est
              conservée temporairement chez Supabase en Irlande, dans l&apos;Union européenne. Cloudflare
              assure la protection et la diffusion du site.
            </p>
          </Section>

          <Section titre="Ce qui n'est pas fait">
            <ul className="list-disc pl-5 flex flex-col gap-1">
              <li>pas de revente de données à des tiers ;</li>
              <li>pas de publicité ciblée, pas de traceur publicitaire ;</li>
              <li>pas de collecte de données démographiques (âge, genre, origine, etc.).</li>
            </ul>
          </Section>

          <Section titre="Durée de conservation">
            <p>
              Tes données sont conservées tant que ton compte existe. Si tu supprimes ton compte, ton email et
              ton pseudo disparaissent définitivement ; tes commentaires restent visibles mais deviennent
              anonymes (&laquo;&nbsp;Membre supprimé&nbsp;&raquo;), et tes deals déjà publiés restent en ligne
              sans attribution — ils profitent toujours à la communauté qui les a votés.
            </p>
            <p>
              Quand une donnée est effacée du site, une copie peut rester jusqu&apos;à 12 mois dans nos
              sauvegardes chiffrées. Elle ne sert qu&apos;à réparer le site en cas de panne.
            </p>
          </Section>

          <Section titre="Tes droits">
            <p>
              La loi marocaine 09-08 te donne le droit d&apos;accéder à tes données, de les rectifier, et de
              les faire effacer. Si tu résides dans l&apos;Union européenne, le RGPD s&apos;applique en plus et
              ajoute un droit d&apos;opposition, ainsi que le droit d&apos;introduire une réclamation auprès de
              l&apos;autorité de protection des données de ton pays de résidence.
            </p>
            <p>
              Tu peux exercer l&apos;accès, la rectification et l&apos;effacement directement, à tout moment,
              depuis{" "}
              <Link href="/compte" className="text-accent font-bold hover:underline">
                ton compte
              </Link>{" "}
              : consulter ton profil et tes contributions (accès), modifier ton pseudo ou ta couleur
              d&apos;avatar (rectification), ou supprimer ton compte (effacement). Pour l&apos;opposition ou
              toute autre question, tu peux{" "}
              <Link href="/contact" className="text-accent font-bold hover:underline">
                nous contacter directement
              </Link>
              .
            </p>
          </Section>

          <Section titre="Contact">
            <p>
              Une question sur tes données ? Fidwastafid est édité par Kamal Lazrek, à titre particulier, en
              France. Il est responsable du traitement et joignable à{" "}
              <Link href="/contact" className="text-accent font-bold hover:underline">
                contact@fidwastafid.com
              </Link>
              .
            </p>
          </Section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
