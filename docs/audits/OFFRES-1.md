# OFFRES-1 : Yves Rocher complet, bons rayons, titres et faux doublons

26/12/2026. Suite de l'étude OFFRES-BLOQUEES. Code prêt, aucune mise en ligne. Lecture signée unique depuis GitHub : exécution 51979986098.

## A. Yves Rocher

| Fait mesuré le 26/12 | Valeur |
|---|---|
| Pages ajoutées | 14 : les 3 demandées et 11 des 28 autres pages du plan du site |
| Offres valables, en stock, jamais lues | 105, remise moyenne 44 % (30 sur les trois pages demandées) |
| Demandes de cette lecture | 39 au total, aucun refus ; `/c/soldes-beaute` jamais demandée |
| Dix fiches comparées aux listes | prix, prix barré et stock identiques, 10 sur 10 |

Une page n'est gardée que si elle apporte une offre qu'aucune autre page gardée ne donne. Sur les 28 pages lues, 17 ne sont pas gardées : 9 vides, 3 sans offre valable en stock, 5 dont toutes les offres sont déjà sur une page gardée (`coffret-web`, `coffret-only-web`, `offre_parfum`, `promotion_parfum_homme`, `promotions_cosmetiques_produit_beaute`).

- **Page disparue (404, 410)** : sautée, signalée au résumé du run, et aucune offre de la source n'expire par absence ce jour-là. Toutes disparues : la source est en échec, jamais une collecte vide. Un refus (403) arrête la lecture, comme avant.
- **Nouvelles pages** : le lundi, le plan du site est relu (une demande). Toute page de promotions absente de la liste du 26/12 (119 pages) est lue ce jour-là, dix au plus, et citée au résumé.
- **Doublons** : une offre vue sur plusieurs pages compte une fois ; les paramètres du lien (`?s=…`) sont retirés.
- **Rayon** : « Crayon Sourcils », « Lait Protecteur » ou « Découverte Vanille » tombaient en fournitures scolaires, alimentaire ou maison ; tout reste en Beauté.

**Liens.** Sur les 12 collectes archivées depuis l'arrivée de l'enseigne (14 au 26/12, celle du 18 manque), 19 offres enregistrées, **aucune avec un lien à paramètres** ; aucune non plus parmi les 5 en ligne. Rien à corriger. Un essai en base le garantit pour la suite (`offres-1-db.test.mjs`) : même fiche annoncée avec `?s=26792`, puis `?s=1` au même prix, puis sans paramètre à un autre prix. Une seule fiche, toujours en ligne, adresse et historique des prix gardés.

**Pages suivantes.** Dix listes gardées annoncent une suite, 57 pages en tout (et non neuf, comme écrit d'abord). Seconde lecture signée le 26/12, exécution 52002947788 : 40 demandes, aucun refus, 39 pages lues. Elles apportent **118 offres valables, en stock et jamais lues**, remise moyenne 44 %, en plus des 104 des premières pages (105 annoncées d'abord : l'une avait déjà été relevée sans être remisée).

| Liste | Pages lues | Offres jamais lues, par page | De plus, sans les pages déjà comptées |
|---|---|---|---|
| promotion_solaire | 2 | 2 | 2 |
| coffrets_beaute | 2, 3 | 10, 0 | 10, 0 |
| collection_fin_dannee_2026 | 2, 3 | 5, 0 | 5, 0 |
| promotion_parfum | 2, 3 | 15, 6 | 15, 6 |
| promotion_idee_cadeau | 2 à 4 | 14, 7, 4 | 14, 7, 0 |
| promotion_soins_visage | 2 à 4 | 1, 11, 1 | 1, 11, 1 |
| promotion_soin_visage | 2 à 4 | 4, 5, 8 | 1, 2, 1 |
| promotion_maquillage | 2 à 9 | 7, 6, 2, 4, 2, 3, 4, 0 | 7, 3, 0, 0, 0, 2, 0, 0 |
| soldes_50 | 2 à 10 | 10, 5, 9, 7, 9, 10, 9, 6, 6 | 0, 0, 0, 0, 7, 7, 9, 1, 0 |
| promotion_cosmetique | 2 à 7 sur 25 | 3, 3, 3, 5, 3, 7 | 2, 0, 1, 2, 0, 1 |

- Les pages 8 à 25 de `promotion_cosmetique` n'ont pas été lues : leur apport n'est pas connu.
- **Lecture ajoutée** : 30 pages suivantes au plus par jour, à tour de rôle ; les 57 sont donc lues en deux jours, avant les 2,5 jours où la vérification reprend une offre non revue. Le nombre de pages est relu chaque jour sur la première page de chaque liste.
- **Expiration par absence** : coupée tant qu'une page annoncée n'a pas été lue le jour même, donc aujourd'hui tous les jours. Un refus arrête la lecture ; une page disparue est sautée.
- Rejeu sur les pages gardées : 28 puis 29 pages suivantes, 222 offres jamais lues en deux jours. Avec 100 nouvelles offres au plus par jour, elles entrent en trois jours.

**Promotion permanente ?** Sur les 19 offres suivies du 14 au 26/12, 13 promotions se sont terminées (retour au prix barré). Cinq sont restées en promotion à chaque lecture : L'Evidence, Comme une Evidence, Granit Bleu, Huile Nacrée Monoï, Huile tradition Monoï. Treize jours ne suffisent pas pour conclure ; aucun prix barré n'a été relevé en hausse. **À relire vers le 10/01/2027** ; elles restent en ligne d'ici là :

| Offre | À regarder |
|---|---|
| L'Evidence, Comme une Evidence, Granit Bleu, Huile Nacrée Monoï, Huile tradition Monoï | jours sans promotion depuis le 14/12, et prix barré, dans les relevés de prix. Aucun jour au prix barré : promotion permanente probable, à décider avec Kamel |

## B. Rayons

Rejeu : 27 exécutions, 274 904 lignes des sources qui passent par ces règles. 6 071 lignes changent, soit 367 titres. Tous les titres ont été relus : aucun rayon juste ne change. Script : `scripts/audit/offres-1/rejeu-categories.mjs`.

| Source | Changement | Lignes | Titres | Exemples (cinq au plus) |
|---|---|---|---|---|
| ambiance-design | Mode → Maison | 44 | 2 | Canapé d’angle TULIPE – Velours antitache, design moderne, 5 places personnalisable ; Canapé moderne d’angle LUNKA |
| aswakassalam | Autre → Électroménager | 50 | 1 | CUISINIERE 4 FEUX 60*60CM INOX DGLIDIN KROHLER |
| aswakassalam | Mode → Autre | 9 | 3 | BAC MOBILY BLEU PETIT MODELE ; BAC MOBILY ROSE MOYEN MODELE ; BAC MOBILY VERT GRAND MODELE |
| aswakassalam | Mode → Fournitures scolaires | 141 | 3 | BAC MOBILY BLEU PETIT MODELE ; BAC MOBILY ROSE MOYEN MODELE ; BAC MOBILY VERT GRAND MODELE |
| bringo-casablanca | Alimentaire → Beauté | 19 | 13 | Lait Corps Natural Fairness Nivea 250ml ; Lait Corps Aloé Vera Peaux Normales à Sèches Nivea 250ml. ; Lait Corporel Nourissant Peaux Sèches Cacao Nivea 250ml ; Lait Corporel Peaux Trés Sèches Nivea 250ml. ; Lait Corps Hydratant Douceur NIVEA 400ml. |
| bringo-casablanca | Autre → Alimentaire | 337 | 81 | Poulet Entier au kg ; Saucisses de Poulet aux Fines Herbes 500g ; Saucisses de Poulet Marocain 500g ; Saucisses de Poulet aux Fines Herbes Barbecue au kg ; Saucisses de Poulet Marocain Barbecue au kg. |
| bringo-casablanca | Autre → Bricolage & Jardin | 2 | 1 | Bâche pour Piscine 4 Saisons 3,96m |
| bringo-casablanca | Autre → Enfants & Jouets | 12 | 10 | Siège Auto Maxi-Cosi Rouge 42x31x65cm ; Biberon en Cou Large Nip 260 ml ; Biberon Cou Large pour Garçon Nip 260 ml ; Biberon en Verre Borocilicate Nip 120 ml ; Siège Auto Maxi-Cosi Rouge 48x42x67cm |
| bringo-casablanca | Autre → Mode | 44 | 38 | Sweat pour Homme Col Rond TEX ; Pull Maille pour Homme Col Monté ; Jogging pour Homme Col Rond ; Jogging pour Homme à Capuche Ask God Trust God Thank God ; Pull Homme à Manches Longues Col Rond Noir - Taille S |
| bringo-casablanca | Autre → Électroménager | 4 | 2 | Pèse Personne Kröhler. ; Pèse Personne Électronique en Verre Jata |
| carrefour | Autre → Alimentaire | 53 | 2 | NUGGETS POULET PANES SAHEL 300 G ; NUGGETS SEARA 300G |
| carrefour | Autre → High-Tech | 16 | 1 | Smart Watch HSW-N' Black Hammer |
| carrefour | Autre → Électroménager | 16 | 1 | Chauffage halogène Mini S tubes 2000WLxae20 M Q KUMTEL |
| guzelhome | High-Tech → Maison | 1638 | 61 | Console et bibliothèque CUBE ; Console ou buffet MIRA ; Console Gravity ; Console Cortado - Noyer ; Console Goldy - Noyer |
| guzelhome | Mode → Enfants & Jouets | 26 | 1 | Tapis moderne BALLERINA - chambre enfants |
| guzelhome | Mode → Maison | 1287 | 48 | Commode ou buffet MODO ; Commode ou buffet ORGA ; Commode ou buffet ORNIKA ; Bureau moderne WAY ; Tapis moderne SWEET DREAMS |
| mobilia | High-Tech → Maison | 338 | 12 | Pack console + table basse ; CONSOLE D'ENTRÉE EN BOIS AVEC MIROIR ; CONSOLE ; Console en bois 1 tiroir avec Miroir ; CONSOLE ACACIA 160-39cm + miroir rond en bois massif |
| mobilia | Mode → Maison | 1547 | 60 | commode en bois avec miroir +1 tiroir ; COMMODE HERA ; Pack chambre Lit 140 x200 cm + sommier 2 chevets + commode ; Commode ; Commode 4 tiroirs + 1 porte |
| monjouet | Alimentaire → Enfants & Jouets | 26 | 1 | NUBY - Tire-lait manuel Simple |
| monjouet | Mode → Enfants & Jouets | 450 | 25 | PLAY-DOH - Pâte à modeler Cerf ; PLAY-DOH - Pâte à modeler Super Mario dentiste avec 4 pots ; PLAY-DOH - Pâte à modeler aliment avec 2 pots ; PLAY-DOH - Pâte à modeler Dinosaure ; PLAY-DOH - Pâte à modeler machine de glace avec 3 pots |
| yves-rocher | Alimentaire → Beauté | 12 | 1 | Lait Corps Verveine Citronnée & Fleur de Camomille |

- Mots entiers pour « mode » et « lait ». « Console » avec un mot de meuble (bois, miroir, buffet…), ou chez un marchand de meubles, va en Maison ; une console de jeux garde sa règle.
- Limite connue : « Tapis moderne BALLERINA - chambre enfants » passe de Mode à Enfants & Jouets (règle existante sur « enfants »).
- Aucune offre du 26/12 ne gagne ni ne perd le droit d'être publiée en changeant de rayon.
- En ligne à corriger : 81 offres (liste refaite le 30/12 ; 79 le 26/12), liste exacte dans [OFFRES-1-rayons.md](OFFRES-1-rayons.md). S'y ajoutent 131 liens non publiés (dont les brouillons `commode`, `console` et `cosmo-tv`), pour qu'ils ne soient pas publiés dans le mauvais rayon.

## C. Titres

21 brouillons, `packages/db/migrations-serveur/0003_titres_mobilia_offres_1.sql`. Le 26/12, les 21 offres étaient en stock, aux deux prix de l'étude, sans autre offre au même titre et au même prix. Le contrôle est refait au moment du passage ; une offre qui ne correspond plus est laissée.

Fiche `pack-gold` relue : « Lit 160 x 200 cm + sommier + coffre + 2 tables de chevet + commode miroir + ». Rien ne suit le dernier « + » et le reste de la fiche ne nomme aucun autre élément. Le titre validé reprend tout ce qui est écrit ; seul Mobilia sait si un élément manque.

## D. Faux doublons : partie arrêtée, aucun code

102 photos lues (12 d'Electrobousfiha refusées, 403 : site laissé). Comparaison par empreinte du fichier, empreinte visuelle et écart de couleurs, puis à l'œil.

| Enseigne | Offres en plus, toutes archives |
|---|---|
| Mobilia Home | 30 |
| Bringo | 13 |
| Monjouet.ma | 9 |
| Excellence | 2 |
| Biougnach | 1 |
| Güzelhome | 1 |
| Carrefour, Ab Maroc | 0 (même photo) |
| Electrobousfiha | non jugé (6 paires, photos refusées) |

**De vrais doublons passent.** Mobilia vend le même meuble sous deux adresses, avec deux visuels différents :

| Offre | Prix | Prix barrés | Écart visuel (0 à 64) | Verdict |
|---|---|---|---|---|
| Armoire 2 portes, bois ([a](https://mobilia.ma/products/armoire-2-portes-3), [b](https://mobilia.ma/products/armoire-2-portes)) | 3 990 | 5 990 et 5 990 | 26 | même armoire |
| Armoire 2 portes, blanche ([a](https://mobilia.ma/products/armoire-2-portes-2), [b](https://mobilia.ma/products/armoire-2-portes-1)) | 3 990 | 4 990 et 4 990 | 27 | même armoire |
| Duo tables basses ([a](https://mobilia.ma/products/duo-tables-basses-18), [b](https://mobilia.ma/products/duo-tables-basses-15)) | 4 590 | 6 990 et 5 390 | 10 | mêmes tables |
| Table LINEN ([a](https://mobilia.ma/products/table-a-manger-linen), [b](https://mobilia.ma/products/table-a-manger-linen-1)) | 2 590 | 3 990 et 2 990 | 30 | probablement la même |

Aucun seuil ne les sépare : de vrais produits distincts ont un écart plus faible (fauteuils bleu et turquoise : 5 ; clic-clac noir et jaune : 7). La règle demandée, « lien et photo différents », publierait donc le même meuble deux fois, parfois avec deux prix barrés.

**Raison de l'arrêt : même meuble, deux adresses, deux photos.** L'amendement prévu pour cette règle est retiré du contrat et de l'INDEX, son numéro redevient libre. La règle actuelle ne change pas : même titre et même prix, la seconde offre reste écartée.

Dix exemples, avec leurs deux photos :

| Enseigne | Offre | Photo 1 | Photo 2 | À l'œil |
|---|---|---|---|---|
| Mobilia Home | Armoire 2 portes, bois | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/rn-image_picker_lib_temp_795adf68-1a41-4a00-807a-1da0c9a53c20.png?v=1781955181) | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/rn-image_picker_lib_temp_8c5fd7ba-73ec-40d8-9457-b7a884267be3.jpg?v=1776952849) | doublon |
| Mobilia Home | Armoire 2 portes, blanche | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/rn-image_picker_lib_temp_508b54a9-7689-45c4-ade7-2886975ff74c.png?v=1781954958) | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/rn-image_picker_lib_temp_53e08ae0-5036-4632-a5b2-69edcdefb85e.jpg?v=1777381155) | doublon |
| Mobilia Home | Duo tables basses | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/1000321928.jpg?v=1796391788) | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/1000321934.jpg?v=1796391050) | doublon |
| Mobilia Home | Clic-clac PARIS | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/1000320426.jpg?v=1796128995) | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/1000320425.jpg?v=1796128928) | distincts (couleur) |
| Mobilia Home | Chaise | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/rn-image_picker_lib_temp_a147c0be-3dda-44f2-8d8c-2560dc0a97aa.jpg?v=1790944469) | [photo](https://cdn.shopify.com/s/files/1/0665/2569/2125/files/rn-image_picker_lib_temp_e3cfc162-0273-44a9-9c7a-442dea14dd9d.jpg?v=1790943498) | distincts |
| Biougnach | Plaque de cuisson Thomson 4 feux | [photo](https://websitephotosa.blob.core.windows.net/photos/CataloguePhotos/51003/47e9f3ed-b097-479c-8d6e-9a5dc8921ceb.WEBP) | [photo](https://websitephotosa.blob.core.windows.net/photos/CataloguePhotos/51802/aad49424-770b-4a01-994f-280af9888642.WEBP) | distincts |
| Güzelhome | Plante artificielle | [photo](https://cdn.shopify.com/s/files/1/0050/5767/5313/files/Plante_artificielle_Guzelhome_2026.jpg?v=1766411798) | [photo](https://cdn.shopify.com/s/files/1/0050/5767/5313/files/Plante_artificielle_Guzelhome_Maroc.jpg?v=1766411922) | distincts |
| Monjouet.ma | Pack 6 figurines Avengers | [photo](https://cdn.shopify.com/s/files/1/0614/2011/0059/files/super-heros.jpg?v=1731403688) | [photo](https://cdn.shopify.com/s/files/1/0614/2011/0059/files/avegers-figur.jpg?v=1738663869) | distincts |
| Monjouet.ma | Bonnet bébé | [photo](https://cdn.shopify.com/s/files/1/0614/2011/0059/files/cap1.jpg?v=1700485778) | [photo](https://cdn.shopify.com/s/files/1/0614/2011/0059/files/cap5.jpg?v=1700488900) | distincts |
| Bringo | Guirlande 300 LED | [photo](https://storage.googleapis.com/sales-img-ma-live/web/cache/sylius_medium/46/12/217521e833a96b891e2d3ca0f024.jpg) | [photo](https://storage.googleapis.com/sales-img-ma-live/web/cache/sylius_medium/27/74/36b59662fcb018ab65faa20a9261.jpg) | distincts (couleur) |

Coût mesuré, si la partie reprenait : environ une seconde par photo ; 114 photos ont pris 76 secondes, sites lus en parallèle.

## Parité, durée, retour en arrière

| Partie | Effet sur les autres sources | Durée ajoutée | Retour en arrière |
|---|---|---|---|
| A | aucun : options lues chez Yves Rocher seulement | 42 à 43 demandes de plus par jour (14 premières pages, 28 ou 29 suivantes), environ 45 s ; le lundi, 1 à 11 demandes de plus | pages suivantes seules : annuler `5f3eb77`, ou `suitesParJour: 0` ; toute la partie : annuler `5f3eb77` puis `362a579` |
| B | les changements de rayon ci-dessus, rien d'autre | aucune | annuler `75b33e1` (conflit attendu sur `rejeu-categories.mjs`, un script d'audit : accepter sa suppression) ; `scripts/audit/offres-1/retour.sql` pour les offres corrigées |
| C | aucun | aucune | `scripts/audit/offres-1/retour.sql` |

**Durée du job `pipeline`, un jour chargé.** Estimation, à partir des 13 collectes du 14 au 26/12 (1,6 s par photo) et de celle de SRC-6. La vérification a son job (SRC-6), les six enseignes de SRC-8 ont les leurs, lancés en même temps.

| Part | Premiers jours, base du 19/12 | Une fois les stocks entrés, base du 19/12 | Une fois les stocks entrés, base du 26/12 |
|---|---|---|---|
| 18 sources actuelles | 32 min | 32 min | 14 min |
| SRC-6 | 20 min | 12 min | 12 min |
| OFFRES-1 | 1 min de lecture, 3 min de photos | 1 min | 1 min |
| Total | **56 min** | **45 min** | **27 min** |

**Avec REPRISE-1 (29/12).** Le job peut attendre 10 minutes de plus au total avant de redemander des robots.txt, tous sites confondus : 32 + 20 + 4 + 10 = **66 min** au pire les premiers jours, 55 une fois les stocks entrés, pour une limite portée de 70 à 85 (accord de Kamel du 29/12 ; `nouvelles-enseignes` : de 35 à 45). La seconde lecture de Decathlon tient dans son budget de 6 minutes. Hors calcul : un site d'Yves Rocher très lent, qui peut prendre jusqu'à 15 minutes (budget d'une source) au lieu d'une.

Sans ces attentes, l'objectif de 60 minutes est tenu. Avant le passage de SRC-8 en collecte parallèle, le total était de 77, 60 et 42 min. Marge la plus faible : 19 minutes, si OFFRES-1 arrivait pendant que les stocks de SRC-6 entrent encore. Les autres jobs, et les minutes GitHub : `docs/audits/SRC-8.md`.

Les fichiers `0003` et `0004` s'exécutent **tout seuls** à la prochaine mise en ligne du serveur, et chacun affiche son compte. Refaire la liste des rayons juste avant (`bash scripts/audit/offres-1/refaire-liste.sh`, environ 30 secondes) : elle vieillit. Refaite le 26/12 au soir, elle est identique ; elle couvre aussi les enseignes de SRC-6 et SRC-8, qui seront entrées avec les anciennes règles.

## Rayons Bringo jamais classés (27/12/2026)

35 offres Bringo bloquées en « Autre » le 27/12, 17 la veille. Tous les rayons absents de la table ont été cherchés dans les 32 archives gardées (27/11 au 27/12) et leurs titres lus.

| Rayon demandé | Titres lus | Catégorie | Motif |
|---|---|---|---|
| sacs-de-courses | 12 | Maison | sacs en tissu, cabas, sacs pliables |
| tondeuses-rasoirs-electriques | 6 | Électroménager | comme « RASOIR & TENDEUSE » de Biougnach |
| zoko-exclusive | 20 | Enfants & Jouets | marque de jouets : puzzles, voitures, jeux ; pas de mélange, aucune règle par mot |
| sacs-de-congelation | 15 | Maison | |
| salades-herbes | 20 | Alimentaire | |
| soins-des-levres | 20 | Beauté | |

Ajoutés aussi, parce que tous leurs titres vont dans la même catégorie : 44 rayons alimentaires, 13 de beauté et d'hygiène, 6 de mode, 4 d'enfants, 4 de maison, 2 d'électroménager et la papeterie. Laissés en « Autre », car mélangés : petit déjeuner, monde bébé, piscine et spa (sauf les bâches), librairie et jouets, sacs à dos et trousses, soins hydratants, préparation culinaire. Les accessoires pour animaux n'ont pas de catégorie.

| Rejeu sur les 32 archives (298 021 lignes) | Résultat |
|---|---|
| Changements dus à cet ajout | 1 404 lignes, 780 titres, tous depuis « Autre » |
| Catégories justes modifiées | 0 |
| Offres Bringo du 27/12 qui passent la règle de remise et sortent de « Autre » | 23 : Maison 8, Alimentaire 7, Enfants & Jouets 4, Électroménager 3, Beauté 1 |
| Déjà débloquées par OFFRES-1 sur les huit derniers jours | 7 |
| Restent bloquées | 7 accessoires pour chiens |

Calcul fait sur les archives : les brouillons de la base n'ont pas été lus.

## Verrou des paquets (27/12/2026)

`provision.sh` échouait aussitôt si `apt-daily.service` tenait le verrou des paquets (première tentative du 27/12 à 09:46). Il attend maintenant, avant toute étape puis avant chaque `apt-get`, 10 minutes au plus pour toute l'installation, avec un message par minute qui nomme le programme en cause ; ensuite, échec clair. Essai : `ops/vps/ci/verrou-paquets-test.sh` (verrou libre, rendu, jamais rendu, mise à jour automatique en cours, pris au milieu de l'installation, fichier ouvert sans verrou).
