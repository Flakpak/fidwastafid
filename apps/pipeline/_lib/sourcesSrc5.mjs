// ============================================================
// FIDWASTAFID — Les dix sources du lot SRC-5 (CONTRAT-V1 §3, 52ᵉ amendement)
//
// Registre unique : méthode, domaine, nom de l'enseigne (écrit comme sur son propre site,
// relevé le 12/12/2026 : logo, titre, JSON-LD), catégorie par défaut d'un site mono-domaine
// (règle automatique de repli avant « Autre » : jamais une liste à valider à la main) et
// points d'entrée. Le slug est le nom de la source (archive extractions/<horodatage>_<slug>.json,
// pipeline_runs.source) ET le slug de l'enseigne en base.
//
// Aucune description d'enseigne : seul le nom est visible des visiteurs.
// ============================================================

export const SOURCES_SRC5 = {
  guzelhome: { nom: "Güzelhome", methode: "shopify", domaine: "guzelhome.ma", categorieDefaut: "Maison" },
  monjouet: { nom: "Monjouet.ma", methode: "shopify", domaine: "monjouet.ma", categorieDefaut: "Enfants & Jouets" },
  vincicosmetique: { nom: "Vinci cosmétique", methode: "shopify", domaine: "vincicosmetique.ma", categorieDefaut: "Beauté" },
  mobilia: { nom: "Mobilia Home", methode: "shopify", domaine: "mobilia.ma", categorieDefaut: "Maison" },
  "ambiance-design": { nom: "Ambiance Design", methode: "woo", domaine: "ambiance-design.ma", categorieDefaut: "Maison" },
  lematelas: { nom: "Lematelas.com", methode: "woo", domaine: "lematelas.com", categorieDefaut: "Maison" },
  diamantine: {
    nom: "Diamantine Maroc",
    methode: "prestashop",
    domaine: "diamantine.com",
    categorieDefaut: "Mode",
    // Pas de page de promotions dédiée : l'accueil en tient lieu (SRC-4).
    entrees: ["https://diamantine.com/fr/"],
  },
  "yves-rocher": {
    nom: "Yves Rocher",
    methode: "yvesrocher",
    domaine: "www.yves-rocher.ma",
    categorieDefaut: "Beauté",
    entrees: ["https://www.yves-rocher.ma/promotion_gd", "https://www.yves-rocher.ma/"],
  },
  excellence: {
    nom: "Excellence",
    methode: "prestashop",
    domaine: "excellence.ma",
    categorieDefaut: "Mode",
    entrees: ["https://excellence.ma/promotions"],
  },
  // Apex uniquement : www. sert un certificat non concordant (SRC-4b).
  electrobousfiha: {
    nom: "Electrobousfiha",
    methode: "prestashop",
    domaine: "electrobousfiha.com",
    categorieDefaut: "Électroménager",
    entrees: ["https://electrobousfiha.com/promotions"],
  },
};

export const SLUGS_SRC5 = Object.keys(SOURCES_SRC5);
