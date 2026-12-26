// Parcours Bringo sans paramètre (lot SRC-1). Aucun réseau.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  aUneSuite, chargerListe, DUREE_MAX_MS, lireListe, lireRoulement, MAGASIN, MAX_AGE_JOURS, MAX_PAGES, MAX_ROULEMENT, parcourir, preparerParcours, rayonsDuJour,
} from "../scraper-bringo.mjs";
import { BUDGET_SOURCE_MS, creerBudgetTemps } from "../robots.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const B = "https://www.bringo.ma/fr_MA/store/s/";
const produit = (id, prix, avant) =>
  `<div class="box-product" data-cnstrc-item-name="Produit ${id}"><a href="/fr_MA/s/products/p/${id}" onclick='f({"price":${prix},"initial_price":${avant},"discount":0})'></a></div>`;

console.log("Bringo — parcours");
const p = preparerParcours([`${B}a?limit=100`, `${B}a?page=2&limit=100`, `${B}a`, `${B}b?sorting=x#y`]);
check("paramètres retirés, doublons fusionnés", p.pages.join() === `${B}a,${B}b` && !p.tronque);
const trop = preparerParcours(Array.from({ length: MAX_PAGES + 1 }, (_, i) => B + i));
check("plafond conservé", trop.pages.length === MAX_PAGES && trop.tronque);
const lignes = readFileSync(new URL("../bringo-categories.txt", import.meta.url), "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
check("bringo-categories.txt : aucune URL à paramètre", lignes.length > 0 && lignes.every((l) => !new URL(l).search));

const lues = [];
const r = await parcourir([`${B}a?page=2`, `${B}b`, `${B}c`], {
  pause: async () => {},
  lirePage: async (url) => {
    lues.push(url);
    if (url.endsWith("/b")) throw new Error("HTTP 500");
    return produit(1, 8000, 10000) + (url.endsWith("/c") ? produit(2, 5000, 5000) : "");
  },
});
check("aucune requête avec paramètre", lues.length === 3 && lues.every((u) => !u.includes("?")));
check("une page en échec n'arrête pas les autres", r.interrompu && lues.at(-1) === `${B}c`);
check("anti-boucle : produit déjà vu compté une fois", r.tous.length === 2 && r.lus === 3);
check("prix et prix barré en dirhams", r.tous[0].prix_promo === 80 && r.tous[0].prix_normal === 100);
check("rayon sans suite → plafond non atteint", r.plafondAtteint === false);
check("rayon paginé → suite détectée", aUneSuite('<a href="/x?page=2">') && aUneSuite('<a href="/x?limit=20&amp;page=2">') && !aUneSuite('<a href="/x?limit=20">'));

console.log("Bringo — roulement (SOURCES-2)");
const JOUR = 86_400_000;
const debut = Date.parse("2026-12-26T05:07:00Z");
const reste = Array.from({ length: 300 }, (_, i) => `r${i}`);
const semaine = [0, 1, 2, 3, 4].map((j) => rayonsDuJour(reste, debut + j * JOUR));
check("60 rayons par jour, tous lus une fois en 5 jours", semaine.every((l) => l.length === MAX_ROULEMENT) && new Set(semaine.flat()).size === 300);
check("même jour, même choix", rayonsDuJour(reste, debut + 3_600_000).join() === semaine[0].join());
const impair = Array.from({ length: 301 }, (_, i) => `r${i}`);
check("nombre non multiple de 60 : tout est lu en 6 jours, 60 rayons distincts par jour", (() => {
  const jours = [0, 1, 2, 3, 4, 5].map((j) => rayonsDuJour(impair, debut + j * JOUR));
  return new Set(jours.flat()).size === 301 && jours.every((l) => new Set(l).size === 60);
})());
check("60 rayons ou moins : tous, chaque jour", rayonsDuJour(["a", "b"], debut).join() === "a,b" && rayonsDuJour([], debut).length === 0);
const cent20 = Array.from({ length: 130 }, (_, i) => `${B}${i}`);
const pauses = [];
const plein = await parcourir(cent20, { max: MAX_PAGES + MAX_ROULEMENT, pause: async (ms) => pauses.push(ms), lirePage: async () => produit(1, 80, 100) });
check("120 pages au plus, 2 s entre deux pages", plein.pagesLues === 120 && plein.plafondAtteint && pauses.length === 119 && pauses.every((p) => p === 2000));
let horloge = 0;
const court = await parcourir(cent20, {
  max: 120,
  pause: async (ms) => { horloge += ms; },
  lirePage: async () => { horloge += 10_000; return produit(1, 80, 100); },
  budget: creerBudgetTemps({ maintenant: () => horloge }),
});
check("site lent : arrêt au budget de 15 minutes, ce qui est lu est gardé", court.partiel && !court.interrompu && court.pagesLues < 120 && court.pagesLues > 60 && horloge < BUDGET_SOURCE_MS + 12_001 && court.tous.length === 1);
check("durée signalée avant le budget", DUREE_MAX_MS < BUDGET_SOURCE_MS && !plein.partiel);

console.log("Bringo — liste de l'inventaire ou liste du dépôt (SOURCES-2)");
{
  const dossier = mkdtempSync(join(tmpdir(), "bringo-"));
  const f = (nom, texte) => { writeFileSync(join(dossier, nom), texte); return join(dossier, nom); };
  const depot = f("depot.txt", `# Inventaire : 2026-12-20\n${MAGASIN}depot\n`);
  const lire = (chemin) => chargerListe(chemin, { depot, maintenant: debut });
  const bonne = lire(f("a.txt", `# Inventaire : 2026-12-18\n${MAGASIN}a\n# Roulement : autres\n${MAGASIN}b\n`));
  check("8 jours : liste de l'inventaire, sans repli", MAX_AGE_JOURS === 8 && bonne.repli === null && lireListe(bonne.texte).join() === `${MAGASIN}a` && lireRoulement(bonne.texte).join() === `${MAGASIN}b`);
  for (const [nom, chemin, motif] of [
    ["absente", join(dossier, "rien.txt"), "introuvable"],
    ["9 jours", f("b.txt", `# Inventaire : 2026-12-17\n${MAGASIN}a\n`), "vieille de 9 jours"],
    ["non datée", f("c.txt", `${MAGASIN}a\n`), "non datée"],
    ["vide", f("d.txt", "# Inventaire : 2026-12-25\n"), "vide"],
    ["autre site", f("e.txt", "# Inventaire : 2026-12-25\nhttps://autre.ma/a\n"), "illisible"],
    ["roulement à paramètre", f("g.txt", `# Inventaire : 2026-12-25\n${MAGASIN}a\n# Roulement\n${MAGASIN}b?page=2\n`), "illisible"],
  ]) {
    const r = lire(chemin);
    check(`${nom} : liste du dépôt et motif`, r.repli?.includes(motif) && lireListe(r.texte).join() === `${MAGASIN}depot`);
  }
  rmSync(dossier, { recursive: true, force: true });
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
