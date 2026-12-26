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

**Pages suivantes non lues.** Neuf pages annoncent une suite (`/page/2/…`, jusqu'à 9 pages pour le maquillage). La limite de 40 demandes n'a pas permis de les vérifier : elles ne sont pas lues. Une offre peut donc passer en page 2 : l'expiration par absence est coupée pour cette source tant qu'une suite est annoncée, le contrôle des fiches prend le relais.

**Promotion permanente ?** Sur les 19 offres suivies du 14 au 26/12, 13 promotions se sont terminées (retour au prix barré). Cinq sont restées en promotion à chaque lecture : L'Evidence, Comme une Evidence, Granit Bleu, Huile Nacrée Monoï, Huile tradition Monoï. Treize jours ne suffisent pas pour conclure ; aucun prix barré n'a été relevé en hausse.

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
- En ligne à corriger : 79 offres, liste exacte dans [OFFRES-1-rayons.md](OFFRES-1-rayons.md). S'y ajoutent 131 liens non publiés (dont les brouillons `commode`, `console` et `cosmo-tv`), pour qu'ils ne soient pas publiés dans le mauvais rayon.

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

Aucun seuil ne les sépare : de vrais produits distincts ont un écart plus faible (fauteuils bleu et turquoise : 5 ; clic-clac noir et jaune : 7). La règle « lien et photo différents » de l'amendement 70 publierait donc le même meuble deux fois, parfois avec deux prix barrés.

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

L'amendement 70 est dans la branche, comme demandé, mais **aucun code ne l'applique** : à décider avant la fusion.

## Parité, durée, retour en arrière

| Partie | Effet sur les autres sources | Durée ajoutée | Retour en arrière |
|---|---|---|---|
| A | aucun : options lues chez Yves Rocher seulement | 14 demandes par jour, 1 s d'intervalle ; le lundi, 1 à 11 de plus | annuler le commit A |
| B | les changements de rayon ci-dessus, rien d'autre | aucune | annuler le commit B ; `scripts/audit/offres-1/retour.sql` pour les offres corrigées |
| C | aucun | aucune | `scripts/audit/offres-1/retour.sql` |

Les fichiers `0003` et `0004` s'exécutent **tout seuls** à la prochaine mise en ligne du serveur. Relancer `preparer-rayons.mjs` juste avant : la liste vieillit.
