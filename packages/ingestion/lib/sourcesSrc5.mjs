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

/** Pages de promotions d'Yves Rocher lues chaque jour. Une page sans apport propre (vide ou déjà couverte) n'y est pas. */
const PAGES_YVES_ROCHER = [
  "soldes_50", "promotion-only-web", "promotion_cosmetique", "promotion_maquillage", "promotion_soins_visage_nettoyant", "coffrets_beaute", "promotion_idee_cadeau",
  "collection_fin_dannee_2026", "promotion_parfum", "promotion_soin_visage", "promotion_solaire", "promotion_soins_visage", "promotion_shampooing", "promotion-hair-loss",
];

/** Toutes les pages de promotions du plan du site au 26/12/2026 : ce qui n'est pas ici est nouveau. */
const PAGES_PROMO_CONNUES_YVES_ROCHER = `
promotions-1 promotion-ramadan idees_cadeaux idees_cadeaux_hommes_on_ne_les_oublie_pas_ promotions_cosmetiques_produit_beaute offre_cosmetique_privee_04_2023
offre_cosmetique_privee_05_2023 offre_cosmetique_privee_06_2023 offre_cosmetique_privee_07_2023 offre_cosmetique_privee_08_2023 offre_cosmetique_privee_09_2023
offre_cosmetique_privee_11_2023 offre_black_friday offre_cosmetique_privee_12_2023 offre_cosmetique_privee_1_2024 offre_cosmetique_privee_2_2024
offre-cosmetique-privee-3-2024 offre-cosmetique-privee-4-2024 offre-cosmetique-privee-5-2024 offre-cosmetique-privee-6-2024 offre-cosmetique-privee-7-2024
offre-cosmetique-privee-8-2024 offre-cosmetique-privee-9-2024 offre-cosmetique-privee-10-2024 offre-cosmetique-privee-11-2024 offre-cosmetique-privee-12-2024
offre-cosmetique-privee-01-2025 offre-bon-anniversaire offre-bienvenue offre-cosmetique-privee-02-2025 offre-cosmetique-privee-03-2025 offre-cosmetique-privee-04-2025
offre-cosmetique-privee-05-2025 offre-cosmetique-privee-06-2025 offre-cosmetique-privee-07-2025 offre-cosmetique-privee-08-2025 offre-cosmetique-privee-09-2025
offre-cosmetique-privee-10-2025 offre-cosmetique-privee-11-2025 offre-cosmetique-privee-12-2025 offre-cosmetique-privee-01-2026 offre-cosmetique-privee-02-2026
offre-cosmetique-privee-03-2026 offre-cosmetique-privee-04-2026 offre-cosmetique-privee-05-2026 offre-cosmetique-privee-06-2026 offre-cosmetique-privee-07-2026
offre-cosmetique-privee-08-2026 offre-cosmetique-privee-09-2026 offre-cosmetique-privee-10-2026 offre-cosmetique-privee-11-2026 offre-cosmetique-privee-12-2026
collection_de_fin_dannee coffrets_beaute offre_speciale_fin_dannee black_friday_-50_sur_plus_de_200_produits_pendant_3_jours_seulement_ soldes_50
collection_de_fin_dannee_1 black_friday offre_soin_de_visage offre_capillaire offre_gels_douche sldes_jusqua_-50 promotion_monoi soins_jour_promotion maquillage_promotion
maquillage_teint_promotion maquillage_levres_promotion maquillage_ongles_promotion promotion_soins_visage_anti_age promotion_maquillage_yeux promotion_teint
promotion_maquillage_ongles promotion_shampooing promotion_apres_shampooing promotion_masque_cheveux promotion_traitement_cheveux promotion_soins_visage_nettoyant
promotion_soins_visage_soin_jour promotion_soins_visage_soin_nuit promotion_parfum_homme promotion_parfum_femme promotion_soins_corps_hydratant
promotion_soins_corps_nutrition promotion_soins_corps_gommage promotion_soins_corps_mains promotion_soins_corps_pieds_jambes promotion_corps promotion_parfum_derive
promotion_hygiene promotion_solaire promotions_solaire promotion_idee_cadeau offre_deodorant offre_soin_visage promotion_demaquillants promotion_brume promotion_gd
promotion_sur_le_bain_douche_400ml promotion_selection_a_seulement_29_dh promotion_duo_bal_creme_mains_a_69dhs promotion_duo_brume_et_gd_400ml_a_149dhs
promotion_duo_monoi promotion_cosmetique promotion_mascara offre_parfum promotion_parfum promotion_soin_visage promotion_soins_visage promotion_maquillage
promotion-soin-du-corps promotion-bain-douche promotion-liquidation lift-pro-collagene-promo coffret-only-web coffret-web promotion-hair-loss promotion-only-web
collection_fin_dannee_2026
`.trim().split(/\s+/);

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
    // PrestaShop 1.7.6 : « Accept-Language: fr-FR » vaut pour lui un visiteur en France, et il retire la TVA marocaine.
    // L'en-tête n'est donc pas envoyé, et chaque page doit prouver que ses prix sont toutes taxes comprises (81ᵉ amendement).
    prixTtcExige: true,
  },
  "yves-rocher": {
    nom: "Yves Rocher",
    methode: "yvesrocher",
    domaine: "www.yves-rocher.ma",
    categorieDefaut: "Beauté",
    // « Crayon Sourcils », « Découverte Vanille Bourbon » : jamais une fourniture scolaire ni un couvert (OFFRES-1).
    rayonsImpossibles: ["Fournitures scolaires", "Alimentaire", "Maison"],
    // Accueil et gel douche (SRC-5), puis les pages qui apportaient des offres jamais lues le 26/12/2026 (OFFRES-1).
    entrees: ["promotion_gd", "", ...PAGES_YVES_ROCHER].map((p) => `https://www.yves-rocher.ma/${p}`),
    // Pages de campagne : une page disparue (404, 410) est sautée, jamais comptée comme une panne.
    entreesFacultatives: true,
    // Pages 2 et suivantes des listes : 57 annoncées le 26/12/2026, donc toutes lues en deux jours.
    suitesParJour: 30,
    // Le lundi, le plan du site est relu : toute page de promotions apparue depuis le 26/12/2026 est lue et signalée.
    // /c/soldes-beaute (refusée, 403) n'est jamais demandée : le motif exige une adresse à un seul niveau, sans paramètre.
    planDuSite: {
      url: "https://www.yves-rocher.ma/sitemap.xml",
      motif: /^\/[^/?]*(?:promo|solde|sldes|(?<![a-z])offre|coffrets?[-_](?:web|only|beaute)|collection_(?:de_)?fin|black_friday|idees_cadeaux)[^/?]*$/i,
      connues: PAGES_PROMO_CONNUES_YVES_ROCHER,
      maxNouvelles: 10,
    },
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
