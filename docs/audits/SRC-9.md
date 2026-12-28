# SRC-9 — Étude de huit sources : Connecto, iboga, SmartGSM, Babyfive, Coin des Prix, Techspace, Oraimo et Duga

Lecture seule, 28/12/2026. Aucun collecteur, aucune écriture en base, aucune requête depuis le poste ou le serveur, aucune fusion.
**Les décisions de Kamel du 29/12/2026 (section 9) complètent ce rapport : les tableaux 1 à 3 donnent l'état avant ces décisions.**

Critères et code : `scripts/audit/src-9/` ; Duga : branche `audit/scw-2`, étapes `src-9-duga-1` et `src-9-duga-2`.

| Passage | Lieu | Commit figé avant l'envoi | Exécution |
|---|---|---|---|
| 1 : robots.txt, preuves, catalogues | GitHub | `69caf94` | [52398090092](https://github.com/Flakpak/fidwastafid/actions/runs/52398090092) |
| 2 : fiches tirées, suite de Techspace, second essai de SmartGSM | GitHub | `7af22e6` | [52398797154](https://github.com/Flakpak/fidwastafid/actions/runs/52398797154) |
| 3 : fiches de Techspace et de SmartGSM | GitHub | `7218952` | [52399231432](https://github.com/Flakpak/fidwastafid/actions/runs/52399231432) |
| Duga 1 : robots.txt et 14 pages | Paris | `52995c2` | [52399517816](https://github.com/Flakpak/fidwastafid/actions/runs/52399517816) |
| Duga 2 : 5 pages et 4 fiches | Paris | `006bcd9` | [52400636055](https://github.com/Flakpak/fidwastafid/actions/runs/52400636055) |

Aucune trace d'un SRC-9 commencé avant celui-ci (ni branche, ni session).

## 1. Classement

| Site | Classe | Retenues | Fiches justes | Collecte quotidienne | Raison |
|---|---|---|---|---|---|
| Babyfive | **A** | 562 | 10/10 | 8 requêtes, environ 30 s | société confirmée par les mentions légales ; deux réserves (section 4) |
| Connecto | **A**, si les barrés au-dessus du double sont écartés | 165 (177 avant) | 10/10 | 12 requêtes, environ 30 s | société nommée ; 12 barrés écartés, dont 10 inexpliqués |
| Techspace | **B** | 1 052 (1 065 avec les processeurs sans boîte) | 9/10 (prix et stock : 10/10) | 31 requêtes, environ 1 min | adresses de magasin contradictoires ; règle des trois points non validée |
| Duga | **B** | 642 | 4/4 | 20 requêtes, environ 7 min depuis Paris | contrôle de dix fiches impossible en 25 demandes |
| SmartGSM | **X** en l'état | 179 | non lues | 4 requêtes, environ 10 s quand le site répond | deux des trois points manquent ; 2 connexions sur 3 en délai dépassé |
| iboga | **X** | 242 | 10/10 | 13 requêtes, environ 45 s | aucune condition générale de garantie écrite |
| Coin des Prix | **C** | — | — | — | défi anti-robot dès robots.txt |
| Oraimo | **C** | — | — | — | 403 dès robots.txt |

Le plafond du pipeline est de 100 nouvelles offres par enseigne et par passage : Techspace demanderait onze jours pour entrer en entier, Duga sept,
Babyfive six.

## 2. Catalogue et règles

| | Connecto | iboga | Babyfive | Techspace | SmartGSM | Duga |
|---|---|---|---|---|---|---|
| Requêtes (plafond) | 24 (25) | 29 (60) | 35 (60) | 51 (60) | 10 (60) | 25 (25) |
| Catalogue | 2 582 | 1 106 | 2 063 | 7 455 | 262 | non lu |
| Promotions lues | 1 035 | 1 105 | 673 | 3 295 | 208 versions ou produits | 1 855 |
| Part du catalogue en promotion | 40 % | **99,9 %** | 33 % | 44 % | 52 % (136 produits) | non prouvé |
| En stock | 191 | 263 | 652 | 1 186 | 198 | 709 |
| Retenues par nos règles | 177 | 242 | 562 | 1 065 | 179 | 642 |
| Barré au-dessus du double, parmi les retenues | 12 | 50 | 27 | 20 | 0 | 17 |
| Rapport le plus fréquent | 1,25 (5,3 %) | 2,00 (5,1 %) | 1,50 (4,6 %) | 1,20 (6,7 %) | 1,07 (9,6 %) | 1,25 (6,1 %) |
| Barré gonflé d'après nos sources | 0 | 0 | 0 | 0 | 0 | 0 |
| Même référence exacte chez nous | 4 | 0 | 0 | 0 | 0 | 20 |
| Fiche inexistante | non testée | 404 (SRC-HT-2) | 404 | 404 | 404 (SRC-HT-2) | non testée |
| Photos | jpg, png, webp, 1 avif | png, jpg, webp | jpg, webp, png | png, jpg | jpg, webp, 4 avif | jpg, png, webp, 1 svg, 1 avif |

Aucune valeur unique ne dépasse 30 % des offres : aucun site n'est écarté pour prix barrés fabriqués. Indice sans effet sur la classe : chez
SmartGSM, 37 % des rapports sont entre 1,05 et 1,09, ce qui vient de remises de 200 à 300 DH sur des téléphones chers.
« 0 barré gonflé » prouve peu là où nous n'avons aucune référence commune.

## 3. Offres par famille manquante

Comptées à la main dans les offres retenues : la règle automatique rate les titres contenant « Écran » ou « caméra ». Chez SmartGSM, chaque version
est une offre (nombre de modèles entre parenthèses).

| Famille | Connecto | iboga | Babyfive | Techspace | SmartGSM | Duga |
|---|---|---|---|---|---|---|
| Redmi, Xiaomi, Poco | 0 | 8 | 0 | 0 | 37 (20) | 0 |
| Honor | 0 | 7 | 0 | 0 | 27 (19) | 0 |
| Oppo | 0 | 0 | 0 | 0 | 12 (10) | 0 |
| iPhone | 0 | 0 | 0 | 0 | 0 | 0 |
| Samsung | 1 | 9 | 0 | 0 | 3 (2) | 1 |
| Autres téléphones | 0 | 7 | 0 | 0 | 69 (42) | 0 |
| PC portables | 28 | 0 | 0 | 5 | 0 | 39 |
| Tablettes | 0 | 0 | 0 | 0 | 20 (18) | 0 |
| Consoles | 0 | 0 | 0 | 0 | 0 | 1 (PS5) |
| Montres | 0 | 6 | 0 | 0 | 7 | 1 |
| Écouteurs | 0 | 12, surtout marque iboga | 0 | 3 | 2 | 2 |
| Poussettes | 0 | 0 | 30 | 0 | 0 | 0 |
| Sièges auto | 0 | 0 | 18 | 0 | 0 | 0 |

Autres apports : Duga 29 moniteurs, 7 manettes, 42 casques ; Techspace 43 moniteurs, 22 manettes, 12 casques ; Connecto 9 moniteurs, 2 manettes.
**iPhone : zéro partout.**

## 4. Par site

### Connecto (A sous condition)

- Entre le 25/12 et le 28/12 : mêmes 2 582 liens, aucun prix ni prix barré changé, 15 stocks changés. Lien et stock se lisent donc chaque jour.
- **Prix barrés expliqués en partie.** Trois fiches au-dessus du double portent une étiquette d'import de Duga : HP M211d (1 800, barré 11 709,
  déjà rejeté par notre règle), HP Neverstop 1200w (3 600, barré 9 919), moniteur Samsung LS27D300 (1 390, barré 2 879). Duga affiche exactement
  les mêmes chiffres. Les dix autres sont de petits accessoires sans explication.
- **Connecto et Duga se recouvrent** : 93 références communes parmi les retenues, 87 au même prix, 83 au même barré. 21 des 28 PC portables de Connecto
  sont chez Duga. Un même barré chez les deux ne confirme donc rien.
- À nos références exactes (4, toutes chez Biougnach) : 2 moins chères, 1 égale, 1 plus chère de 30 % (HP OmniBook Ultra Flip : 19 500 contre 14 999).
- Conditions : aucune phrase relevée sur les robots ou la reproduction.

### Babyfive (A)

- Babyfive SARL AU, RC Rabat 137195, ICE 002259948000030 : <https://babyfive.ma/mentions-legales>. Quatre magasins (Tanger, Casablanca, Rabat, Temara).
- 673 promotions, 652 en stock, aucune version à prix multiple.
- Réserve 1 : le menu nomme la promotion « Black november » alors qu'elle court encore fin décembre. 27 barrés dépassent le double du prix.
  Aucune autre source ne vend ces références : leur ancien prix n'est ni confirmé ni démenti.
- Réserve 2, conditions (<https://babyfive.ma/cgv>) : « Vous acceptez de ne pas reproduire, dupliquer, copier, vendre, revendre ou exploiter ». Sans décision.
- robots.txt nous autorise ; il contient aussi `Content-Signal: search=yes,ai-train=no,use=reference`, noté comme une donnée.

### Techspace (B)

- Shopify, 30 pages ; aucune société nommée. Collection de promotions du menu : 84 produits, titrée « PROMO 2027 ».
- Rayon des PC portables gamer : 376 produits, mais seulement 5 PC portables retenus, faute de stock et de prix barré.
- **13 processeurs « Tray »** sont à écarter : une fiche dit « livré sans la boîte d'origine ». C'est la fiche comptée non juste. Le contrôle automatique
  ne l'avait pas vue, la relecture l'a corrigée. Notre règle « neuf » ne connaît pas « Tray ».
- Les conditions sont sous `/policies/`, interdites par robots.txt : non lues.

### SmartGSM (X en l'état)

- **Le défaut du 23/12 est réglé en théorie** : l'API donne prix, prix barré et stock par version (130 versions de 58 produits, plus 78 produits simples).
  27 modèles ont plusieurs prix. Le titre doit recevoir la version (« 12GO/256GO, Noir »), et le lien pointe sur la version.
- Mais aucune fiche n'a pu être comparée : délai dépassé aux passages 1 et 3, dès robots.txt. Le seul nouvel essai permis avait servi au passage 2.
  Le même délai est noté dans SRC-HT-2. Une collecte quotidienne depuis GitHub échouerait souvent.

### iboga (X)

- 1 105 produits sur 1 106 sont « en promotion », 842 épuisés. Les produits en promotion sont exclus du retour, soit presque tout le catalogue.
- Écouteurs « airpods iboga » : nom d'une marque d'autrui sur un produit iboga. Deux fiches en double, dont une « (Copy) ».
- Comparaison à la main avec nos sources : Galaxy A57 5 299 contre 5 699, A37 4 499 contre 5 199, A07 4/64 1 600 contre 1 749 ; barré de l'A57 à 6 500
  contre 5 990 chez Electro Bousfiha.
- Conditions : aucune phrase relevée sur les robots ou la reproduction.

### Coin des Prix et Oraimo (C)

- Une requête chacun, puis arrêt, sans autre lieu ni autre identité. Nombre de remises valables et réalité des barrés : non mesurés.
- `coindesprix.ma` figurait parmi les hôtes interdits de l'outil SRC-7 (« comparateurs »), sans source. Étudié sur demande de Kamel ; le défi a empêché de trancher.

### Duga depuis Paris (B)

- robots.txt n'interdit pas `/wp-json/`. 25 réponses sur 25 en 200, 5 s au moins entre deux. Tâche supprimée et fichiers du bucket effacés aux deux étapes ;
  aucune clé chez Scaleway.
- 1 855 promotions, 1 146 épuisées, 66 remises insuffisantes, 1 excessive. Prix à 0 : aucun.
- **Doublons** : 39 références sur deux fiches ou plus, dont 8 en stock deux fois avec un prix ou un barré différent. Exemples : casque 7G8F4AA à 359 et
  à 589, même barré 719 ; toner CB542A barré 1 548 et 1 380. Les anciens prix de Duga ne sont donc pas cohérents entre eux.
- À nos références exactes (20, toutes chez Biougnach) : 5 moins chères, 13 égales, 2 plus chères.
- Conditions générales, article 11 : « Toute reproduction […] est interdite sans l'autorisation écrite préalable de DUGA. » Sans décision.

## 5. Règle des trois points (décision de Kamel du 28/12/2026)

| Point | iboga | SmartGSM | Techspace |
|---|---|---|---|
| 1. Magasin à une adresse vérifiable | **oui** : N°140 Marché Municipal, Inezgane ; Casablanca et Marrakech aussi — <https://iboga.ma/our-contacts/> | **manque** : « Derb Ghallef, Casablanca 22350 », ni rue ni numéro — <https://smartgsm.ma/contact/> | **à confirmer** : immeuble 468, Hay Charaf Al Manar 3, Marrakech, mais RDC 1 sur la page et RDC 5 en pied de page — <https://techspace.ma/pages/magasin-marrakech> |
| 2. Produits neufs | indirect : le retour exige un produit « neuf » ; Galaxy A17 sous garantie officielle | **manque** : écrit sur une seule tablette Lenovo | **oui** : « État du Produit : Neuf » sur 10 fiches sur 10 — <https://techspace.ma/products/redragon-k708-pro-lcd-wireless-white-green> |
| 3. Retour ET garantie écrits | **manque la garantie** : retour 7 jours, promotions exclues — <https://iboga.ma/delivery-return-2/> | **oui** : 14 jours et garantie légale — <https://smartgsm.ma/remboursements_retours/> | **oui** sur les fiches : retour si défaut ou erreur, garantie de 6 à 12 mois (absente d'un tapis) — même adresse |
| Conclusion | non retenue | non retenue | retenue si l'adresse est confirmée |

### Texte d'amendement proposé le 28/12/2026, remplacé par le texte validé de la section 9

Le numéro 73 est libre : 70 est pris sur `feat/clics-1`, 71 et 72 sur `ops/sec-auto-2`. Rien n'est écrit dans `docs/CONTRAT-V1.md`.

> **Amendement 73 — Revendeur dont la société n'est pas nommée.** Une source qui ne nomme pas sa société est acceptée seulement si trois points sont
> prouvés, chacun par une page du site : (1) un vrai magasin à une adresse complète et vérifiable ; (2) des produits neufs ; (3) des conditions de retour
> et de garantie écrites. Un seul point manquant : la source n'est pas retenue. Les preuves, avec l'adresse des pages et la date de lecture, sont gardées
> dans le rapport d'audit. Les autres règles de collecte et de prix restent inchangées.

## 6. Ordre conseillé et décisions

1. **Babyfive** : seule source à couvrir poussettes et sièges auto.
2. **Connecto** : 28 PC portables, collecte légère depuis GitHub.
3. **Techspace** : adresse confirmée et amendement 73 validé le 29/12/2026 (section 9).
4. **Duga** : apporte surtout les PC portables absents de Connecto. Il demande Scaleway chaque jour et un dédoublonnage avec Connecto.

SmartGSM est la seule source qui comblerait vraiment les téléphones et les tablettes : 148 téléphones et 20 tablettes. Un message au magasin
(adresse complète, produits neufs) serait le premier pas.

| Décision pour Kamel | Pourquoi |
|---|---|
| Valider ou corriger l'amendement 73 | **tranché le 29/12/2026** : validé avec une correction (section 9) |
| Écarter, pour Connecto et Duga, tout barré au-dessus du double du prix | **tranché le 29/12/2026** : amendement 74, étendu à Babyfive et Techspace (section 9) |
| Babyfive et Duga malgré leurs conditions sur la reproduction | clauses citées sans décision |
| SmartGSM : contacter le magasin, puis autoriser une nouvelle lecture | essai permis épuisé |

## 7. Non prouvé

1. SmartGSM : aucune fiche comparée à la liste ; accès quotidien.
2. Duga : 4 fiches seulement cette fois (5 autres concordaient dans SCW-2) ; part du catalogue en promotion ; fiche inexistante.
3. Les anciens prix de Babyfive, Techspace, SmartGSM et iboga : aucune référence exacte commune avec nos 23 sources.
4. Les dix barrés de Connecto au-dessus du double qui ne viennent pas de Duga.
5. L'existence réelle des magasins : l'audit n'a lu que les pages des sites. Ceux de Techspace ont été confirmés depuis par Kamel (section 9).
6. Techspace : conditions sous `/policies/`, à ouvrir par une personne.
7. Coin des Prix et Oraimo : tout le contenu.
8. La lecture jour après jour n'est montrée que pour Connecto (deux dates). Babyfive et Techspace ont été lus un seul soir.

## 8. Écarts et limites

- Le plan prévoyait deux passages depuis GitHub ; il y en a eu trois. Le troisième, figé avant l'envoi, lit les fiches tirées dans des listes connues seulement
  après le deuxième. Les plafonds de requêtes ont été respectés.
- Le comptage par famille et le repérage de « Tray » viennent d'une relecture à la main, après les résultats. Aucun critère ni seuil n'a changé.
- Le tirage de Duga porte sur les 14 premières pages, seules connues au moment de figer l'étape 2.
- Dépôt public : toutes les pages ont quitté GitHub chiffrées. Elles ne sont lisibles que sur le poste de Kamel.

## 9. Décisions de Kamel du 29/12/2026

Rien n'est écrit dans `docs/CONTRAT-V1.md` : ce sera fait avec le code des sources. Les numéros 73 et 74 sont libres ce jour, dans le contrat et
l'index de toutes les branches.

### Amendement 73, validé avec une correction du point (1)

> **Amendement 73 — Revendeur dont la société n'est pas nommée.** Une source qui ne nomme pas sa société est acceptée seulement si trois points sont
> prouvés : (1) un vrai magasin à une adresse complète, confirmée par une source indépendante du site (carte, annuaire professionnel ou registre) ;
> (2) des produits neufs ; (3) des conditions de retour et de garantie écrites. Les points (2) et (3) se prouvent par une page du site. Un seul point
> manquant : la source n'est pas retenue. Les preuves, avec l'adresse des pages et la date de lecture, sont gardées dans le rapport d'audit. Les autres
> règles de collecte et de prix restent inchangées.

Les mots « chacun par une page du site » du texte proposé sont retirés : ils contrediraient le nouveau point (1).

### Amendement 74, validé

> **Amendement 74 — Prix barré supérieur au double du prix.** Pour Connecto, Duga, Babyfive et Techspace, une offre dont l'ancien prix dépasse le double
> du prix n'est pas publiée.

Effet calculé sur les pages du 28/12/2026. Aucune offre des familles de la section 3 n'est retirée.

| Site | Retenues avant | Barré au-dessus du double | Processeurs « Tray » | Retenues après |
|---|---|---|---|---|
| Connecto | 177 | 12 | 0 | **165** |
| Duga | 642 | 17 | 0 | **625** |
| Babyfive | 562 | 27 | 0 | **535** |
| Techspace | 1 065 | 20 | 13 | **1 032** |

### Techspace : point (1) rempli

Adresse confirmée par Kamel sur Google Maps le 29/12/2026 : Casablanca (Magasin 15, rue Agadir) et Marrakech (El Manar 3, MAG 5). Les points (2) et (3)
étaient déjà prouvés par les fiches (section 5) : les trois points sont remplis. Les processeurs « Tray » restent écartés.
