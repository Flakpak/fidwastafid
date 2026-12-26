# SRC-6 — Preuves des cinq collecteurs (23/12/2026)

Rien n'est en service : PR en brouillon, migration 0055 non appliquée, aucune requête envoyée par ce lot (pages lues par l'essai SRC-HT-3).

## 1. Simulation du premier jour

| Enseigne | Pages rejouées | Offres remisées | Remise insuffisante | Épuisées | Non neuves | Candidates | En « Autre » | Attendu le premier jour |
|---|---|---|---|---|---|---|---|---|
| Decathlon | 3 pages sur 54 | 61 modèles | 11 | connu sur la fiche | 0 | 50 | 0 | 100 au plus : **estimation**, 5 fiches lues, 3 en stock |
| iStyle | catalogue entier | 74 | 0 | 65 | 0 | 9 | 0 | 9 |
| Playstore | accueil, promotions, 3 rayons | 13 | 4 | 1 | 2 | 6 | 0 | 6 au plus (stock relu sur la fiche) |
| Le Mobilier | la page unique | 288 | 13 | connu sur la fiche | 0 | 275 | 0 | 100 au plus : stock affiché pour 24 cartes, 10 fiches lues, 10 en stock |
| Mojaa | catalogue entier | 619 modèles | 51 | déjà retirées | 0 | 568 | 0 | 100 (plafond), dont 39 chaussures |

- Prix barré gonflé et déduplication : contrôlés dans la base à l'insertion, donc hors simulation.
- Lecture des fiches : les 100 meilleures remises chaque jour, plus 50 autres en rotation. Une offre non lue n'est jamais insérée.
- « Une fiche par modèle » : numéro de modèle chez Decathlon, titre chez Mojaa (966 références remisées, 568 titres).

## 2. Catégories

50 titres tirés au hasard par enseigne (graine 20261223), ou tous s'il y en a moins, relus un par un.

| Enseigne | Titres relus | Justes |
|---|---|---|
| Decathlon | 50 | 50 |
| iStyle | 9 | 9 |
| Playstore | 6 | 6 |
| Le Mobilier | 50 | 50 |
| Mojaa | 50 | 50 |

## 3. Filtres sur les offres déjà vues

Archives des douze dernières collectes : 13 818 produits distincts, dont 7 873 offres. Rien n'est retiré de ce qui est en ligne.

| Règle | Écartés | Titres |
|---|---|---|
| Non neuf (occasion, usagé, comme neuf, reconditionné, remis à neuf, déballé, exposition) | 0 | aucun |
| Piraté | 0 | aucun |

Contre-contrôle par une recherche large : 41 titres approchants (31 « usage », 10 « flash » : ventes flash, clés USB, un blender), aucun à écarter.

## 4. Vérification des offres en ligne

Simulation : `scripts/audit/src-6/` (critères fixés avant la correction, code figé dans le commit 1f14822).
Dix tirages par politique : cinq avec 4 min d'écart entre collectes, cinq avec 20 min.

| Régime établi, jours 11 à 30 | Avant | Après |
|---|---|---|
| Offres non revues depuis plus de 4 jours, pire jour | 440 à 555 | **0** |
| Âge maximal de la dernière lecture | 6,0 jours | 3,02 jours |
| Offres épuisées encore en ligne, moyenne | 136 à 153 | 84 à 96 |
| Lecture des fiches, pire jour | 2,8 min | 4,5 min |
| Minutes GitHub par jour (arrondies par job) | 27,1 à 28,2 | 29,8 à 30,3, soit **+2 à 3** |

Lignes « minutes » : tirages à 4 min d'écart.

- Vérification dans son propre job (`verification-disparus`), limite de 20 min, 12 min de lecture au plus par site ; sites en parallèle, une fiche à la fois par site.
- 600 fiches au plus **par source** au lieu de 300 pour toutes.
- Fiche lue dès 2,5 jours. Avant 3 jours, la lecture peut seulement confirmer l'offre : jamais l'expirer ni changer son prix (31ᵉ amendement inchangé).
- Decathlon, Le Mobilier, Playstore : la collecte ne relit plus les offres déjà en ligne au même prix. Tout son temps va aux nouvelles et aux prix changés.
- Une source de `SOURCES_COUPEES` n'est plus vérifiée non plus.
- Première version écartée : attendre que chaque offre ait 3 jours pile tenait les 4 jours de justesse (3,999 jours) et allongeait le job à 12 min. Les critères n'ont pas bougé.

Limite de l'exercice : le taux de fin des cinq nouvelles sources (1 à 2 % par jour) et la part de Decathlon en stock sont des hypothèses.

## 5. Durée des jobs

| Job | Estimation | Limite | Part |
|---|---|---|---|
| Vérification | 5 min ; 13 min au plus si un site épuise son budget | 20 min | 25 % ; 65 % |
| Collecte, premier jour, base du 23/12 (14 min) | 34 min | 70 min | 49 % |
| Collecte, premier jour, base du 19/12 (32 min) | environ 51 min | 70 min | 73 % |

Les douze dernières collectes varient surtout par les insertions (4 à 24 min par jour). L'estimation précédente (36 min) ne partait que du 23/12.
Limite de la collecte portée de 45 à 70 min, accord de Kamel du 23/12/2026.

Contrôle de 06:00 UTC : il part 53 minutes après la collecte (05:07 UTC). Un premier jour chargé, il peut signaler à tort des sources pas encore déposées.

## 6. Dix offres par enseigne

Decathlon et Le Mobilier : les meilleures remises des pages rejouées, stock à confirmer sur la fiche.

### Decathlon

| Titre | Prix | Prix barré | Catégorie | Lien | Image |
|---|---|---|---|---|---|
| Aileron standard rail glissière stand up paddle gonflable noir | 29 | 129 | Sport | <https://www.decathlon.ma/p/158531-148658-aileron-standard-rail-glissiere-stand-up-paddle-gonflable-noir.html> | [image](<https://contents.mediadecathlon.com/p729988/1cr1/k$a6e9a0ea078f23c56aeead224aeeb7f4/prod.jpg?format=auto&f=1024x0>) |
| Moulinet horizontal universel pour arbalètes de chasse sous-marine. | 99 | 359 | Sport | <https://www.decathlon.ma/p/192443-151451-moulinet-horizontal-universel-pour-arbaletes-de-chasse-sous-marine.html> | [image](<https://contents.mediadecathlon.com/p1274030/1cr1/k$1f09467534dd8ac5379288aef9fb1c1a/prod.jpg?format=auto&f=1024x0>) |
| Maillot de Bain de Natation une pièce fille Kamyli all gradi bleu | 79 | 259 | Sport | <https://www.decathlon.ma/p/333272-188204-maillot-de-bain-de-natation-une-piece-fille-kamyli-all-gradi-bleu.html> | [image](<https://contents.mediadecathlon.com/p2132128/1cr1/k$9ed67ac96e2381ef5c5a63ae222764c5/prod.jpg?format=auto&f=1024x0>) |
| HOUSSE DE PROTECTION DE PAGAIE DEMONTABLE / REGLABLE DE STAND UP PADDLE | 99 | 299 | Sport | <https://www.decathlon.ma/p/307033-37821-housse-de-protection-de-pagaie-demontable-reglable-de-stand-up-paddle.html> | [image](<https://contents.mediadecathlon.com/p1839039/1cr1/k$069cd5b8e4369d6b4976c86c691afae2/prod.jpg?format=auto&f=1024x0>) |
| Balle de baby tennis 16 cm enfant, TB130 violet | 10 | 25 | Sport | <https://www.decathlon.ma/p/140445-181923-balle-de-baby-tennis-16-cm-enfant-tb130-violet.html> | [image](<https://contents.mediadecathlon.com/p3251505/1cr1/k$c0dedbf6dfc4d4cc6091e66025066489/prod.jpg?format=auto&f=1024x0>) |
| Chaussures de trail running homme, Kiprun Kipsummit noir fumé | 409 | 949 | Sport | <https://www.decathlon.ma/p/361994-193010-chaussures-de-trail-running-homme-kiprun-kipsummit-noir-fume.html> | [image](<https://contents.mediadecathlon.com/p3053927/1cr1/k$4ac3acb3eae04e11c4e0124c1015967b/prod.jpg?format=auto&f=1024x0>) |
| Chaussettes chaudes de randonnée mi-hautes (2 paires) adulte, SH500 bleu | 69 | 159 | Sport | <https://www.decathlon.ma/p/307022-150791-chaussettes-chaudes-de-randonnee-mi-hautes-2-paires-adulte-sh500-bleu.html> | [image](<https://contents.mediadecathlon.com/p2579214/1cr1/k$52c326b6cf6e5d8121bcfbf7fee3c933/prod.jpg?format=auto&f=1024x0>) |
| Housse double Bodyboard 500 QUIVER noir bleu | 239 | 549 | Sport | <https://www.decathlon.ma/p/310843-186539-housse-double-bodyboard-500-quiver-noir-bleu.html> | [image](<https://contents.mediadecathlon.com/p1978537/1cr1/k$05bdb1cdffcb377fa8df1863a3483953/prod.jpg?format=auto&f=1024x0>) |
| Short de golf femme MW500 vert | 109 | 249 | Sport | <https://www.decathlon.ma/p/304046-189586-short-de-golf-femme-mw500-vert.html> | [image](<https://contents.mediadecathlon.com/p3161835/1cr1/k$da79bba326ab412ae6b26e07831ec29c/prod.jpg?format=auto&f=1024x0>) |
| Pantalon Xplore modulable 2 en 1 - bleu - femme | 269 | 549 | Sport | <https://www.decathlon.ma/p/341410-115262-pantalon-xplore-modulable-2-en-1-bleu-femme.html> | [image](<https://contents.mediadecathlon.com/p2599132/1cr1/k$dd674bd654ce66651dfece842fbb1cb3/prod.jpg?format=auto&f=1024x0>) |

### iStyle

| Titre | Prix | Prix barré | Catégorie | Lien | Image |
|---|---|---|---|---|---|
| AirPods Pro 2 | 2989.4 | 3290 | High-Tech | <https://istyle.ma/products/airpods-pro-2-g-n-ration-avec-bo-tier-de-charge-magsafe-usb-c-mtjv3zm-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-14882678_m_jpg_0.jpg?v=1748992503>) |
| iPhone 16 Pro 128 Go Titane blanc | 15790.01 | 16890 | High-Tech | <https://istyle.ma/products/iphone-16-pro-myne3zd-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-14776110_m_jpg_0_20bcbc82-efc6-47e4-b197-99e361221ead.jpg?v=1748993176>) |
| iPhone 16 Pro 512 Go Titane sable | 20990 | 22290 | High-Tech | <https://istyle.ma/products/iphone-16-pro-mynp3zd-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-14776050_m_jpg_0_773e7c22-ecfb-4636-a64d-654e2e0f6600.jpg?v=1748992661>) |
| MacBook Air 13 pouces: Puce Apple M5 avec CPU 10 cœurs et GPU 10 cœurs, 1 To SSD - Ciel | 19790 | 20599.01 | High-Tech | <https://istyle.ma/products/macbook-air-13-pouces-mdhj4fn-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-19259052_m_jpeg_1_973cf4df-4b75-4356-9c6a-d7b1c29143d7.jpg?v=1772572905>) |
| MacBook Air 13 pouces: Puce Apple M5 avec CPU 10 cœurs et GPU 10 cœurs, 1 To SSD - Minuit | 19790 | 20599.01 | High-Tech | <https://istyle.ma/products/macbook-air-13-pouces-mdhf4fn-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-19259034_m_jpeg_1_bb65a7f5-c24a-4092-b68f-f241d0a6cdb8.jpg?v=1772572850>) |
| MacBook Air 13 pouces: Puce Apple M5 avec CPU 10 cœurs et GPU 10 cœurs, 1 To SSD - Lumière stellaire | 19790 | 20599.01 | High-Tech | <https://istyle.ma/products/macbook-air-13-pouces-mdhc4fn-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-19259061_m_jpeg_1.jpg?v=1772572655>) |
| MacBook Air 13 pouces: Puce Apple M5 avec CPU 10 cœurs et GPU 10 cœurs, 1 To SSD - Argent | 19790 | 20599.01 | High-Tech | <https://istyle.ma/products/macbook-air-13-pouces-mdh84fn-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-19259043_m_jpeg_1_cb4b7895-cc10-4ab9-8f7e-bba944b746e8.jpg?v=1772572753>) |
| iPad Wi-Fi 256 Go - Rose (A16) | 6349.01 | 6589.99 | High-Tech | <https://istyle.ma/products/2025-ipad-a16-md4p4qa-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-16743571_m_jpg_1_423242b5-5e21-4635-a1cd-0ca26efd5958.jpg?v=1748992312>) |
| iPhone 17 Pro Max 256 Go Argent | 15499.01 | 15899 | High-Tech | <https://istyle.ma/products/iphone-17-pro-mfym4af-a> | [image](<https://cdn.shopify.com/s/files/1/0700/8721/3229/files/IMG-18064320_m_jpeg_1_aa6b774e-c5a7-4852-8c5e-80148b8c9dbe.jpg?v=1757469419>) |

### Playstore

| Titre | Prix | Prix barré | Catégorie | Lien | Image |
|---|---|---|---|---|---|
| Selfie Bâton Xiaomi | 48 | 120 | High-Tech | <https://playstore.ma/fr/accessoire-telephone/selfie-baton-xiaomi> | [image](<https://playstore.ma/6713-large_default/selfie-baton-xiaomi.jpg>) |
| Bâton de câble multifonctionnel | 140 | 280 | High-Tech | <https://playstore.ma/fr/cles-usb/baton-de-cable-multifonctionnel> | [image](<https://playstore.ma/6911-large_default/baton-de-cable-multifonctionnel.jpg>) |
| Teensy 2.0 USB Microcontrôleur AVR Maroc | 150 | 250 | High-Tech | <https://playstore.ma/fr/carte-de-d%C3%A9veloppement-/teensy-20-usb-microcontr%C3%B4leur-avr-maroc> | [image](<https://playstore.ma/10100-large_default/teensy-20-usb-microcontr%C3%B4leur-avr-maroc.jpg>) |
| Télécommande vocale Xiaomi MI TV MI BOX | 65 | 95 | High-Tech | <https://playstore.ma/fr/televisions-tv/t%C3%A9l%C3%A9commande-vocale-xiaomi-mi-tv-mi-box> | [image](<https://playstore.ma/5308-large_default/t%C3%A9l%C3%A9commande-vocale-xiaomi-mi-tv-mi-box.jpg>) |
| Traducteur Vocal Intelligent Ai Translator F13 Multilingue & Portable | 850 | 1050 | High-Tech | <https://playstore.ma/fr/accessoire-telephone/traducteur-vocal-intelligent-ai-translator-f13-multilingue-portable> | [image](<https://playstore.ma/9926-large_default/traducteur-vocal-intelligent-ai-translator-f13-multilingue-portable.jpg>) |
| Nintendo Switch Lite Hyrule Edition | 4390 | 4990 | Gaming | <https://playstore.ma/fr/lite-/nintendo-switch-lite-hyrule-edition-> | [image](<https://playstore.ma/9248-large_default/nintendo-switch-lite-hyrule-edition-.jpg>) |

### Le Mobilier

| Titre | Prix | Prix barré | Catégorie | Lien | Image |
|---|---|---|---|---|---|
| Lampe PROJO Aluminium | 128 | 320 | Maison | <https://lemobilier.ma/luminaires/1004-lampe-projo-aluminium-lemobilierma-2400000008163.html> | [image](<https://lemobilier.ma/2029-large_default/lampe-projo-aluminium-lemobilierma.jpg>) |
| Lampe PROJO Cage | 116 | 290 | Maison | <https://lemobilier.ma/luminaires/1005-lampe-projo-cage-lemobilierma-2400000008170.html> | [image](<https://lemobilier.ma/2030-large_default/lampe-projo-cage-lemobilierma.jpg>) |
| Housse de coussin JULIA Bleue | 96 | 240 | Maison | <https://lemobilier.ma/coussins-poufs/985-housse-de-coussin-julia-bleue-lemobilierma-2400000007975.html> | [image](<https://lemobilier.ma/1973-large_default/housse-de-coussin-julia-bleue-lemobilierma.jpg>) |
| Meuble TV AMAYA - Chêne noir & Zebrano | 999 | 2220 | Maison | <https://lemobilier.ma/meubles-tv-lemobilierma/5200-meuble-tv-amaya-chene-noir-zebrano.html> | [image](<https://lemobilier.ma/22104-large_default/meuble-tv-amaya-chene-noir-zebrano.jpg>) |
| Table à manger BOGOTA - Noyer | 4940 | 9880 | Maison | <https://lemobilier.ma/tables-a-manger-lemobilierma/4339-table-a-manger-bogota-noyer.html> | [image](<https://lemobilier.ma/15411-large_default/table-a-manger-bogota-noyer.jpg>) |
| Table basse PEARLY - Moka | 2490 | 4980 | Maison | <https://lemobilier.ma/tables-basses-lemobilierma/3212-table-basse-pearly-moka-lemobilierma-2400000032779.html> | [image](<https://lemobilier.ma/9639-large_default/table-basse-pearly-moka-lemobilierma.jpg>) |
| Meuble TV SAMOA - Bois de chêne massif | 1660 | 3320 | Maison | <https://lemobilier.ma/meubles-tv-lemobilierma/5194-meuble-tv-samoa-bois-de-chene-massif.html> | [image](<https://lemobilier.ma/22070-large_default/meuble-tv-samoa-bois-de-chene-massif.jpg>) |
| Table basse SAMOA - Bois de chêne massif | 1275 | 2550 | Maison | <https://lemobilier.ma/tables-basses-lemobilierma/5195-table-basse-samoa-bois-de-chene-massif.html> | [image](<https://lemobilier.ma/22072-large_default/table-basse-samoa-bois-de-chene-massif.jpg>) |
| Tapis BERMUDES - 250 x 200 cm | 840 | 1680 | Maison | <https://lemobilier.ma/tapis/3615-tapis-bermudes-250-x-200-cm-lemobilierma.html> | [image](<https://lemobilier.ma/11628-large_default/tapis-bermudes-250-x-200-cm-lemobilierma.jpg>) |
| Chaise RUKT - Chêne massif & Cuir Brun | 740 | 1480 | Maison | <https://lemobilier.ma/chaises-fauteuils-de-table/5211-chaise-rukt-chene-massif-cuir-brun.html> | [image](<https://lemobilier.ma/22173-large_default/chaise-rukt-chene-massif-cuir-brun.jpg>) |

### Mojaa

| Titre | Prix | Prix barré | Catégorie | Lien | Image |
|---|---|---|---|---|---|
| adidas Logo Print Bonnet de bain | 33 | 130 | Mode | <https://ma.mojaa.com/products/fj4962> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/88_104bb817-3c3d-42c8-8960-94a5337ba15b.png?v=1768976653>) |
| adidas Future Icons Winners 3.0 T-Shirts | 87 | 290 | Mode | <https://ma.mojaa.com/products/hc4427> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/HC4427_1_1.webp?v=1785144111>) |
| adidas Block 3-Stripes Tech KL Short | 177 | 590 | Mode | <https://ma.mojaa.com/products/ha0414> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/HA0414_2_APPAREL_Photography_FrontCenterView_white.jpg?v=1769770634>) |
| Victoria 1915 Inglesa Lona Baskets | 112 | 320 | Mode | <https://ma.mojaa.com/products/106613mimosa> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/products/106613mimosa_1.jpg?v=1768889390>) |
| Spring Court B2 Classic Canvas Baskets Montantes | 427 | 1220 | Mode | <https://ma.mojaa.com/products/b2-1001> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/B2S-1001_1.jpg?v=1768889424>) |
| Reebok Flexagon Energy TR 4 Chaussures De Course | 296 | 740 | Mode | <https://ma.mojaa.com/products/ie4498> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/IE4498_1.webp?v=1770024265>) |
| Reebok Insta Pump Fury 94 Baskets | 792 | 1980 | Mode | <https://ma.mojaa.com/products/100239571> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/100239571_1.jpg?v=1768889466>) |
| Spring Court B2 Suede Baskets Montantes | 600 | 1500 | Mode | <https://ma.mojaa.com/products/b2-001> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/B2N-S001_1.jpg?v=1768889425>) |
| Diesel S-Athos Mid Baskets | 644 | 1610 | Mode | <https://ma.mojaa.com/products/y03269p2994h1378> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/Y03269_P2994_H1378-1.png?v=1768889390>) |
| adidas Captain Toey Sandales | 236 | 590 | Mode | <https://ma.mojaa.com/products/fx4203> | [image](<https://cdn.shopify.com/s/files/1/0624/1409/4535/files/94.png?v=1768889437>) |

## 7. Mise à jour sur main du 26/12/2026

Branche mise à jour avec le marquage des soldes (63ᵉ amendement), le robot strictement signé (64ᵉ), les pages prix (66ᵉ) et les photos AVIF (67ᵉ).

| Parité des 18 sources, archives des 22 et 23/12 | Lignes | Différences |
|---|---|---|
| Offres | 1 948 | 0 |
| Produits, relevés de prix | 12 066 chacun | 0 |
| Écartés | 9 949 | 0 |
| Collectes, qualité | 36 chacune | 0 |
| Marquage : 5 constats, 192 offres rattachées, 1 édition (signal d'essai ajouté des deux côtés) | 198 | 0 |
| Images | 1 675 | 0 |
| Vérification : fiches lues par les deux versions | 300 | 0 |

- Deux différences voulues : Decathlon n'est plus une source retirée ; la vérification lit 503 fiches au lieu de 300.
- Filtres « neuf » et « piraté » : 0 offre écartée sur 21 093 produits de 40 collectes archivées.
- Les dix collecteurs SRC-5 rendent le même résultat que sur main, signaux de soldes compris (réponses enregistrées).
- Durée des collectes du 23 au 26/12 : 17, 13, 11 et 17 min. Estimation du premier jour inchangée : 35 min environ, 51 min un jour chargé, limite 70 min.
- Le job `verification-disparus` refait le contrôle de la clé du robot (64ᵉ amendement) si la collecte n'en a transmis aucun.

## 8. Dates de fin des promotions (26/12/2026)

Lues dans les pages gardées des audits du 23/12, plus une fiche du Mobilier relue le 26/12 (page témoin `lemobilier-fiche-date.html`).

| Enseigne | Date de fin sur la fiche | Lue |
|---|---|---|
| Le Mobilier | oui : champ `to` de `product_specific_price` (`2026-12-31 23:59:59` sur 9 fiches remisées sur 10, `0000-00-00` sur l'autre), et bandeau « Jusqu'au 31 décembre à minuit » le 26/12, absent le 23/12 | oui |
| Playstore | champ présent mais vide (`0000-00-00`) sur les 7 fiches remisées ; rien d'affiché | oui, si l'enseigne le remplit |
| iStyle | non | sans objet |
| Mojaa | non ; `priceValidUntil` vaut toujours un an après la lecture : date automatique, ignorée | sans objet |
| Decathlon | non ; un `endDate` de 2025 figure même sur la page 404 : ignoré | sans objet |

- La fiche déjà ouverte pour le stock donne la date : aucune demande de plus. Le dernier jour compte (heure du Maroc) ; une fin à 00:00:00 arrête l'offre la veille.
- Champ et texte en désaccord : la date la plus proche, et une ligne au journal. Le bandeau n'a pas d'année : c'est la prochaine date de ce nom.
- Offre en ligne au même prix : la collecte ne la rouvre pas ; la vérification quotidienne, qui la rouvre environ tous les trois jours, enregistre la nouvelle date.

| Le lendemain de la date | Ce qui se passe | Essai |
|---|---|---|
| Promotion terminée | expirée au début du run, motif `date_fin_depassee` ; jamais réactivée tant que la fiche porte l'ancienne date | `date-fin-db.test.mjs` |
| Prolongée, nouvelle date déjà vue par la vérification | reste en ligne | `date-fin-db.test.mjs` |
| Prolongée, nouvelle date pas encore vue | expire, puis revient sur la même fiche quand la collecte rouvre la page, le jour même si elle est parmi les fiches lues. Au plus 150 fiches lues et 100 offres remises par jour : si toutes les promotions finissent le même jour, le retour s'étale sur quelques jours | `date-fin-db.test.mjs` |

Marquage des soldes : non étendu aux cinq enseignes. Le Mobilier affiche une étiquette « Solde » sur ses promotions ordinaires depuis des mois : elle donnerait de fausses offres de soldes.
