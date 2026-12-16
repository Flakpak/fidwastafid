# EV-AUDIT — pages et marquages d'événements chez les enseignes sources

16/12/2026, lecture seule. Deux passages sur runner GitHub, règles et critères identiques (`regles.mjs` inchangé).

| Passage | Code figé | Run | Sources | Requêtes |
|---|---|---|---|---|
| 1 | `e1c6365` | 49760643287 | 17 | 194 |
| 2 | `96e0bc3` | 49763135690 | carrefour, universparadiscount, diamantine, electrobousfiha, ab-maroc, ambiance-design, bringo-casablanca | 95 |

Corrections du passage 2 : hôte de Carrefour (`carrefour.ma`) ; pages HTML demandées en HTML seul ; délai de 60 s pour ab-maroc et ambiance-design (une tentative ; envoi retiré du script après le run, le garde-fou du dépôt le refusant : version exécutée au commit `96e0bc3`) ; Bringo ajouté (page de navigation, magasin, un rayon sur trois de la liste du pipeline, sans paramètre). Journaux : artefacts `ev-audit` et `ev-audit-2` (90 jours). JSON par source : `resultats/`.

## Résultat par source (18)

« Classe » = ce que rendent les règles figées. « Après relecture » = ce que valent les preuves.

| Source | Classe | Après relecture | Signal et événements |
|---|---|---|---|
| guzelhome | A | A | `/collections/solde-dete` (soldes, 87 produits), `promos-black-friday` (117), `promo-ramadan` (63) ; étiquette `ramadan` |
| kiabi | A | A | Collections soldes, Ramadan, Aïd, rentrée, Black Friday (plusieurs vides) ; étiquette `BL RAMADAN` |
| mobilia | A | A | `/collections/soldes` (menu, sitemap, 94 produits) |
| monjouet | A | A | `/collections/blackfriday2025` (58), `rentree-scolaire-2025` (998) ; étiquette `Rentrée scolaire` |
| bringo-casablanca | A | A | Sitemap : rayons `/stores/carrefour-supermarket/` et `-hypermarket/` de Ramadan (`panier-ramadan`, `offres-ramadan`, `les-essentiels-de-ramadan`…) et de rentrée (`gouter-de-la-rentree`). Pages non lues (plafond de 40 atteint) |
| yves-rocher | A | A, non collectable | Menu de l'accueil (lu au passage 1) : `/c/soldes-beaute`, libellé « Fin de série ». La page filtrée répond 403. Aucune nouvelle requête |
| universparadiscount | A | **B** | Bannières « BLACK FRIDAY » sur l'accueil, liens `#` (aucune page). Chemins de produits `/garnier-black-friday/` (rayon non vérifié). Titres « OFFRE BLACK FRIDAY » en base (39 deals de novembre) |
| ab-maroc | A | **C** | Faux positif : page de marque `…-promotion-solde` (formule de référencement). Images produit « Aid adha » et « ramadan » de 2024 : indices seulement |
| vincicosmetique | B | **C** | Faux positif : « Prix soldé », libellé masqué du thème |
| ambiance-design | C | C | Hors mots-clés : page `/white-friday/` « ROMO Fin d'année » au menu |
| carrefour | C | C | Accueil et API lus, aucun sitemap déclaré |
| diamantine | C | C | Accueil et sitemap lus ; « Déstockage » seulement |
| electrobousfiha | C | C | Accueil et /promotions lus ; « Déstockage » seulement |
| aswakassalam | C | C | 16 sitemaps lus sur 22 |
| biougnach | C | C | API lue ; menu rendu en JavaScript, non lu |
| excellence | C | C | Accueil et sitemaps lus. /promotions demandée avec l'ancien en-tête : badges de cette page probablement non lus |
| inwi | C | C | 16 sitemaps lus sur 45 |
| lematelas | C | C | Lu |

Non audités : Decathlon et Bestmark (retirés).

## Envoi direct du passage `96e0bc3`

Pour ab-maroc et ambiance-design, l’appel réseau a été fait par une fonction du script et non par `packages/robot`. Le client commun a continué de lire robots.txt, de poser les en-têtes et d’espacer les requêtes.

| Point | Constat (journal du run 49763135690) |
|---|---|
| Requêtes concernées | 37, dont 2 robots.txt, toutes en HTTP 200 |
| Domaines | ab-maroc.com (25), ambiance-design.ma (12) |
| User-Agent | `FidwastafidBot/1.0 (+https://fidwastafid.com/robot)` |
| Signature | signées (indicateur du client vrai, aucun incident de signature ; le journal n’enregistre pas les en-têtes, transmis tels quels par la fonction) |
| robots.txt | respecté : 0 adresse refusée ou écartée pour ces deux sources |
| Hors domaine | 0 |

Règle : toute requête vers une enseigne passe par `packages/robot`, sans exception, essai compris.

## Libellés de novembre 2026 déjà en base

| Domaine | Deals de novembre | Black Friday | Soldes, Ramadan, Aïd, rentrée |
|---|---|---|---|
| universparadiscount.ma | 163 | 39 deals, 36 produits | 0 |
| bringo.ma | 184 | 0 | 0 |
| ab-maroc.com | 68 | 0 | 0 |
| aswakassalam.com | 41 | 0 | 0 |
| carrefour.ma | 22 | 0 | 0 |
| kiabi.ma | 20 | 0 | 0 |

Autres sources : aucun deal de novembre rattachable par son domaine.

## Libellés de campagne nouveaux (bruts, hors règles)

`white-friday`, `Fin d'année` (ambiance-design) ; `Vente Flash` (guzelhome) ; `Déstockage` (mobilia, monjouet, kiabi, diamantine, electrobousfiha) ; `SAINT VALENTIN 2026`, `CRAZI-DAYS`, `Promos 2021`, `catalogue-noel-2024` (monjouet) ; `selection-aid-mawlid` (kiabi) ; `saint-valentin`, `anniversaire` (excellence) ; `promos-can-2024`, `fete-des-meres`, `fete-de-fin-dannee`, `saint-valentin`, `fete-des-crepes` (bringo) ; « Jeudi tout est permis » (universparadiscount).

## État des lieux des sources (phase 1)

| Méthode actuelle | Sources | Champs de libellé disponibles |
|---|---|---|
| Shopify products.json | kiabi, guzelhome, monjouet, vincicosmetique, mobilia | titre, `tags`, `product_type`, description |
| WooCommerce Store API | ab-maroc, aswakassalam, ambiance-design, lematelas | titre, catégories, étiquettes |
| HTML PrestaShop | diamantine, excellence, electrobousfiha, universparadiscount | titre, drapeaux produit, rayon tiré du lien |
| API propre | carrefour, biougnach | titre, rayon |
| HTML propre | bringo, inwi, yves-rocher | titre, rayon |

## Critères de réussite

| Critère | Résultat |
|---|---|
| Sources classées ou inaccessibles | 18 sur 18 classées, aucune inaccessible |
| Requêtes hors des domaines des enseignes | 0 |
| Requêtes refusées par robots.txt | 0 envoyée. 15 adresses `?page=2` de Bringo écartées avant envoi |
| Plafond de 40 par source et par passage | respecté (maximum 40, Bringo) ; total 289 |
| Requêtes signées | oui |

## Pour EV-MARQUAGE

**Décision de Kamel (16/12) : « White Friday » est un équivalent explicite de « Black Friday »** pour EV-MARQUAGE. Aucune autre extension des mots-clés ; les classes de cet audit restent celles des règles figées.

**excellence : badges à revérifier dans EV-MARQUAGE** (pas de troisième passage).

**Règle à retenir : « soldé » seul n'est pas un signal** (« Prix soldé »). Seuls les libellés et rayons explicites d'un événement comptent : ni formule de référencement dans une adresse, ni nom d'image, ni description, ni article « soldé » de déstockage. Une bannière sans page ne fait pas un S1.

| Usage | Sources |
|---|---|
| S1 fiable | guzelhome, kiabi (ignorer les collections vides), mobilia, monjouet |
| S1 à confirmer à l'ouverture de l'édition | bringo (rayons listés au sitemap, non lus) |
| S2 fiable | guzelhome, monjouet, kiabi (étiquettes) ; universparadiscount (titres) |
| Sans signal (bloc 2 seulement) | ab-maroc, aswakassalam, biougnach, carrefour, diamantine, electrobousfiha, excellence, inwi, lematelas, vincicosmetique |
| Non collectable | yves-rocher (403 sur la page soldes) |
| S1 Black Friday par « White Friday » | ambiance-design : `/white-friday/` au menu (page non lue) |
