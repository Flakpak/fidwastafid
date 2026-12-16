# EV-AUDIT — pages et marquages d'événements chez les enseignes sources

16/12/2026, lecture seule. Code figé : `e1c6365`. Un seul lancement : run 49760643287 (runner GitHub, 09:09 UTC, 115 s), journaux dans l'artefact `ev-audit` (90 jours). JSON par source : `resultats/`.

## Résultat par source

Classe = celle que rendent les règles figées. La colonne « Lecture » dit ce qu'elle vaut.

| Source | Classe | Signal et événements | Lecture |
|---|---|---|---|
| guzelhome | A | `/collections/solde-dete` (soldes, 87 produits), `/collections/promos-black-friday` (117), `/collections/promo-ramadan` (63) ; étiquette `ramadan` dans products.json | Fiable S1 et S2 |
| kiabi | A | Collections soldes, Ramadan, Aïd, rentrée, Black Friday (collections.json et sitemap) ; étiquette `BL RAMADAN` | Fiable S1, mais plusieurs collections sont vides |
| mobilia | A | `/collections/soldes` (menu, sitemap, 94 produits) | Fiable S1 (soldes) |
| monjouet | A | `/collections/blackfriday2025` (58), `/collections/rentree-scolaire-2025` (998) ; étiquette `Rentrée scolaire` | Fiable S1 et S2 |
| vincicosmetique | B | « Prix soldé » | **Faux positif** : libellé masqué du thème sur le prix remisé, pas un événement |
| universparadiscount | C | rien | **Non concluant** : accueil reçu vide (1 octet). La base porte « OFFRE BLACK FRIDAY » en titre (39 deals) |
| diamantine | C | rien | **Non concluant** : accueil de 724 octets |
| electrobousfiha | C | rien | **Non concluant** : accueil vide, /promotions reçue en JSON et non en HTML |
| aswakassalam | C | rien | 16 sitemaps lus sur 22 |
| biougnach | C | rien (14 sous-rayons de l'API) | Site rendu en JavaScript, aucun sitemap déclaré : menu non lu |
| excellence | C | rien | Accueil et sitemaps lus |
| inwi | C | rien | 16 sitemaps lus sur 45 |
| lematelas | C | rien | Lu |
| yves-rocher | inaccessible | Avant le blocage : le menu de l'accueil renvoie à `/c/soldes-beaute` (soldes) | HTTP 403 sur cette page filtrée ; accueil et /promotion_gd en 200 |
| ab-maroc | inaccessible | — | robots.txt : délai dépassé (le pipeline l'a aussi vu injoignable ce matin) |
| ambiance-design | inaccessible | — | Même constat |
| carrefour | inaccessible | — | **Erreur du script** : point d'entrée `www.carrefour.ma`, qui n'existe pas en DNS. L'API `backend.carrefour.ma` n'a pas été interrogée |

Non audités : Decathlon et Bestmark (retirés), Bringo-casablanca (exclu par le prompt, mais collecté avec succès les 15 et 16/12).

## Défauts du script constatés après le lancement

1. Carrefour : mauvais hôte d'accueil.
2. PrestaShop : l'en-tête `Accept` demandait aussi du JSON ; PrestaShop répond alors en JSON. Cause prouvée pour electrobousfiha, probable pour universparadiscount et diamantine.

Ni les règles ni le code n'ont été modifiés après lecture des résultats.

## Libellés de novembre 2026 déjà en base (deals créés en novembre ; produits vus)

| Domaine | Deals de novembre | Black Friday | Soldes, Ramadan, Aïd, rentrée |
|---|---|---|---|
| universparadiscount.ma | 163 | 39 deals, 36 produits | 0 |
| bringo.ma | 184 | 0 | 0 |
| ab-maroc.com | 68 | 0 | 0 |
| aswakassalam.com | 41 | 0 | 0 |
| carrefour.ma | 22 | 0 | 0 |
| kiabi.ma | 20 | 0 | 0 |

Autres sources : aucun deal de novembre rattachable par son domaine. `deals.titre`, `deals.lien`, `produits.titre` portent le libellé ; aucun dans `deals.rayon` ni `produits.categorie_origine`.

## Libellés de campagne nouveaux (bruts, hors règles)

`Vente Flash` (guzelhome) ; `DESTOCKAGE` (mobilia) ; `Destockage Oxybul`, `Déstockage`, `SAINT VALENTIN 2026`, `CRAZI-DAYS`, `Promos 2021`, `catalogue-noel-2024` (monjouet) ; `destockage`, `selection-aid-mawlid` (kiabi) ; `notre-selection-romantique-saint-valentin` (excellence).

## État des lieux des sources (phase 1)

| Méthode actuelle | Sources | Champs de libellé disponibles |
|---|---|---|
| Shopify products.json | kiabi, guzelhome, monjouet, vincicosmetique, mobilia | titre, `tags`, `product_type`, description |
| WooCommerce Store API | ab-maroc, aswakassalam, ambiance-design, lematelas | titre, catégories, étiquettes |
| HTML PrestaShop | diamantine, excellence, electrobousfiha, universparadiscount | titre, drapeaux produit, rayon tiré du lien |
| API propre | carrefour (`category`, `primaryCategory`), biougnach (`subCategory`) | titre, rayon |
| HTML propre | inwi, yves-rocher | titre, `category` (Yves Rocher) |

Toutes les sources sont isolées les unes des autres dans le run (CONF-1).

## Critères de réussite

| Critère | Résultat |
|---|---|
| Sources classées ou inaccessibles | 17 sur 17 en forme ; 4 lectures non valables (carrefour, universparadiscount, diamantine, electrobousfiha) |
| Requêtes hors des domaines des enseignes | 0 |
| Requêtes refusées par robots.txt | 0 |
| Plafond de 40 par source | respecté (maximum 26) ; total 194 |
| Requêtes signées | oui |

## Recommandation pour EV-MARQUAGE

| Usage | Sources |
|---|---|
| S1 fiable | guzelhome, kiabi (ignorer les collections vides), mobilia, monjouet |
| S2 fiable | guzelhome, monjouet, kiabi (étiquettes) ; universparadiscount (titres, preuve en base) |
| Sans signal (bloc 2 seulement) | aswakassalam, biougnach, excellence, inwi, lematelas, vincicosmetique |
| À refaire | carrefour, diamantine, electrobousfiha, universparadiscount (S1) ; ab-maroc, ambiance-design quand ils répondront |
| Indéterminé | yves-rocher (page soldes visible au menu, refusée au robot : ne pas la collecter) |
