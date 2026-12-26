// Mapping Bringo (Carrefour Maroc) titre + item_list_name + rayon →
// catégorie Fidwastafid. Extrait de scraper-bringo.mjs pour être partagé
// avec recategoriser-autre.mjs (passe rétroactive sur le stock existant) —
// une seule fonction, jamais deux copies qui dérivent.

import { categorieOrigine } from "./categories-origine.mjs";

// Extrait le rayon depuis l'URL de listing (dernier segment de chemin avant
// la query, ex. ".../tout-pour-votre-cuisine-4?limit=100" → "tout-pour-votre-cuisine-4").
// mapCategorie() ne recevait jusqu'ici que item_list_name, un champ de
// tracking peu fiable (souvent absent ou générique) — le rayon, lui, est
// TOUJOURS disponible : c'est l'URL qu'on vient d'appeler.
export function rayonDepuisUrl(url = "") {
  const sansQuery = url.split("?")[0];
  const segments = sansQuery.split("/").filter(Boolean);
  return segments[segments.length - 1] || "";
}

// Mapping titre + item_list_name + rayon → catégorie Fidwastafid.
// Électroménager et Maison sont vérifiés AVANT Alimentaire : le catalogue
// Bringo contient des appareils ("Grill Viande…") et de la vaisselle
// ("Service Boisson…") dont le titre porte un mot-clé alimentaire sans être
// de la nourriture — mesuré sur les 713 titres réels classés "Autre"
// (docs/SUIVI.md, mesure du 08/08/2026).
//
// Dans l'ordre : mots-clés du titre, table des catégories d'origine (lot CLS-1,
// si `origine` est fournie : { source, origines }), motifs du rayon.
//
// OFFRES-1 : « mode », « lait » et « console » sont cherchés en mots entiers (« moderne », « commode », « modeler »,
// « laiton » n'en sont pas). Un lait pour le corps est un soin ; une console ou un meuble TV décrit comme un meuble est un
// meuble ; une console de jeux garde sa règle (High-Tech ici, Gaming par la table d'origine de Biougnach).
const mot = (motif) => new RegExp(`(?<!\\p{L})(?:${motif})(?!\\p{L})`, "u");
const LAIT = mot("(?<!tire[- ])laits?|laitages?|laiti(?:er|ère|ere)s?|laitues?");
const LAIT_DE_SOIN = mot("laits? (?:(?:pour|de|du|le) )*(?:corps|corporels?|d[eé]maquillants?|nettoyants?|solaires?|protecteurs?|hydratants?|apr[eè]s[- ]soleil)");
const MODE = mot("mode");
const CONSOLE_MEUBLE = mot("console");
const INDICE_MEUBLE = mot("bois|miroirs?|entr[eé]e|buffets?|marbre|m[eé]tal|acacia|tiroirs?|chevets?");
const TABLE_TV = mot("(?:tables?|bancs?|buffets?) (?:de )?(?:tv|t[eé]l[eé])");
const JEUX = mot("jeux|gaming|manettes?|ps ?[2-5]|playstation|xbox|nintendo|switch|retro ?gaming");

/** Console ou table TV vendue comme un meuble. */
const estMeubleTv = (l) => (TABLE_TV.test(l) || (CONSOLE_MEUBLE.test(l) && INDICE_MEUBLE.test(l))) && !JEUX.test(l);

export function mapCategorie(listName = "", titre = "", rayon = "", origine = null) {
  const l = `${listName} ${titre}`.toLowerCase();

  if (
    /réfrigérateur|lave-linge|lave-vaisselle|\bfour\b|aspirateur|micro-onde|climatiseur|électroménager|blender|mixeur|hachoir|batteur|cafetière|machine à café|\bgrill\b|panini|crêpière|bouilloire|friteuse|air ?fry(?:er)?|multicuiseur|presse-agrume|centrifugeuse|extracteur de jus|grille-?pain|plancha|barbecue électrique|réchaud électrique/.test(
      l
    )
  )
    return "Électroménager";
  // Vaisselle et arts de la table sans catégorie propre dans l'enum
  // (packages/schemas/src/enums.ts) : rattachés à "Maison" — décision de
  // taxonomie du 08/08/2026, pas une déduction du code.
  if (
    /meuble|déco|cuisine|linge|jardin|bricolage|vaisselle|assiette|verre[s]? (?:à|a)|\bbol\b|\bmug\b|plateau|ramequin|saladier|boîte alimentaire|boite alimentaire|service (?:de table|boisson|saladier|vaisselle)|cloche|bocal|carafe|pichet|broc\b|tasse|gobelet|théière|sucrier|beurrier|nappe|serviette en papier|set de table|couteaux? en bois|cuillère/.test(
      l
    )
  )
    return "Maison";
  if (estMeubleTv(l)) return "Maison";
  if (LAIT_DE_SOIN.test(l)) return "Beauté";
  if (/fruit|légume|viande|poisson|épicerie|boisson|fromage|surgelé|biscuit/.test(l) || LAIT.test(l)) return "Alimentaire";
  if (/tv|téléphone|ordinateur|souris|clavier|powerbank|casque|écouteur|câble|informatique|enceinte|audio|bluetooth|tablette|montre|console|chargeur/.test(l)) return "High-Tech";
  if (/vêtement|chaussure/.test(l) || MODE.test(l)) return "Mode";
  // shampoing/shampooing : les deux orthographes existent en usage réel
  // (constaté sur les titres carrefour.ma, 13/08/2026 : "SHAMPOOING GRAPE
  // MOISTURE" et "SHAMPOING FULL RESIST" cohabitent dans le même catalogue).
  if (/beauté|hygiène|parfum|shampo?oing/.test(l)) return "Beauté";
  // Taxonomie v3 (CONTRAT-V1 §3, vingt-deuxième amendement, 22/11/2026) —
  // mots-clés tirés des 23 titres réels classés « Autre » (audit SEO-2).
  // Titres souvent en majuscules sans accents : [eé] partout. Fournitures
  // AVANT jouets : « PUZZLE PEINTURE A L'AQUARELLE » est une fourniture,
  // pas un jouet. `\bcolle\b` et non `colle` : « COLLIERS » est un jouet.
  if (
    /crayon|stylo|feutre|cahier|classeur|trousse|cartable|gomme|taille-crayon|agrafe|punaise|ruban adh[eé]sif|presse-papiers?|\bcolle\b|aquarelle|peinture aux doigts|fourniture/.test(
      l
    )
  )
    return "Fournitures scolaires";
  // Remplace l'ancien retour "Enfants" (absent de l'enum, donc rejeté en
  // aval par validateDeal) par la valeur canonique.
  if (
    /b[eé]b[eé]|enfant|jouet|poup[eé]e|peluche|bou[eé]e|[eé]ducati|cr[eé]atif|blocs? de construction|fisher-price|spider-man|play pool|lego|barbie/.test(
      l
    )
  )
    return "Enfants & Jouets";

  // Lot CLS-1 : après tous les mots-clés historiques, donc sans changer un titre
  // qu'ils classaient déjà. Vérifiés contre les 2 881 titres en base (01/12/2026).
  // Les exclusions visent des homonymes réels : poêlée, poêle à bois, serviette
  // hygiénique, valise de bricolage ou de coloriage, porte-bagages.
  if (/surligneur/.test(l)) return "Fournitures scolaires";
  if (/d[eé]odorant/.test(l)) return "Beauté";
  if (/fers? (?:à|a) repasser|lisseurs?(?!\p{L})|s[eè]che[- ]cheveux/u.test(l)) return "Électroménager";
  if (/(?<!\p{L})led(?!\p{L}).*\d{2} ?(?:"|''|”|″|pouces)|\d{2} ?(?:"|''|”|″|pouces).*(?<!\p{L})led(?!\p{L})/u.test(l)) return "High-Tech";
  if (/(?<!\p{L})valises?(?!\p{L})(?!.*(?:bricolage|coloriage|outil|maquillage|secours))|(?<!porte[- ])(?<!\p{L})bagages?(?!\p{L})/u.test(l)) return "Mode";
  if (
    /(?<!\p{L})(?:sapins?|guirlandes?|draps?)(?!\p{L})|boules? de no[eë]l|(?<!\p{L})couvertures?(?!\p{L})(?! (?:de |pour )?(?:livre|cahier|chocolat|survie))|(?<!\p{L})serviettes?(?!\p{L})(?!.*(?:hygi[eé]ni|intime))|(?<!\p{L})po[eêë]les?(?!\p{L})(?! (?:à|a) (?:bois|granul|pellet|p[eé]trole|mazout|gaz))|papiers? (?:toilette|hygi[eé]nique)/u.test(
      l
    )
  )
    return "Maison";

  const parOrigine = origine ? categorieOrigine(origine.source, origine.origines) : null;
  if (parOrigine) return parOrigine;

  // OFFRES-1 : rayon Bringo mélangé (bouées, masques, bâches), seule la bâche est sûre.
  if (origine?.source === "bringo" && /^piscine-et-spa/.test(rayon) && mot("b[âa]ches?").test(l)) return "Bricolage & Jardin";
  // OFFRES-1 : carrefour.ma et Aswak Assalam ne donnent pas toujours de rayon ; quatre mots sûrs, seulement dans ce cas.
  if (!rayon && ["carrefour", "aswakassalam"].includes(origine?.source)) {
    if (mot("cuisini[eè]res?|chauffages?").test(l)) return "Électroménager";
    if (/smart ?watch/.test(l)) return "High-Tech";
    if (mot("nuggets?").test(l)) return "Alimentaire";
  }

  // Le rayon scrapé sert de dernier repli, pas de premier critère : un mot-clé
  // trouvé dans le titre est toujours plus précis qu'une catégorie déduite du
  // rayon entier (ex. de la vaisselle Maison figure dans le rayon cuisine).
  //
  // Rayons alimentaires/beauté/maison ajoutés le 14/08/2026 (aswakassalam.mjs,
  // mesuré sur un échantillon réel : "BOUCHEES AGNEAU POUR CHIEN…" ne porte
  // aucun mot-clé alimentaire au sens du titre ci-dessus, mais son rayon
  // WooCommerce ("ANIMALERIE") n'a pas d'équivalent dans l'enum — resterait
  // "Autre" à raison ; en revanche "BOUCHERIE"/"CRÈMERIE"/etc. étaient
  // auparavant perdus faute de règle). Rayon "Bricolage & Jardin" ajouté au
  // même lot (ab-maroc.mjs est mono-domaine, catégorie posée en dur — cette
  // règle sert les rayons mixtes futurs, pas ab-maroc.mjs lui-même).
  const r = rayon.toLowerCase();
  // Électroménager/High-Tech/Sport par rayon ajoutés le 14/08/2026 (mesuré
  // sur le catalogue réel aswakassalam.com : 320/1053 produits en promo
  // tombaient en "Autre", le défaut déjà corrigé sur carrefour.ma une
  // semaine plus tôt — même cause, l'information de rayon existait,
  // n'était simplement pas lue pour ces trois familles). "Plein air" et
  // "jouets" DÉLIBÉRÉMENT absents : le rayon réel observé est un intitulé
  // unique ambigu ("Plein air, Jouets & Loisirs") qui mélange outillage
  // extérieur et jouets d'enfant sous UNE seule étiquette — le trancher
  // sans donnée produit plus fine serait un prix deviné, laissé en "Autre".
  if (/[eé]lectrom[eé]nager|\bfroid\b|lavage|s[eé]chage|cuisson|chauffage|climatisation|traitement du linge|pr[eé]paration aliments/.test(r))
    return "Électroménager";
  if (/high-tech|multim[eé]dia|informatique|smartphone|tablette|\bimage\b|\bson\b/.test(r)) return "High-Tech";
  if (/\bsport\b/.test(r)) return "Sport";
  if (
    /boucherie|boulangerie|charcuterie|cr[eè]merie|conserve|[eé]picerie|biscuiterie|confiserie|petit d[eé]jeuner|yaourt|dessert|compote|beurre|margarine|boisson/.test(
      r
    )
  )
    return "Alimentaire";
  if (/beaut[eé]|hygi[eè]ne/.test(r)) return "Beauté";
  if (/cuisine|maison|d[eé]coration|rangement|entretien|nettoyant|mouchoir|couche/.test(r)) return "Maison";
  if (/jardin|bricolage|outillage|quincaillerie/.test(r)) return "Bricolage & Jardin";
  return "Autre";
}
