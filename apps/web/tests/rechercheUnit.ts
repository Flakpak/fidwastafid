/**
 * RECH-1 — logique pure de la recherche (sans base) : normalisation, lecture
 * de la liste, découpage, niveaux b et c. Le jeu de contrôle sur de vraies
 * offres est dans tests/recherche.ts.
 */
import { CATEGORIES } from "@fidwastafid/schemas";
import { ANNEXE_EQUIVALENTS } from "../src/lib/recherche/equivalents.js";
import { construireIndex, indexParDefaut, lireEquivalents } from "../src/lib/recherche/equivalentsIndex.js";
import { motsDeSaisie, normaliserTexte } from "../src/lib/recherche/normalisation.js";
import { candidats, distance, ecartPermis, planDebut, planFautes, planMots, vocabulaireDepuis } from "../src/lib/recherche/plan.js";

let pass = 0;
let fail = 0;
function check(label: string, condition: boolean): void {
  if (condition) pass++;
  else {
    fail++;
    console.log(`FAIL  - ${label}`);
  }
}

console.log("Normalisation");
check("minuscules, accents, tiret", normaliserTexte("Réfrigérateur-Combiné") === "refrigerateur combine");
check("œ → oe", normaliserTexte("Cœur ŒUF") === "coeur oeuf");
check("mots ignorés retirés", normaliserTexte("Machine à laver de la maison") === "machine laver maison");
check("pluriel : s ou x final, mots de 4 lettres ou plus", normaliserTexte("fours tapis choux bus gaz") === "four tapi chou bus gaz");
check("un mot de 3 lettres garde son s", normaliserTexte("les bus") === "bus");
check("arabe : ة → ه, ى → ي, hamza → alif", normaliserTexte("غسالة أحذية مدرسى إيفون") === "غساله احذيه مدرسي ايفون");
check("arabe : vocalisation retirée", normaliserTexte("غَسَّالَة") === "غساله");
check("arabe : ال retiré s'il reste 2 lettres", normaliserTexte("الغسالة") === "غساله");
check("arabe : ال gardé s'il ne reste qu'une lettre", normaliserTexte("الة") === "اله");
check("tout autre signe devient une espace", normaliserTexte("Ab&Bc/Cd_Ef, 50%") === "ab bc cd ef 50");
check("émojis et symboles seuls → vide", normaliserTexte("😀 % _ ' \"") === "");
check("saisie ne contenant que des mots ignorés : on les garde", motsDeSaisie("le de la").join(" ") === "le de la");
check("saisie limitée à 8 mots", motsDeSaisie("un1 deux trois quatre cinq six sept huit neuf dix").length === 8);
check("saisie limitée à 80 caractères", motsDeSaisie(`${"a".repeat(79)} bbbbbb`).join(" ") === "a".repeat(79));

console.log("Liste d'équivalents");
const groupes = lireEquivalents(ANNEXE_EQUIVALENTS);
check("132 groupes lus", groupes.length === 132);
check("les rayons de la liste existent", groupes.every((g) => g.rayon === null || (CATEGORIES as readonly string[]).includes(g.rayon)));
check("trois groupes ont un rayon", groupes.filter((g) => g.rayon).length === 3);
const idx = indexParDefaut();
check("« tv », « tele » et « تلفاز » déclenchent le même groupe", ["tv", "tele", "تلفاز"].every((m) => idx.cles.get(m)?.[0]?.nom === "Télévision"));
check("« barbie » ne déclenche pas le groupe Poupée", !idx.cles.has("barbie"));
check("« poupee » le déclenche", idx.cles.get("poupee")?.[0]?.nom === "Poupée");
check("un mot présent dans plusieurs groupes réunit ces groupes", (idx.cles.get("jeu")?.length ?? 0) >= 1 && (idx.cles.get("batteur")?.length ?? 0) >= 2);
const ajout = construireIndex([...groupes, { nom: "Essai", titres: ["zorglub"], rayon: null, tapes: ["zorg"] }]);
check("la liste reçoit d'autres groupes sans réécriture", ajout.cles.get("zorg")?.[0]?.titres[0] === "zorglub");

console.log("Découpage");
const plan = (q: string) => planMots(motsDeSaisie(q), idx);
check("« samsung tv » = 2 morceaux, « tv samsung » aussi", plan("samsung tv").length === 2 && plan("tv samsung").length === 2);
check("l'expression la plus longue d'abord (« machine à laver » = 1 morceau)", plan("machine à laver").length === 1);
check("« canapé d'angle » = 2 morceaux (canapé, angle)", plan("canapé d'angle").length === 2);
check("le mot tapé se cherche toujours lui-même", plan("frigo")[0]?.phrases.includes("frigo") === true);
check("le rayon d'un groupe est porté par le morceau", plan("jouet")[0]?.rayons.includes("Enfants & Jouets") === true);
check("un mot inconnu est « libre »", plan("zzzzzz")[0]?.libre === "zzzzzz");

console.log("Début de mot et fautes");
check("début de mot à partir de 3 lettres", planDebut(["refrig", "tv"]).map((m) => m.prefixe).join() === "true,false");
check("écart : 0 sous 5 lettres, 1 pour 5 à 7, 2 à partir de 8", [ecartPermis("abcd"), ecartPermis("abcde"), ecartPermis("abcdefg"), ecartPermis("abcdefgh")].join() === "0,1,1,2");
check("distance de Levenshtein", distance("aspirrateur", "aspirateur", 2) === 1 && distance("abc", "xyz", 2) === 3);
const vocab = vocabulaireDepuis(new Map([["aspirateur", 5], ["aspirateurs", 1], ["refrigerateur", 3], ["samsung", 9], ["a54", 2]]));
check("faute : « aspirrateur » → aspirateur", candidats("aspirrateur", vocab).join() === "aspirateur");
check("un mot connu n'est pas corrigé", candidats("samsung", vocab).length === 0);
check("un nombre ou une référence n'est jamais corrigé", candidats("a55", vocab).length === 0 && candidats("galaxy5", vocab).length === 0);
check("à égale distance, les candidats sont réunis", candidats("samsunk", vocabulaireDepuis(new Map([["samsung", 1], ["samsune", 2]]))).length === 2);
check("rien à corriger → pas de plan c", planFautes(["samsung"], idx, vocab) === null);
const corrige = planFautes(["aspirrateur"], idx, vocab);
check("plan c : le candidat est étendu par la liste", corrige?.[0]?.phrases.includes("balai vapeur") === true);

// Niveau c : ne doit pas bloquer le serveur. Cible de 50 ms (mesurée par
// scripts/mesurer-recherche.ts --faute) ; la borne de ce test est large pour
// ne pas dépendre de la machine de la CI.
{
  const lettres = "abcdefghijklmnopqrstuvwxyz";
  const gros = new Map<string, number>();
  let g = 99;
  const alea = (m: number): number => {
    g = (Math.imul(g, 1103515245) + 12345) >>> 0;
    return (g >>> 8) % m;
  };
  while (gros.size < 40_000) {
    const n = 5 + alea(8);
    let mot = "";
    for (let i = 0; i < n; i++) mot += lettres[alea(26)];
    gros.set(mot, 1);
  }
  const grosVocab = vocabulaireDepuis(gros);
  const huit = ["aspirrateur", "refrigirateur", "samsunk", "machinne", "lavelinge", "zzzzzzz", "xqxqxqxq", "abcdefghij"];
  const t0 = performance.now();
  for (const m of huit) candidats(m, grosVocab);
  const ms = performance.now() - t0;
  console.log(`niveau c : 8 mots, 40 000 mots de vocabulaire : ${ms.toFixed(1)} ms`);
  check("niveau c : 8 mots sur 40 000 mots en moins de 250 ms", ms < 250);
}

console.log(`\n${pass} ok, ${fail} échec(s)`);
process.exit(fail === 0 ? 0 : 1);
