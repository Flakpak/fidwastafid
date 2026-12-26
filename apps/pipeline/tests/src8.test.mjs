// Lot SRC-8 (69ᵉ amendement) : De'Longhi, Skechers, Puma, Dolidol, King Jouet, Gobébé.
// Aucun réseau, aucune base. fixtures/src8 : extraits des pages lues le 25/12/2026 (blocs produit seulement).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES_CRON } from "@fidwastafid/ingestion/lib/publicationAuto.mjs";
import { parsePrixPoint, parsePuma, parseShopify, parseWoo, parseWooHtml } from "../_lib/collecteSrc5.mjs";
import { lireDolidol, lireFicheSource, lirePageWoo, lirePuma } from "../_lib/lecteursProduit.mjs";
import { ETAPES_SOURCES, evaluerSources, HOTES_SOURCES, lireSourcesAttendues, SOURCES_AUTRE_JOB, statutRun } from "../_lib/messageFinRun.mjs";
import { termeNonNeuf } from "../_lib/produitNeuf.mjs";
import { termePirate } from "../_lib/produitPirate.mjs";
import { SOURCES_SRC5 } from "../_lib/sourcesSrc5.mjs";
import { categorieParRayon, SOURCES_SRC6 } from "../_lib/sourcesSrc6.mjs";
import { entreesDuJour, modeleDuLien, SLUGS_SRC8, SOURCES_SRC8 } from "../_lib/sourcesSrc8.mjs";
import { BUDGETS_PAR_SOURCE_MS, REGLES } from "../_lib/verifierDisparus.mjs";
import { collecter, limiterNouvelles, SOURCES_COLLECTEUR } from "../scraper-src5.mjs";
import { deciderPipeline } from "../../../.github/scripts/verrou-quotidien.mjs";

let echecs = 0;
function check(nom, condition) {
  console.log(`  ${condition ? "✓" : "✗"} ${nom}`);
  if (!condition) echecs++;
}
const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, "..", "..", "..");
const f = (nom) => readFileSync(join(ICI, "fixtures", "src8", nom), "utf8");
const muet = () => {};
const budget = { epuise: () => false };
const C = SOURCES_SRC8;

console.log("SRC-8 — prix à point décimal");
check("« 1,199.00 MAD », « 1700.00 dhs », « 899 MAD »", parsePrixPoint("1,199.00 MAD") === 1199 && parsePrixPoint("1700.00 dhs") === 1700 && parsePrixPoint("899 MAD") === 899);
check("texte sans prix, vide ou nul → null", [null, "", "MAD"].every((t) => parsePrixPoint(t) === null));

console.log("SRC-8 — De'Longhi");
{
  const lire = async (u) => (/page=1$/.test(u) ? f("delonghi-products.json") : '{"products":[]}');
  const r = parseShopify(JSON.parse(f("delonghi-products.json")), "delonghi", C.delonghi);
  check("machines et accessoires en Électroménager, café en Alimentaire, jamais « Autre »", r.releves.every((d) => d.categorie === (/caf[ée] cl[ée]mente/i.test(d.titre) ? "Alimentaire" : "Électroménager")));
  check("trois coloris de la Dedica EC685 : la même clé, par le titre et par le lien", (() => {
    const l = r.releves.filter((d) => /EC685/.test(d.titre));
    return l.length === 3 && l.every((d) => C.delonghi.modele(d.titre) === "ec685" && modeleDuLien(C.delonghi, d.lien) === "ec685");
  })());
  check("références voisines distinctes", C.delonghi.modele("Magnifica (ECAM220.21.B)") === "ecam220 21" && C.delonghi.modele("Magnifica (ECAM220.80.SB)") === "ecam220 80");
  const etat = await collecter("delonghi", C.delonghi, { lire, budget, journaliser: muet });
  check("une seule offre pour la Dedica", etat.deals.filter((d) => /EC685/.test(d.titre)).length === 1);
  const ligne = r.releves.filter((d) => /EC685/.test(d.titre)).map((d) => d.lien);
  for (const lien of ligne) {
    const e = await collecter("delonghi", C.delonghi, { lire, budget, enLigne: new Map([[lien, 1]]), journaliser: muet });
    const d = e.deals.filter((x) => /EC685/.test(x.titre));
    check(`coloris déjà en ligne (${lien.slice(-8)}) : aucun autre proposé`, d.every((x) => x.lien === lien && x.deja_en_ligne === true));
  }
}

console.log("SRC-8 — Puma");
{
  const r = parsePuma(f("puma-liste.html"), "puma", C.puma, "https://ma.puma.com/309-femme");
  check("quatre cartes, trois remisées, une au plein tarif", r.lus === 4 && r.deals.length === 3 && r.releves.length === 4 && r.releves.filter((d) => d.prixNormal === null).length === 1);
  check("« À l'origine » est le prix barré, au-dessus du prix", r.deals.every((d) => d.prix_normal > d.prix_promo));
  check("lien du produit, sans numéro de taille ni ancre", r.releves.every((d) => /\/\d+-[a-z][^/#]*\.html$/.test(d.lien)));
  check("stock inconnu dans la liste, Mode, grande photo, page suivante", r.deals.every((d) => d.disponible === null && d.categorie === "Mode" && /-large_default\//.test(d.photo_url)) && r.suivante === "https://ma.puma.com/309-femme?page=2");
  const o = lirePuma(f("puma-fiche.html"));
  check("fiche : prix, prix barré, au moins une taille en stock", o.disponible === true && o.prix === 462 && o.barre === 660 && o.photo.startsWith("https://ma.puma.com/"));
  check("toutes les tailles épuisées → indisponible", lirePuma(f("puma-fiche.html").replaceAll("<label>", '<label class="out-of-stock">')).disponible === false);
  check("sans taille : le bouton d'achat décide", lirePuma('<div class="js-product-prices"><span class="current-price-value" content="100"></span></div><button class="add-to-cart" disabled></button>').disponible === false);
  check("page sans produit → illisible", lirePuma("<html></html>") === null);
  const lien = r.deals[0].lien;
  const e = await collecter("puma", { ...C.puma, entrees: ["https://ma.puma.com/309-femme"] }, {
    lire: async (u) => (/309-femme$/.test(u) ? f("puma-liste.html").replace(/<link[^>]*>/, "") : u === lien ? `<div class="js-product-prices"><div class="regularPrice">${r.deals[0].prix_normal},00 MAD</div><span class="current-price-value" content="${r.deals[0].prix_promo}"></span></div><div class="pdpSizes"><label></label></div>` : "<html></html>"),
    budget, journaliser: muet,
  });
  check("seule l'offre confirmée sur sa fiche est transmise", e.deals.filter((d) => d.disponible === true).length === 1 && e.deals.find((d) => d.disponible === true).lien === lien);
}

console.log("SRC-8 — Dolidol : prix, prix barré et stock de la même dimension");
{
  const LISTE = JSON.parse(f("dolidol-produits.json"));
  const tonic = LISTE.find((p) => /tonic/.test(p.permalink));
  const r = parseWoo(LISTE, "dolidol", C.dolidol);
  check("la liste d'un produit à dimensions ne donne ni prix barré, ni relevé, ni stock", (() => {
    const d = r.deals.find((x) => /tonic/.test(x.lien));
    return d.a_variantes === true && d.prix_normal === null && d.disponible === null && !r.releves.some((x) => /tonic/.test(x.lien));
  })());
  const o = lireDolidol(f("dolidol-fiche.html"), tonic.permalink, "Maison");
  const formes = JSON.parse(/data-product_variations="([^"]*)"/.exec(f("dolidol-fiche.html"))[1].replaceAll("&quot;", '"'));
  const source = formes.find((v) => v.attributes.attribute_pa_dimensions === new URL(o.variante.lien).searchParams.get("attribute_pa_dimensions"));
  check("3 399 / 5 133 DH, 190 x 140 cm : les deux prix viennent de la même dimension", o.prix === 3399 && o.barre === 5133 && o.variante.libelle === "190 x 140 cm" && source.display_price === o.prix && source.display_regular_price === o.barre && source.is_in_stock === true);
  const lire = async (u) => (/wp-json/.test(u) ? { corps: JSON.stringify(LISTE), totalPages: 1 } : { corps: f("dolidol-fiche.html"), totalPages: null });
  const e = await collecter("dolidol", C.dolidol, { lire, budget, journaliser: muet });
  const d = e.deals.find((x) => /tonic/.test(x.lien));
  check("titre avec sa dimension, lien qui ouvre la fiche sur elle, prix de la fiche", / – 190 x 140 cm$/.test(d.titre) && d.lien.endsWith("?attribute_pa_dimensions=190-x-140-cm") && d.prix_promo === 3399 && d.prix_normal === 5133 && d.disponible === true && !("a_variantes" in d));
  check("relevé de prix : la même dimension, jamais le prix de la liste", (() => {
    const x = e.releves.filter((y) => /tonic/.test(y.lien));
    return x.length === 1 && x[0].lien === d.lien && x[0].prix === 3399 && x[0].prixNormal === 5133;
  })());
  const e2 = await collecter("dolidol", C.dolidol, { lire, budget, enLigne: new Map([[d.lien.replace("190-x-140-cm", "200-x-180-cm"), 5000]]), journaliser: muet });
  check("une autre dimension déjà en ligne : aucune seconde offre du même matelas", !e2.deals.some((x) => /tonic/.test(x.lien)));
  check("vérification : la dimension du lien est relue, jamais une voisine", lireDolidol(f("dolidol-fiche.html"), d.lien).prix === 3399 && lireDolidol(f("dolidol-fiche.html"), d.lien.replace("190-x-140-cm", "999-x-999-cm")).disponible === false);
  const epuise = f("dolidol-fiche.html").replaceAll("&quot;is_in_stock&quot;:true", "&quot;is_in_stock&quot;:false");
  check("tout épuisé → indisponible", lireDolidol(epuise, tonic.permalink, "Maison").disponible === false && lireDolidol(epuise, d.lien).disponible === false);
  check("fiche sans variantes lisibles → illisible", lireDolidol("<html></html>", tonic.permalink) === null);
}

console.log("SRC-8 — King Jouet");
{
  const url = C["king-jouet"].entrees[0];
  const r = parseWooHtml(f("king-jouet-liste.html"), "king-jouet", C["king-jouet"], url);
  check("trois cartes, prix et prix barrés lus, Enfants & Jouets", r.lus === 3 && r.releves.length === 3 && r.releves.every((d) => d.categorie === "Enfants & Jouets") && r.deals.every((d) => d.prix_normal > d.prix_promo));
  check("vraie photo, jamais l'image de remplacement", r.releves.every((d) => /^https:\/\/king-jouet\.ma\/wp-content\//.test(d.photoUrl)));
  check("page suivante", r.suivante === `${url}page/2/`);
  check("stock lu sur la fiche seulement", r.deals.every((d) => d.disponible === null));
  const o = lirePageWoo(f("king-jouet-fiche.html"));
  check("fiche : 899 / 1 250 DH, en stock malgré un produit voisin épuisé", o.disponible === true && o.prix === 899 && o.barre === 1250);
  check("fiche épuisée → indisponible", lirePageWoo(f("king-jouet-fiche.html").replace(" instock", " outofstock")).disponible === false);
  let pages = 0;
  const e = await collecter("king-jouet", { ...C["king-jouet"], stockSurFiche: false }, { lire: async (u) => ((pages = Number(/page\/(\d+)/.exec(u)?.[1] ?? 1)), `<a class="next" href="${url}page/${pages + 1}/"></a>`).replace(/.*/s, (h) => (pages < 71 ? h : "")), budget, journaliser: muet });
  check("71 pages de promotions : toutes lues, aucune limite atteinte", pages === 71 && e.requetes === 71 && e.plafond !== true);
}

console.log("SRC-8 — Gobébé");
{
  const l = JSON.parse(f("gobebe-produits.json"));
  const r = parseWoo(l, "gobebe", C.gobebe);
  check("variantes au même prix gardées, prix différents laissés", r.rejets.some((x) => /Coussin \+ plan/.test(x.nom) && /variante/.test(x.raison)) && r.deals.some((d) => /antichoc/.test(d.titre)));
  const jeep = r.deals.find((d) => /de type Jeep/.test(d.titre));
  check("« de type Jeep » est une description : gardé", jeep !== undefined && termeNonNeuf({ textes: [jeep.titre], categorie: jeep.categorie }) === null && termePirate({ textes: [jeep.titre], categorie: jeep.categorie }) === null);
  const e = await collecter("gobebe", C.gobebe, { lire: async () => ({ corps: JSON.stringify(l), totalPages: 1 }), budget, journaliser: muet });
  check("berceau beige et gris : une seule offre", r.deals.filter((d) => /Orbit/.test(d.titre)).length === 2 && e.deals.filter((d) => /Orbit/.test(d.titre)).length === 1);
  check("Enfants & Jouets", r.deals.every((d) => d.categorie === "Enfants & Jouets"));
}

console.log("SRC-8 — Skechers");
{
  const html = f("skechers-promotions.html");
  const r = parseWooHtml(html, "skechers", C.skechers, C.skechers.entrees[0]);
  check("trois cartes : prix, prix barré, stock, plus grande photo, Mode", r.deals.length === 3 && r.deals.every((d) => d.disponible === true && d.prix_normal > d.prix_promo && d.categorie === "Mode" && !/-240x213\./.test(d.photo_url)));
  check("fiche à la corbeille ignorée", parseWooHtml(html.replaceAll("/produit/", "/produit/__trashed-"), "skechers", C.skechers, C.skechers.entrees[0]).deals.length === 0);
  check("produit épuisé : jamais annoncé disponible", parseWooHtml(html.replaceAll(" instock ", " outofstock "), "skechers", C.skechers, C.skechers.entrees[0]).deals.every((d) => d.disponible === false));
  check("fourchette de prix, sans <ins> : aucun prix retenu", parseWooHtml(html.replace(/<del>.*?<\/ins>/gs, '<span class="amount">100.00</span> – <span class="amount">200.00</span>'), "skechers", C.skechers, C.skechers.entrees[0]).releves.length === 0);
  const o = lireFicheSource("king-jouet", f("skechers-fiche.html"));
  check("fiche à variantes : prix et prix barré de la même", o.disponible === true && o.prix === 749.25 && o.barre === 999);
  const jours = [0, 1, 2].map((j) => entreesDuJour(C.skechers, j));
  check("promotions chaque jour, cinq pages au plus, toutes les pages en trois jours", jours.every((j) => j[0] === "https://skechers.ma/promotions/" && j.length <= 5) && new Set(jours.flat()).size === 1 + C.skechers.entreesTournantes.length);
  const e = await collecter("skechers", { ...C.skechers, nouvellesParPassage: 2 }, { lire: async () => html, budget, jour: 0, journaliser: muet });
  check("lecture par tranches : jamais expiré pour absence", e.plafond === true);
  check("nouvelles offres limitées, tous les prix lus sont relevés", e.deals.length === 2 && e.candidates === 3 && new Set(e.releves.map((x) => x.lien)).size === 3);
  const enLigne = new Map([[e.deals[0].lien, e.deals[0].prix_promo]]);
  const suite = await collecter("skechers", { ...C.skechers, nouvellesParPassage: 2 }, { lire: async () => html, budget, enLigne, jour: 1, journaliser: muet });
  check("le lendemain : celles déjà en ligne laissent la place aux suivantes", suite.deals.length === 2 && !suite.deals.some((d) => enLigne.has(d.lien)));
  const epuise = { deals: [{ lien: "a", prix_promo: 50, prix_normal: 100, categorie: "Mode", disponible: false }] };
  limiterNouvelles(epuise, 5, muet);
  check("une offre épuisée ne prend pas de place", epuise.deals.length === 0);
  // 60 s entre deux requêtes : robots.txt, les pages, l'attente, puis une photo par offre.
  const requetes = 1 + jours[0].length + C.skechers.nouvellesParPassage;
  check("13 minutes de requêtes au plus par passage", requetes <= 13 && C.skechers.budgetMs <= 6 * 60_000);
}

console.log("SRC-8 — registre, workflow, migration");
{
  const yml = readFileSync(join(RACINE, ".github", "workflows", "pipeline-quotidien.yml"), "utf8");
  const pkg = JSON.parse(readFileSync(join(ICI, "..", "package.json"), "utf8"));
  const sql = readFileSync(join(RACINE, "packages", "db", "migrations", "0056_src8_six_sources.sql"), "utf8");
  check("six sources, distinctes de SRC-5 et SRC-6, lues par le collecteur commun", SLUGS_SRC8.length === 6 && SLUGS_SRC8.every((s) => !(s in SOURCES_SRC5) && !(s in SOURCES_SRC6) && s in SOURCES_COLLECTEUR));
  check("publication, étapes, hôtes, script npm et règle des disparus pour chacune", SLUGS_SRC8.every((s) => SOURCES_CRON.includes(s) && ETAPES_SOURCES[s] && HOTES_SOURCES[s] && pkg.scripts[`scraper-${s}`] && REGLES[s]));
  check("rayon inconnu → jamais de catégorie par défaut (hors Skechers, marque de chaussures)", SLUGS_SRC8.every((s) => !("categorieDefaut" in C[s]) && (s === "skechers" || categorieParRayon(C[s], ["zzz inconnu"]) === null)));
  const attendues = lireSourcesAttendues(yml.match(/SOURCES_ATTENDUES: >-\n([\s\S]*?)\n\njobs:/)?.[1]);
  check("les six sont attendues, en dernier", attendues.slice(23).join() === SLUGS_SRC8.join());
  check("migration idempotente : enseignes et liste", SLUGS_SRC8.every((s) => sql.includes(`('${s}', '${C[s].nom.replace("'", "''")}')`)) && /on conflict \(slug\) do nothing/.test(sql) && !/\b(drop|delete|update)\b/i.test(sql.replace(/^--.*$/gm, "")));
  const skechers = yml.slice(yml.indexOf("\n  skechers:\n"), yml.indexOf("\n  verification-disparus:\n"));
  check("Skechers : son propre job, 15 minutes au plus de collecte et d'insertion", [...skechers.matchAll(/^ {8}timeout-minutes: (\d+)$/gm)].reduce((t, m) => t + Number(m[1]), 0) === 15);
  check("la vérification attend la fin de Skechers, avec un budget réduit", /verification-disparus:\n(?: +#.*\n)* +needs: \[verrou, pipeline, nouvelles-enseignes, skechers\]/.test(yml) && BUDGETS_PAR_SOURCE_MS.skechers + 5 * 60_000 < 17 * 60_000);
  check("contrôle de la clé avant la collecte de Skechers", skechers.indexOf("controler-cle-robot") > 0 && skechers.indexOf("controler-cle-robot") < skechers.indexOf("scraper-skechers"));

  // Les cinq autres : un job à part, lancé en même temps que « pipeline ».
  const tranche = (nom, suivant) => yml.slice(yml.indexOf(`\n  ${nom}:\n`), yml.indexOf(`\n  ${suivant}:\n`));
  const pipeline = tranche("pipeline", "nouvelles-enseignes");
  const cinq = tranche("nouvelles-enseignes", "skechers");
  const verification = tranche("verification-disparus", "verification-sources");
  const CINQ = SLUGS_SRC8.filter((s) => s !== "skechers");
  const collectees = (bloc) => [...bloc.matchAll(/run scraper-([a-z-]+) \|/g)].map((m) => m[1]);
  const ligneSi = (bloc) => bloc.match(/^ {4}if: (.*)$/m)[1];
  check("cinq enseignes dans leur job, aucune dans « pipeline » ni dans « skechers », chacune une seule fois", collectees(cinq).join() === CINQ.join() && [...pipeline.matchAll(/scraper-(delonghi|puma|dolidol|king-jouet|gobebe|skechers)/g)].length === 0 && collectees(skechers).join() === "skechers");
  check("lancé en même temps que « pipeline », mêmes conditions que « skechers »", /^ {4}needs: verrou$/m.test(cinq) && ligneSi(cinq) === ligneSi(skechers));
  check("limites : 35 minutes, « pipeline » reste à 70", /^ {4}timeout-minutes: 35$/m.test(cinq) && /^ {4}timeout-minutes: 70$/m.test(pipeline));
  const limite = (id) => Number(cinq.match(new RegExp(`id: ${id}\n {8}timeout-minutes: (\\d+)\n`))?.[1]);
  check("une enseigne bloquée s'arrête avant la limite du job : budget de lecture plus une minute, 7 minutes d'insertion", CINQ.every((s) => { const u = s.replace("-", "_"); return limite(`scraping_${u}`) === C[s].budgetMs / 60_000 + 1 && limite(`insertion_${u}`) === 7; }));
  check("lecture des cinq : 18 minutes au plus", CINQ.reduce((t, s) => t + C[s].budgetMs, 0) === 18 * 60_000);
  check("contrôle de la clé avant la première enseigne", cinq.indexOf("run controler-cle-robot") > 0 && cinq.indexOf("run controler-cle-robot") < cinq.indexOf("scraper-delonghi"));
  check("la vérification des offres et celle des sources attendent les trois jobs", (yml.match(/^ {4}needs: \[verrou, pipeline, nouvelles-enseignes, skechers\]$/gm) ?? []).length === 2);
  const recus = [...verification.matchAll(/name: (etat-robot-\S+ \S+ \S+)/g)].map((m) => m[1]);
  const envoyes = [cinq, skechers, pipeline].map((b) => b.match(/name: (etat-robot-\S+ \S+ \S+)/)?.[1]);
  check("état du robot des trois jobs reçu, celui de « pipeline » en dernier", envoyes.every((n) => recus.includes(n)) && recus.length === 3 && recus.at(-1) === envoyes[2]);
  check("noms d'archives distincts entre les trois jobs", new Set([cinq, skechers, pipeline].map((b) => b.match(/name: (extractions-\S+ \S+ \S+)/)?.[1])).size === 3);
  check("échec du job : alerte Discord, avec le droit d'ouvrir l'alerte", /if: failure\(\)\n\s+uses: \.\/\.github\/actions\/alerte-issue/.test(cinq) && /^ {6}issues: write$/m.test(cinq) && /DISCORD_ALERTE_WEBHOOK: \$\{\{ secrets\.DISCORD_ALERTE_WEBHOOK \}\}\n {8}with:\n {10}label: alerte-nouvelles-enseignes/.test(cinq));
  check("job coupé par sa limite : alerte envoyée par le job de vérification", verification.includes("if: ${{ !cancelled() && needs.nouvelles-enseignes.result == 'cancelled' }}"));

  // Verrou du jour : les trois jobs portent le même numéro de run, la règle ne change pas.
  const lignes = attendues.map((source) => ({ run_id: "7", source, cause: "ok", interrompu: false }));
  const decider = (l, forcer = false) => deciderPipeline({ forcer, runCourant: "8", sourcesAttendues: attendues, lignes: l }).executer;
  check("verrou : 29 sources déposées par les trois jobs → déjà faite aujourd'hui ; relance forcée possible", decider(lignes) === false && decider(lignes, true) === true);
  check("verrou : une des cinq enseignes manque → une nouvelle collecte reste possible", CINQ.every((s) => decider(lignes.filter((l) => l.source !== s)) === true));

  // Interrupteur : la commande réelle de chaque étape, jouée par bash avec un faux « pnpm ».
  const jouer = (s, coupees) => {
    const bloc = yml.slice(yml.indexOf(`id: scraping_${s.replace(/-/g, "_")}\n`));
    const commande = bloc.slice(bloc.indexOf("run: |\n") + 7, bloc.indexOf("\n      - name:")).replace(/^ {10}/gm, "");
    try {
      return { code: 0, sortie: execFileSync("bash", ["-c", `{ pnpm() { echo "PNPM $*" >&2; }\n${commande}\n} 2>&1`], { env: { ...process.env, SOURCES_COUPEES: coupees, GITHUB_OUTPUT: "/dev/null" } }).toString() };
    } catch (err) {
      return { code: err.status, sortie: String(err.stdout) };
    }
  };
  check("source coupée : aucune requête, cause enregistrée, étape verte", SLUGS_SRC8.every((s) => {
    const r = jouer(s, s);
    return r.code === 0 && r.sortie.includes(`enregistrer-echec-scraping ${s} coupee`) && !r.sortie.includes(`run scraper-${s}`);
  }));
  check("non coupée : son collecteur est lancé", SLUGS_SRC8.every((s) => jouer(s, "").sortie.includes(`run scraper-${s}`)));
  check("sources d'un autre job : exactement celles qui ne sont pas dans « pipeline »", [...SOURCES_AUTRE_JOB].sort().join() === [...SLUGS_SRC8].sort().join());
  const bilan = (l) => evaluerSources({ attendues: ["kiabi", ...CINQ], lignes: [{ source: "kiabi", cause: "ok", inseres: 1, interrompu: false }, ...l], etapes: { scraping: { outcome: "success" } } });
  const finies = bilan(CINQ.map((source, i) => ({ source, cause: "ok", inseres: 10 + i, interrompu: false })));
  check("message : job à part déjà fini → les cinq enseignes avec leurs vrais nombres, run complet", statutRun(finies) === "complet" && finies.slice(1).map((s) => s.inseres).join() === "10,11,12,13,14");
  const enCours = bilan([{ source: "delonghi", cause: "ok", inseres: 10, interrompu: false }]);
  check("message : job à part pas fini → « pas encore de résultat », jamais « complet »", statutRun(enCours) === "partiel" && enCours.slice(2).every((s) => s.detail === "pas encore de résultat (job à part)"));
  const sources = evaluerSources({ attendues: ["kiabi", "skechers"], lignes: [{ source: "kiabi", cause: "ok", inseres: 1, interrompu: false }] });
  check("message de fin de run : Skechers sans résultat est signalé, jamais annoncé « complet »", statutRun(sources) === "partiel" && /job à part/.test(sources[1].detail));
}

if (echecs) {
  console.error(`\n${echecs} échec(s)`);
  process.exit(1);
}
console.log("\nOK");
