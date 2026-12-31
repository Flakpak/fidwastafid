/**
 * TEXTES-1 (CONTRAT-V1, amendement 79) : bande défilante et bloc d'accueil, une langue à la fois. Textes attendus recopiés du
 * lot validé par Kamel le 30/12/2026, et non importés du code : c'est cette copie qui fait foi.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { HeroBand } from "../src/components/HeroBand.js";
import { Ticker } from "../src/components/Ticker.js";

let echecs = 0;
function check(nom: string, ok: boolean, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${nom}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) echecs++;
}

const BANDE = [
  "Un bon plan repéré ? Partage-le.",
  "لقيتي شي هميزة؟ ما تخليهاش ليك بوحدك",
  "Le prix, le magasin, la ville : c'est tout ce qu'il faut.",
  "شاركها مع الناس: الثمن، المحل والمدينة",
  "Vote : les meilleurs bons plans remontent.",
  "صوّت، واللي مزيانة كتطلع الفوق",
  "Partage, et fais profiter les autres.",
  "فيد الناس واستفيد معاهم",
];
const FACE_FR = [
  "Les meilleurs bons plans du Maroc,", "du nouveau chaque jour",
  "Partage les tiens, profite de ceux des autres.",
  "1", "Tu repères un bon plan", "En magasin ou en ligne. S'il t'a fait économiser, il peut servir à d'autres.",
  "2", "Tu le partages", "Le prix, le magasin, la ville : c'est tout ce qu'il faut. On vérifie, puis on publie.",
  "3", "La communauté vote", "Flèche vers le haut si ça vaut le coup, vers le bas sinon. Les mieux notés remontent.",
];
const FACE_AR = [
  "أحسن العروض فالمغرب،", "كل نهار كاين الجديد",
  "فيد الناس واستفيد معاهم",
  "1", "لقيتي شي هميزة؟", "فالمحل ولا فالأنترنت. إلا وفّرتي فيها، حتى غيرك يقدر يوفّر.",
  "2", "شاركها مع الناس", "الثمن، المحل والمدينة. كنتأكدو منها ومن بعد كننشروها.",
  "3", "الناس كتصوّت", "«ربح» إلا كانت كتستاهل، «خسارة» إلا ما كانتش. اللي عجبات الناس كتطلع الفوق.",
];

const decoder = (s: string) => s.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
/** Textes affichés, dans l'ordre, un par nœud de texte. */
const textes = (html: string) => decoder(html).split(/<[^>]+>/).filter((t) => t.trim() !== "");
const melange = (t: string) => /\p{Script=Latin}/u.test(t) && /\p{Script=Arabic}/u.test(t);
const egaux = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i]);

console.log("TEXTES-1 — bande défilante");
const bande = renderToStaticMarkup(<Ticker />);
const [lue = "", copie = ""] = bande.split('aria-hidden="true"');
check("huit messages identiques au lot validé, dans l'ordre", egaux(textes(lue.slice(0, lue.lastIndexOf("<"))), BANDE), JSON.stringify(textes(lue)));
check("seconde copie identique, en aria-hidden", bande.split('aria-hidden="true"').length === 2 && egaux(textes(copie.slice(copie.indexOf(">") + 1)), BANDE));
check("messages arabes : lang, dir, police arabe et couleur accent", (bande.match(/<span lang="ar-MA" dir="rtl" class="font-arabic text-accent /g) ?? []).length === 8);
check("aucun message ne mélange les deux alphabets", textes(bande).every((t) => !melange(t)));

console.log("\nTEXTES-1 — bloc d'accueil");
const bloc = renderToStaticMarkup(<HeroBand />);
const debutFr = bloc.indexOf('<div class="hero-face ');
const debutAr = bloc.indexOf('<div class="hero-face hero-face-cachee"');
const finAr = bloc.indexOf("<button");
check("les deux faces sont dans le HTML du serveur", debutFr >= 0 && debutAr > debutFr && finAr > debutAr);
const faceFr = bloc.slice(debutFr, debutAr);
const faceAr = bloc.slice(debutAr, finAr);
check("face française identique au lot validé", egaux(textes(faceFr), FACE_FR), JSON.stringify(textes(faceFr)));
check("face arabe identique au lot validé", egaux(textes(faceAr), FACE_AR), JSON.stringify(textes(faceAr)));
const ouvrante = (h: string) => h.slice(0, h.indexOf(">") + 1);
check("face française affichée d'abord : ni inert ni aria-hidden", !/inert|aria-hidden/.test(ouvrante(faceFr)));
check("face arabe cachée : inert, aria-hidden, lang et dir", ['inert=""', 'aria-hidden="true"', 'lang="ar-MA"', 'dir="rtl"'].every((a) => ouvrante(faceAr).includes(a)), ouvrante(faceAr));
check("un seul h1, dans la face française", (bloc.match(/<h1/g) ?? []).length === 1 && faceFr.includes("<h1"));
check("bouton « العربية » sur la face française, 44 px au moins", /<button[^>]*lang="ar-MA"[^>]*class="[^"]*min-h-11[^"]*"[^>]*>العربية<\/button>/.test(bloc));
check("aucun texte du bloc ne mélange les deux alphabets", textes(bloc).every((t) => !melange(t)));
check("ligne de clôture mobile hors des deux faces, inchangée", bloc.indexOf('href="/soumettre"') > finAr && bloc.includes(">فيد و ستافيد</a>") && bloc.includes(">Le concept Fidwastafid</a>"));
check("aucun attribut style (CSP)", !/ style=/.test(bande + bloc));

console.log("\nTEXTES-1 — anciens textes");
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f: string) => readFileSync(path.join(WEB, f), "utf8");
// Écrits en deux morceaux : cet essai est lui-même dans apps/web.
const ANCIEN_BOUTON = "شوف " + "الدييل";
const ANCIEN_TITRE = "partagés par " + "la communauté";
const ANCIEN_MOT = "لهم" + "يز";
const composants = ["src/components/Ticker.tsx", "src/components/HeroBand.tsx", "src/components/HeroAlternance.tsx", "src/lib/textesAccueil.ts"];
check("ancien mot absent de la bande et du bloc", composants.every((f) => !lire(f).includes(ANCIEN_MOT)));
const fichiers = ["src", "tests", "content", "scripts"].flatMap((d) =>
  readdirSync(path.join(WEB, d), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(tsx?|mjs|js|css|json|md)$/.test(e.name))
    .map((e) => path.relative(WEB, path.join(e.parentPath, e.name)))
);
const restes = fichiers.filter((f) => lire(f).includes(ANCIEN_BOUTON));
check(`ancien bouton absent d'apps/web (${fichiers.length} fichiers lus)`, fichiers.length > 100 && restes.length === 0, restes.join(", "));
const titres = fichiers.filter((f) => lire(f).includes(ANCIEN_TITRE));
check("ancien titre absent d'apps/web", titres.length === 0, titres.join(", "));

if (echecs > 0) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nTout est vert.");
