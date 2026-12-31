# SEUIL-0 — Simulation de nouveaux seuils de remise (lecture seule)

Date : 06/12/2026. Branche `audit/seuil-0`. Aucune écriture en base ni en stockage, aucune requête vers un site, `apps/pipeline`, extracteurs et crons intacts. Aucun amendement au contrat.

## 1. État des lieux

### Origine du seuil de 30 %

| Élément | Où | Contenu |
|---|---|---|
| Règle appliquée | `apps/pipeline/remise.mjs`, `SEUIL_REMISE_MIN_PCT = 30`, `estRemiseSuffisante` | Insertion refusée si la remise est inférieure à 30 % ; une remise non mesurable (prix barré absent) passe. |
| Décision | En-tête de `remise.mjs`, décision du 02/08/2026 (commit d0c512b, PR #71) | « Décision de ligne éditoriale » : aucun amendement ne la crée. |
| Contrat | `CONTRAT-V1.md`, 42ᵉ amendement | La seule mention est « Seuil de remise inchangé (30 % minimum, 80 % maximum) ». Le maximum de 80 % n'est appliqué qu'à la publication, pas à l'insertion. |

### Incohérence avec SEO-2f

| Étape | Règle | Source |
|---|---|---|
| Insertion | remise ≥ 30 % | `remise.mjs` |
| Publication automatique | remise entre 20 % et 80 % inclus | 24ᵉ amendement, `publicationAuto.mjs` |
| Mise à jour du prix d'un deal actif (SEO-2f) | prix mis à jour si la nouvelle remise est entre 20 % et 80 %, sinon le deal expire (`prix_hors_criteres`) | CONTRAT-V1 lignes 307 et 410, `remiseConforme` (`_lib/ficheProduit.mjs`) |

Un produit à 20-29 % n'entre jamais. Pourtant, un deal déjà publié dont la remise retombe à 20-29 % reste publié avec son nouveau prix. Une variante qui insère sous 20 % (c, d, e et une partie de a) produirait des brouillons que la publication automatique ne publierait jamais. Ces mêmes deals expireraient dès un changement de prix (SEO-2f).

### Données utilisées

Pour toutes les sources actives, la source est l'archive d'extraction du run du 06/12 (run GitHub 47611472017, celle de BIOU-1). Cette archive représente le périmètre réel du pipeline : le plafond de pages de l'extracteur (Kiabi 5 pages, Bringo 60 rayons) s'applique aussi au run. Aucune lecture fraîche n'a été faite et aucun workflow n'a été lancé.

| Source | Lus | Archive | Promo en cours | Plafond de pages atteint | SHA-256 (archive, 12 premiers caractères) |
|---|---|---|---|---|---|
| bringo-casablanca | 1 140 | 718 | 718 | oui | 778d17f60e73 |
| inwi | 6 | 5 | 5 | non | 328ff1d6283c |
| universparadiscount | 198 | 80 | 80 | non | 6eb40ec16071 |
| ab-maroc | 544 | 544 | 544 | non | 83f4b7f9a1b4 |
| carrefour | 326 | 290 | 43 (247 à date de fin passée) | non | 4202e5c1ae5b |
| kiabi | 1 250 | 40 | 40 | oui | 97664aebd6b3 |
| aswakassalam | 420 | 420 | 420 | non | 26a41902c812 |
| biougnach | 3 701 | 595 | 595 | non | 5c75c58fe32a |

### Base (lecture seule, 06/12 vers 07:18 UTC)

| Mesure | Valeur |
|---|---|
| Publiés et programmés actifs (`compterActifs`) | 962 (931 publiés, 31 programmés, avant filtre `date_fin`) |
| Brouillons dont le seul motif est `image_absente` (rattrapés au run du 07/12) | 74 |
| Publiés passés en « expire » sur les 14 derniers jours pleins | 105, soit 7,5 par jour |
| Insertions quotidiennes sur 14 jours (`pipeline_runs.inseres`) | 15, 278, 4, 3, 2, 4, 3, 0, 83, 101, 101, 87, 44, 28 ; médiane 21,5 |

## 2. Critères (fixés avant le calcul, recopiés de l'en-tête du script)

Une variante est viable si :
- publiés actifs projetés à 7 jours < 1 200 (pré-alerte), compte tenu du plafond de 100 par enseigne et par run et du taux d'expiration mesuré ;
- moins de 10 % des ajouts ont un prix barré suspect (règle « prix barré gonflé » du pipeline) ;
- moins de 15 % des ajouts ont une économie inférieure à 10 DH.

Projection : `A0 + 7 × flux − 7 × expirations + Σ par enseigne min(entrants, 700)`. Dans cette formule :
- A0 = 962 + 74 = 1 036 ;
- flux = 21,5 par jour ;
- expirations = 7,5 par jour.

On suppose que tous les entrants sont publiés, avec une règle de publication alignée sur la variante. Sans aucun ajout, la base projetée est donc de 1 134. Les définitions complètes sont dans l'en-tête de `scripts/audit/seuil-0/simulation.mjs`.

## 3. Résultats

Un ajout est un produit dont la remise est acceptée par la variante et refusée par la règle actuelle. Les ajouts « rejetés quand même » sont écartés par une autre règle du pipeline. Les entrants sont les ajouts nouveaux ou réactivables, qui consomment le plafond.

| Variante | Ajouts | dont High-Tech | dont Électroménager | Rejetés quand même | Déjà en base | Entrants | Reportés par le plafond | Runs nécessaires | Publiés projetés à 7 j | Économie < 10 DH | Prix barré suspect | Viable |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 (≥ 30 %) | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 134 | 0 % | 0 % | oui (référence) |
| a (≥ 15 % et ≥ 300 DH) | 374 | 83 | 165 | 100 | 5 | 269 | 0 | 1 | 1 403 | 0 % | 0 % | non |
| b (≥ 20 % et ≥ 200 DH) | 290 | 33 | 137 | 56 | 4 | 230 | 0 | 1 | 1 364 | 0 % | 0 % | non |
| c (≥ 10 %) | 1 370 | 124 | 505 | 192 | 8 | 1 170 | 749 | 4 | 2 304 | 11,2 % | 0 % | non |
| d (paliers par prix) | 804 | 112 | 376 | 169 | 8 | 627 | 251 | 3 | 1 761 | 0 % | 0 % | non |
| e (≥ 10 % et ≥ 50 DH) | 974 | 116 | 481 | 179 | 8 | 787 | 388 | 3 | 1 921 | 0 % | 0 % | non |

| Variante | Retenus (toutes règles) | Alimentaire | Autres catégories | Médiane d'économie des ajouts | Ajouts rejetés, par motif | Projection si la publication reste à 20-80 % (information) |
|---|---|---|---|---|---|---|
| 0 | 629 | — | — | — | — | 1 134 |
| a | 903 | 0 | 126 | 900 DH | épuisé 98, mémoire de curation 2 | 1 308 |
| b | 863 | 0 | 120 | 570,5 DH | épuisé 54, mémoire de curation 2 | 1 364 |
| c | 1 807 | 96 | 645 | 139 DH | épuisé 180, mémoire de curation 12 | 1 671 |
| d | 1 264 | 4 | 312 | 400 DH | épuisé 164, mémoire de curation 5 | 1 527 |
| e | 1 193 | 1 | 376 | 300 DH | épuisé 169, mémoire de curation 10 | 1 498 |

La variante e n'est pas un sur-ensemble de la règle actuelle. Elle retire des produits déjà retenus dont l'économie est inférieure à 50 DH (Kiabi : 16 retenus en 0, 12 en e).

### Biougnach et Kiabi

| Variante | Biougnach : ajouts | dont High-Tech / Électroménager | rejetés | entrants | médiane d'économie | Kiabi : ajouts | rejetés | entrants | médiane d'économie |
|---|---|---|---|---|---|---|---|---|---|
| 0 | 0 (79 retenus) | — | — | — | — | 0 (16 retenus) | — | — | — |
| a | 179 | 68 / 111 | 81 | 98 | 1 200 DH | 0 | 0 | 0 | — |
| b | 113 | 23 / 90 | 36 | 77 | 800 DH | 0 | 0 | 0 | — |
| c | 363 | 94 / 269 | 138 | 225 | 709 DH | 16 | 0 | 16 | 27,5 DH |
| d | 313 | 93 / 220 | 126 | 187 | 850 DH | 2 | 0 | 2 | 60 DH |
| e | 353 | 94 / 259 | 135 | 218 | 791 DH | 1 | 0 | 1 | 85 DH |

Kiabi gagne peu : seulement 40 produits en promotion sont lus, à cause du plafond de 5 pages. Biougnach est la source la plus touchée, surtout en électroménager.

### Entrants par enseigne (Carrefour regroupe bringo.ma et carrefour.ma)

| Variante | Carrefour | ab-maroc | aswakassalam | biougnach | Autres |
|---|---|---|---|---|---|
| a | 18 | 86 | 67 | 98 | 0 |
| b | 23 | 82 | 48 | 77 | 0 |
| c | 318 | 346 | 260 | 225 | 21 |
| d | 71 | 221 | 143 | 187 | 5 |
| e | 97 | 285 | 185 | 218 | 2 |

### Exemples (8 ajouts par variante, graine 20261206)

Les exemples illustrent les taux : ce n'est pas une liste à relire. La colonne « Issue » donne le sort du produit dans la simulation.

| Variante | Source | Produit | Catégorie | Promo | Barré | Remise | Économie | Issue |
|---|---|---|---|---|---|---|---|---|
| a | biougnach | Réfrigérateur Samsung side-by-side 468 L | Électroménager | 16 699 | 20 999 | 20,5 % | 4 300 | nouveau |
| a | bringo-casablanca | Aspirateur Bosch sans sac 550 W | Électroménager | 1 499 | 1 999 | 25 % | 500 | nouveau |
| a | biougnach | Plaque de cuisson Thomson gaz 4 feux | Électroménager | 1 499 | 1 899 | 21,1 % | 400 | nouveau |
| a | ab-maroc | Laser lignes Bosch GLL 2-20 G | Bricolage & Jardin | 2 795 | 3 408 | 18 % | 613 | nouveau |
| a | ab-maroc | Perceuse-visseuse GSR 180-LI | Bricolage & Jardin | 1 459 | 1 769 | 17,5 % | 310 | nouveau |
| a | aswakassalam | Matelas 160×200 Salidor | Maison | 1 519,90 | 1 849,90 | 17,8 % | 330 | nouveau |
| a | aswakassalam | Machine à laver Whirlpool 7 kg | Électroménager | 3 099 | 3 899 | 20,5 % | 800 | nouveau |
| a | biougnach | Congélateur coffre Candy 200 L | Électroménager | 2 699 | 3 499 | 22,9 % | 800 | épuisé |
| b | biougnach | Barbecue plancha Jata 2 500 W | Électroménager | 599 | 799 | 25 % | 200 | nouveau |
| b | bringo-casablanca | Set mixeur inox Jata 1 000 W | Électroménager | 499 | 699 | 28,6 % | 200 | réactivable |
| b | biougnach | Lave-vaisselle Haier 16 couverts | Électroménager | 7 299 | 9 899 | 26,3 % | 2 600 | nouveau |
| b | ab-maroc | Laser ligne Bosch GLL 3X | Bricolage & Jardin | 1 179 | 1 542 | 23,5 % | 363 | nouveau |
| b | ab-maroc | Cric bouteille hydraulique 30 T | Bricolage & Jardin | 1 300 | 1 700 | 23,5 % | 400 | nouveau |
| b | aswakassalam | Matelas Tonus 160×200 Dolidol | Maison | 2 279,90 | 3 129,90 | 27,2 % | 850 | nouveau |
| b | carrefour | Lave-vaisselle ZEND1300XA | Maison | 1 899 | 2 599 | 26,9 % | 700 | nouveau |
| b | biougnach | Ventilateur sur pied 3 vitesses | Électroménager | 579 | 799 | 27,5 % | 220 | épuisé |
| c | aswakassalam | Imprimante HP DeskJet 2710 | High-Tech | 449 | 499 | 10 % | 50 | nouveau |
| c | bringo-casablanca | Grill à panini Jata 700 W | Électroménager | 179 | 249 | 28,1 % | 70 | réactivable |
| c | aswakassalam | Fer à repasser Solac 2 600 W | Électroménager | 349 | 399 | 12,5 % | 50 | nouveau |
| c | ab-maroc | Pack poste 160 A et meuleuse | Bricolage & Jardin | 1 290 | 1 700 | 24,1 % | 410 | nouveau |
| c | ab-maroc | Pistolet à peinture 400 cc | Bricolage & Jardin | 190 | 250 | 24 % | 60 | épuisé |
| c | ab-maroc | Scie à chaîne 1 480 W | Bricolage & Jardin | 950 | 1 100 | 13,6 % | 150 | nouveau |
| c | ab-maroc | Nettoyeur haute pression 2 000 W | Bricolage & Jardin | 1 800 | 2 160 | 16,7 % | 360 | nouveau |
| c | aswakassalam | Smart TV 50" 4K Krohler | High-Tech | 3 499 | 4 199 | 16,7 % | 700 | nouveau |
| d | biougnach | Climatiseur Thomson 18 000 BTU | Électroménager | 5 499 | 6 999 | 21,4 % | 1 500 | nouveau |
| d | bringo-casablanca | Grill à panini Jata 700 W | Électroménager | 179 | 249 | 28,1 % | 70 | réactivable |
| d | biougnach | Mini-four Moulinex 19 L | Électroménager | 999 | 1 299 | 23,1 % | 300 | nouveau |
| d | ab-maroc | Truelle à essence Total | Bricolage & Jardin | 11 500 | 14 400 | 20,1 % | 2 900 | nouveau |
| d | ab-maroc | Aspirateur eau et poussière 20 L | Bricolage & Jardin | 999 | 1 249,20 | 20 % | 250,20 | épuisé |
| d | aswakassalam | Barbecue plancha granit Jata | Électroménager | 599 | 799 | 25 % | 200 | nouveau |
| d | aswakassalam | Friteuse sans huile 1 000 W | Électroménager | 999 | 1 399 | 28,6 % | 400 | nouveau |
| d | biougnach | Plaque de cuisson Thomson gaz 5 feux | Électroménager | 1 999 | 2 699 | 25,9 % | 700 | nouveau |
| e | biougnach | TV Samsung QLED 100" | High-Tech | 27 999 | 35 999 | 22,2 % | 8 000 | nouveau |
| e | bringo-casablanca | Friteuse Tefal Dual Easy Fry 11 L | Électroménager | 2 399 | 3 299 | 27,3 % | 900 | déjà en base |
| e | biougnach | Friteuse Taurus 11 L | Électroménager | 1 899 | 2 499 | 24 % | 600 | nouveau |
| e | ab-maroc | Visseuse 3,6 V Black & Decker | Bricolage & Jardin | 289 | 359 | 19,5 % | 70 | épuisé |
| e | ab-maroc | Pistolet à clous pneumatique | Bricolage & Jardin | 420 | 520 | 19,2 % | 100 | nouveau |
| e | aswakassalam | Smart TV 43" Krohler | High-Tech | 2 299 | 3 090 | 25,6 % | 791 | nouveau |
| e | ab-maroc | Tondeuse essence 510 mm | Bricolage & Jardin | 4 500 | 5 000 | 10 % | 500 | nouveau |
| e | biougnach | Machine à laver Candy 8 kg | Électroménager | 2 899 | 3 999 | 27,5 % | 1 100 | épuisé |

## 4. Recommandation

**Aucune variante n'est viable.** Toutes échouent sur la capacité. Les deux autres critères sont tenus, sauf pour la variante c : 11,2 % de ses ajouts ont une économie inférieure à 10 DH, sous le seuil de 15 %, mais elle échoue aussi sur la capacité. Sans aucun ajout, la base projetée à 7 jours est déjà de 1 134, à 66 places de la pré-alerte.

Le compromis le plus proche est la **variante b (≥ 30 %, ou ≥ 20 % et économie ≥ 200 DH)**. Elle est présentée ici et n'est pas mise en œuvre.

| Point | Variante b |
|---|---|
| Critère manqué | Capacité seulement : 1 364 projetés pour une limite de 1 200, sous le disjoncteur de 1 500 |
| Plafond | Inutile de le modifier : 230 entrants, au plus 82 par enseigne, absorbés en 1 run |
| Cohérence | Tous ses ajouts ont une remise d'au moins 20 %. Ils sont donc publiables par la règle 20-80 % et compatibles avec SEO-2f, sans brouillon bloqué ni expiration au premier changement de prix. |
| Réglage nécessaire | Porter la pré-alerte à environ 1 400, ou libérer environ 170 places avant activation. Le disjoncteur peut rester à 1 500 (marge de 136). |

Limites de la simulation :
- Le flux de 21,5 insertions par jour inclut le rattrapage Biougnach du 30/11 au 06/12. Le flux stable du 24 au 29/11 était d'environ 3 par jour, ce qui rend la projection prudente.
- La règle du prix barré gonflé ne s'est déclenchée sur aucun ajout : elle ne voit que les produits qui ont un EAN ou une référence commune avec une autre enseigne.
- Un instantané d'un seul jour ne mesure pas les ajouts des jours suivants.

## 5. Preuves

| Preuve | Valeur |
|---|---|
| Script figé avant le calcul | commit 699507f46364934aafb9721d7a17c02668f55ad3 |
| Correctif avant le calcul valide | commit d338321108237aaaa53f2693673e004e7007dd7c. La copie locale de `mapDeal` portait `type: "promo"` au lieu de `"physique"` (`TYPE_DEFAUT` d'insert-deals). Le premier lancement rejetait donc tout en validation, y compris pour la variante 0 (0 retenu). Aucun critère, aucune variante ni aucune définition n'a été modifié. |
| Données | Archives du run 47611472017 (SHA-256 au § 1) et base de production en transaction `READ ONLY` annulée (`rollback`) |
| Workflow | Aucun : ni lecture fraîche, ni runner, ni requête vers un site |
| Aucune écriture | Avant et après : 4 545 deals (dernier id 4552), 890 `pipeline_runs` (dernier le 06/12 à 05:17:08 UTC), identiques |
| Résultats bruts | `scripts/audit/seuil-0/resultats.json` |
| Lancement | 06/12/2026, 07:18:27 à 07:18:29 UTC, `pnpm --filter pipeline exec tsx ../../scripts/audit/seuil-0/simulation.mjs <archives>` |
