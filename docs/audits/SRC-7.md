# SRC-7 — Audit de nouvelles sources, les marques d'abord

Lecture seule, 25/12/2026. Aucun collecteur, aucune écriture en base, aucune commande sur le serveur. Critères et code : `scripts/audit/src-7/`.

| Passage | Commit figé | Exécution |
|---|---|---|
| Partie 1, premier passage (26 boutiques) | `c302474` | [51818432729](https://github.com/Flakpak/fidwastafid/actions/runs/51818432729) |
| Partie 1, second passage (7 boutiques) | `3aab94d` | [51822293468](https://github.com/Flakpak/fidwastafid/actions/runs/51822293468) |
| Partie 2, tri de 26 revendeurs | `0d07488` | [51824355984](https://github.com/Flakpak/fidwastafid/actions/runs/51824355984) |
| Partie 2, audit complet de 10 revendeurs | `de1ef2a` | [51824559733](https://github.com/Flakpak/fidwastafid/actions/runs/51824559733) |
| Complément SRC-8, 9 sites (section 6) | `0da5a4d` | [51826290273](https://github.com/Flakpak/fidwastafid/actions/runs/51826290273) |

Le second passage de la partie 2 n'a pas été utilisé : les écarts restants se lisent dans les pages gardées.

Classes : **A** prêt à brancher ; **B** un point manque ; **R** prix de référence, sans promotion ; **C** accès refusé ou contact nécessaire ; **X** écarté.

**Aucune source n'est classée A.** Le critère figé demande « aucune alerte non expliquée », et toutes les sources lisibles ont une alerte
sur la part du catalogue en promotion, ou un autre point manquant. Correction du rapport d'étape : De'Longhi et Braun y étaient en A,
mais un seul prix barré confirmé par boutique ne suffit pas à expliquer 61 % et 97 % du catalogue en promotion. Elles passent en B.

## 1. Marques

« Preuve » : lien depuis le site mondial, adresse sous le domaine de la marque, ou société nommée dans les pages légales. Une société nommée ne prouve pas un mandat de la marque : c'est signalé quand elle est seule.

| Marque | Boutique officielle | Preuve | En ligne | Classe |
|---|---|---|---|---|
| De'Longhi | delonghi.ma | SOCIMAR S.A., RC 10483 (société seule) | oui | **B** |
| Braun (maison) | braunhousehold.ma | SOCIMAR S.A., RC 10483 (société seule) | oui | **B** |
| Skechers | skechers.ma | lien depuis skechers.com ; SPORFLEX, ICE 000101927000055 | oui | **B** |
| Puma | ma.puma.com | sous-domaine de puma.com ; Planet Sport S.A., RC 92353 | oui | **B** |
| Kenwood | kenwoodworld.ma | SOCIMAR S.A., RC 10483 (société seule) | oui | **B** |
| Total (outillage) | totaloutillage.com | BRICOLAB MAROC SARL, Salé (société seule) | oui | **B** |
| Dolidol | dolidol.ma | Société Dolidol, RC 31765 | oui | **B** |
| Sony | sonyworld.ma | AMSTERGI MOROCCO SARL (société seule) | oui | **B** |
| Asus | asus-store.ma | « Asus store Maroc » SARLAU, sans numéro (société seule) ; vend beaucoup d'autres marques | oui | **B** |
| Nespresso | nespresso.com/ma/fr | site de la marque ; Nestlé Maroc S.A., registre d'El Jadida 279 | oui | **B** |
| Richbond | richbond.ma | RICHBOND S.A., RC 32097 | oui | **B** |
| Bosch électroménager | bosch-home.ma | lien depuis bosch-home.com ; BSH Electroménagers, RC 186945 | oui | **R** |
| Garmin | garmin-maroc.com | lien depuis garmin.com ; Garmin Maroc et SOREMAR | prix affichés | **R** |
| Babyliss | babyliss.ma | PELISSARD, Casablanca (société seule) | oui | **R** |
| Guess (sacs) | gcstore.ma | DAMAN SARL, RC 459213 (société seule) | oui | **R** |
| Ingco | ingcomaroc.com | ICE 002200769000079, mais ingco.com renvoie vers une autre adresse (ingco.com/ma) : non prouvée | oui | **R** |
| Samsung | samsung.com/n_africa | site de la marque (SRC-HT-2) | oui, prix sans prix barré | **R** (conditions « usage non commercial ») |
| Lacoste | lacoste.ma | non lue | inconnu | **C** |
| Dyson | dyson.ma | non lue | inconnu | **C** |
| Tecno | ma-store.tecno.com | sous-domaine de tecno.com | oui | **B** (était C ; section 6) |
| Kärcher | karcher.ma | Kärcher Maroc, adresse @karcher.com | non : aucun prix sur les 6 listes lues | **X** (était C ; section 6) |
| Rowenta | rowenta.ma | non lue | inconnu | **C** |
| Xiaomi, Adidas | — | refus le 23/12 | — | **C** (accord de la marque) |
| Tefal, Moulinex | — | refus le 23/12 | — | **C** (accord de la marque) |
| Huawei | Iwashop | IWACO, RC 157559 | oui | **X** pour l'instant : une seule promotion, épuisée |
| LG | lg.com/ma | site de la marque | non : « Voir le revendeur pour le prix » | **X** |
| Oppo | oppo.com/ma | site de la marque | non : aucun prix | **X** |
| Honor | honor.com/ma | site de la marque | non : aucun prix | **X** |
| Siera | siera.ma | MANAR S.A. | non : 144 fiches sans prix | **X** |
| Candy | candy-home.com/fr_MA | site de la marque ; CANDY HOOVER MAROC SARL | non : aucun prix | **X** |

### Marques cherchées sur le web seulement (1e), sans requête vers les sites

| Résultat | Marques |
|---|---|
| Site marocain vu, sans vente directe constatée | Beko, Whirlpool, Dell, Bosch outillage (prix conseillés hors taxes) ; TCL (tcl-electronics.ma, vente à vérifier) |
| Magasins ou distributeur vus, aucune boutique en ligne trouvée | New Balance, Asics (distributeur Planet Sport), Crocs, Tommy Hilfiger, Kiko, Infinix, JBL, L'Occitane (son site mondial indique « No online store »), Chicco |
| Aucune boutique officielle marocaine trouvée | Nike, Reebok, Under Armour, Converse, Vans, Levi's, Timberland, HP, Lenovo, Acer, MSI, Canon, Epson, Realme, Vivo, Hisense, Haier, Philips, Ninja, Shark, MAC, Nuxe, L'Oréal, Makita, Stanley, Lego |

« Aucune trouvée » vaut pour cette recherche, pas comme preuve d'absence.

## 2. Offres et fiches

Deux chiffres sont donnés pour les fiches : le contrôle **figé** avant l'exécution, puis la **relecture** des mêmes pages, sans réseau (`relecture.mjs`). Quatre défauts de lecture ont été trouvés après coup : prix « À l'origine » pris pour le prix courant (Puma), produit simple pris pour un produit à tailles (Kenwood), prix barré écrit sans « DH » (Asus), « Épuisé » caché dans le gabarit de la page (Sony). Le classement suit la relecture.

| Boutique | Lus | En promotion | Offres gardées | Fiches, figé | Fiches, relecture | Fiche inexistante | Photos | Collecte |
|---|---:|---:|---:|---:|---:|---|---|---:|
| De'Longhi | 41 | 25 | 15 | 10/10 | 10/10 | 404 | AVIF, cdn.shopify.com | 2 s |
| Braun | 30 | 29 | 25 | 10/10 | 10/10 | 404 | WebP, sur le site | 2 s |
| Kenwood | 42 | 42 | 39 | 0/10 | 10/10 | 404 | WebP, sur le site | 2 s |
| Skechers | 77 | 31 | 31 | 1/22 | 13/13 lues | 404 | JPEG, sur le site | 36 min |
| Puma | 203 relus | 164 | 164 | 0/10 | 7/10 | 404 | JPEG, sur le site | 3 à 4 min (estimé) |
| Total outillage | 1 118 | 510 | 337 | 10/10 | 10/10 | 404 | JPEG, sur le site | 7 s |
| Dolidol | 99 | 52 | 37 | 9/10 | 9/10 | 404 | WebP, i0.wp.com | 3 s |
| Sony | 71 | 66 | 48 | 5/10 | 10/10 | 404 | AVIF, cdn.shopify.com | 2 s |
| Asus Store | 5 000, incomplet | 2 223 | 1 365 | 0/10 | 10/10 | 404 | WebP, cdn.shopify.com | 1 min (estimé) |
| Nespresso | 7 (accueil) | 7 | 6 | aucune lue | aucune lue | non lue | non lues | non mesurée |
| Richbond | 224 | 6 | 6, sans fiche ouvrable | 0/6 | 0/6 | 404 | JPEG, expertdusommeil.ma | 4 s |

- Rayons : De'Longhi, Braun et Kenwood, petit électroménager ; Skechers et Puma, chaussures et vêtements ; Total, outillage (301 offres sur 337 en Bricolage) ; Dolidol, literie ; Sony et Asus, High-Tech.
- Skechers : 9 des 22 contrôles du premier passage n'ont pas eu lieu (limite de 15 minutes, son robots.txt demande 60 s entre deux requêtes).
- Hébergeurs des photos : robots.txt autorise la lecture partout où il a été lu. Celles de Skechers n'ont pas été téléchargées.
- Offres nouvelles par rapport à la base : **non mesuré**, le dépôt ne contient pas la liste des offres en base.

### Point manquant des classes B

| Boutique | Ce qui manque | Comment le lever |
|---|---|---|
| De'Longhi, Braun | part en promotion de 61 % et 97 %, un seul prix barré confirmé pour chacune | suivre les prix barrés deux à quatre semaines |
| Skechers | tout l'échantillon hors promotions est aussi en promotion (29 sur 29) | suivre les prix barrés deux à quatre semaines ; prévoir une collecte lente |
| Puma | la liste ne donne pas le stock : 3 fiches sur 10 épuisées dans la taille proposée | lire chaque fiche et choisir une taille en stock |
| Kenwood | 42 produits sur 42 en promotion, aucun prix comparable trouvé | suivre les prix barrés, ou demander à SOCIMAR |
| Total outillage | ni RC ni ICE : les CGV renvoient aux mentions légales, qui ne les donnent pas | demander à BRICOLAB MAROC, et son lien avec la marque |
| Dolidol | matelas : prix d'une dimension et prix barré d'une autre (1 fiche sur 10) | lire les prix par dimension ; 53 % du catalogue en promotion, à suivre |
| Sony | conditions : interdiction des « robots ou des outils similaires de collecte » | accord d'AMSTERGI |
| Asus Store | société sans numéro, mandat d'Asus non prouvé | demander RC ou ICE ; à traiter comme un revendeur |
| Nespresso | 403 sur son API pendant l'essai, fiches non lues | nouvel essai sur les pages seulement ; écarter les lots de capsules |
| Richbond | les 6 fiches en promotion répondent 404 ; le site des photos refuse (403, vérification anti-robot) | demander l'adresse des fiches à Richbond |

### Fausses promotions

| Contrôle | Résultat |
|---|---|
| Plus de 50 % en promotion | Skechers 100 % (échantillon), Kenwood 100 %, Braun 97 %, Sony 93 %, Puma 81 % (pages lues), De'Longhi 61 %, Dolidol 53 % |
| Remises toutes identiques | aucune alerte à partir de 10 offres ; Richbond : 6 fois 50 % |
| De'Longhi | prix barré de la Dedica EC685 (2 699 DH) égal au prix normal d'Electroplanet, vu par recherche web. Une seule référence vérifiée |
| Braun | CareStyle 7 Pro : prix barré officiel 3 999 DH, vu à 5 249 DH barré ailleurs par recherche web. Une seule référence vérifiée |
| Sony | 3 prix barrés sur 4 comparables confirmés à 10 % près |
| Asus Store | 191 prix barrés sur 250 comparables confirmés à 10 % près, 6 au-delà du double ; rapprochement automatique par référence, approximatif |

### Clauses des conditions sur la collecte (citées, sans décision)

| Boutique | Citation courte |
|---|---|
| Sony | « utiliser l'exploration de données, des robots ou des outils similaires » (interdit) |
| Ingco | « à des fins personnelles et non commerciales uniquement » ; clause contre le « scraping » |
| Puma | « Toute utilisation commerciale des contenus du Site est interdite sans autorisation » |
| Skechers, Babyliss, Guess | reproduction interdite, « à quelque titre que ce soit, même partiellement » |
| De'Longhi | « Toute reproduction sans autorisation écrite préalable […] est strictement interdite » |
| Oppo | les « robots web » et « outils de capture web » sont cités |
| Kenwood, Braun, Dolidol, Total, Asus, Richbond, Garmin, Nespresso | aucune clause repérée par mots-clés |

## 3. Accès refusés ou impossibles

| Boutique | Blocage exact | Moyen de le lever |
|---|---|---|
| Lacoste | 403, défi Cloudflare | accord de la marque ou du site (robot vérifié) |
| Dyson | 403, page de pare-feu Cloudflare | accord du site |
| Nespresso | 403 sur `/graphql` ; les pages répondaient 200 | nouvel essai sans cette adresse |
| Richbond (site des photos) | 403, vérification anti-robot | accord de Richbond |
| Rowenta | délai dépassé aux deux passages | nouvel essai un autre jour ; même groupe que Tefal |
| Tecno | boutique entièrement en JavaScript ; sa liste répond 406 à une lecture simple | lecture de la même liste au format JSON, ou accord de la marque |
| Kärcher | premier passage à une mauvaise adresse (`www.karcher.ma`, erreur de ma part). `karcher.ma` répond ; aucun prix sur l'accueil, demande de devis | audit complet à autoriser : les deux passages de la partie 1 sont utilisés |

LG et Oppo : passes 1, 3 et 4 faites, sans prix ; la passe 2 (navigateur) était interdite ici. Honor : nouvel essai réussi, sans prix.

## 4. Revendeurs

### Audit complet des dix retenus

Fiches : contrôle figé, puis après lecture des pages gardées. Les écarts : « occasion » lu dans « lors d'occasions spéciales » (Allobébé, Lhmiza) ;
quatre tailles d'Elbarouki, confirmées en stock et au bon prix par la liste du site.

| Revendeur | Société | En promotion | Offres gardées | Fiches | Part en promotion | Fiche inexistante | Photos | Collecte | Classe |
|---|---|---:|---:|---|---|---|---|---:|---|
| Casa Kids | Ilinnov SARL, identifiant 002143728000020, Casablanca | 876 | 762 | 10/10 | 50,5 % | **200** (renvoi vers `/404-page/`) | WebP | 16 s | **B** |
| Gobébé | SOA GROUPE SARL AU, RC 556469, Casablanca | 695 | 355 | 10/10 | 50,9 % | 404 | WebP | 8 s | **B** |
| King Jouet | PLANET JOUETS SARL, RC 110075, ICE 000079315000061 | 150 lues, liste incomplète | 149 | 10/10 | non mesurée ; 30 sur 36 dans un rayon | 404 | PNG | 1 min (estimé) | **B** |
| Allobébé | « Webindustry », sans numéro | 1 012 | 835 | 9/10, puis 10/10 | 66 % | 404 | JPEG | 19 s | **B** |
| Lhmiza | non identifiée | 152 lues sur 703 annoncées | 134 | 9/10, puis 10/10 | toutes les cartes lues | 404 | WebP | 4 min (estimé) | **B** |
| Parkman | Parkman Sarl, Sidi Maarouf, sans numéro | 87 | 87 | 10/10 | 79 % | 404 | WebP | 2 s | **B** |
| Gamer Store Maroc | ICE 003040101000031, RC Tanger 27475 | 353 | 66 au plus | 7/10 | non mesurée | 404 | WebP, supabase.co | 1 min | **B** |
| StoreGSM | non identifiée (sa page CGV répond 500) | 57 | 57 | 10/10 | 33 % | 404 | WebP | 2 s | **B** |
| Electrosalam | « ElectroSalam », sans numéro | 398 | 200 | 9/10 | 99,7 % | 404 | AVIF | 3 s | **X** |
| Elbarouki | non identifiée | 196 | 160 | 6/10, puis 10/10 | 100 % | 404 | AVIF | 2 s | **X** |

| Revendeur | Ce qui manque, ou raison | Comment le lever |
|---|---|---|
| Casa Kids, Gobébé | part en promotion juste au-dessus de 50 % | suivre les prix barrés deux à quatre semaines ; Casa Kids : traiter le renvoi vers `/404-page/` comme une fiche disparue |
| King Jouet | part du catalogue en promotion non mesurée ; le stock n'est lu que sur la fiche | lire tout le catalogue une fois |
| Allobébé | numéro de société ; part en promotion de 66 % | demander RC ou ICE |
| Lhmiza | société : ses mentions légales sont un modèle non rempli (adresse à Phoenix, « Nom de la société »). Un produit affiché à 1 DH (rejeté par la règle) | demander RC ou ICE |
| Parkman | RC ou ICE ; part en promotion de 79 % | demander ; marque propre, prix barrés non comparables ailleurs |
| Gamer Store Maroc | des PC « Comme neuf, garantie 3 mois » sont vendus sans que le titre le dise (3 fiches sur 10) | lire l'état sur chaque fiche et ne garder que le neuf |
| StoreGSM | société inconnue | demander RC ou ICE |
| Electrosalam | prix barrés estimés par le vendeur : 12 produits portent l'étiquette « Prix estimé 30 % ». Société sans numéro. « extraction non autorisée […] strictement interdite » | à reprendre seulement si le vendeur corrige ses prix barrés et donne son accord |
| Elbarouki | aucune société nommée, deux adresses différentes (Rabat et Témara), contact Gmail, 100 % du catalogue barré, surtout des HOKA « importées ». Authenticité non vérifiable ; aucune preuve de contrefaçon | société, et preuve d'achat auprès de la marque |

- Mentions de copie : une fiche Lhmiza (« Type Dyson ») écartée. Une fiche Gobébé (« de type Jeep ») écartée aussi, à tort : c'est une description.
- Prix comparés entre sources : trop peu de références communes en puériculture pour conclure.
- Offres nouvelles par rapport à la base : **non mesuré**.

### Tri des seize autres

| Revendeur | Constat (8 requêtes au plus) | Suite |
|---|---|---|
| Connecto | NEW VISION MARKET, RC 367031 ; 158 promotions, 29 gardées sur 750 produits lus | premier suivant à auditer |
| Evo Trading | RC 383103 ; 26 gardées sur la première page, les suivantes interdites par robots.txt | à auditer |
| Link Solutions | RC 229789 ; 25 gardées, titres mal lus | à auditer |
| Bébémaman | CHRONO BOX SARL, RC 347019 ; 25 gardées | à auditer |
| Parfumerie El Hasnaoui | 6 gardées sur 750 produits lus ; société sans numéro | à auditer |
| EDP | 2 gardées ; 133 produits annoncés en promotion, mal lus | lecture à compléter |
| Sportera | 61 produits annoncés, cartes non lues | lecture à compléter |
| Bikstoys | 10 promotions annoncées, aucune lue | lecture à compléter |
| Keyza | aucune promotion lue, plateforme non reconnue | lecture à compléter |
| Planet Sport | défi Cloudflare dès robots.txt | **C** : accord du site |
| PC Gamer Casa, Next Level PC, La Maison du Bébé | 403, défi Cloudflare | **C** : accord du site |
| Okaidi | 403, pare-feu Akamai | **C** : accord de la marque |
| Flagances | interdit par robots.txt | **C** : accord du site |
| Boutique Orange | l'accueil en https renvoie vers `http://…/offres-mobile`, connexion refusée | **C** : signaler la redirection à Orange, puis nouvel essai |

lattafa.ma : aucune requête, accord de la marque nécessaire.

## 5. Total et ordre conseillé

| Groupe | Sources | Offres gardées |
|---|---|---:|
| 1. Il ne manque que la confirmation des prix barrés | De'Longhi 15, Braun 25, Kenwood 39, Casa Kids 762, Gobébé 355, King Jouet 149, Skechers 31 | 1 376 |
| 2. Lecture plus fine nécessaire | Puma 164, Dolidol 37, Gamer Store Maroc 66 au plus | 267 |
| 3. Société à identifier | Total outillage 337, Allobébé 835, Lhmiza 134, Parkman 87, StoreGSM 57, Asus Store 1 365 | 2 815 |
| 4. Accord ou nouvel essai | Sony 48, Nespresso 6, Richbond (aucune fiche ouvrable) | 54 |
| **Total brut** | | **4 512** |

C'est un maximum : doublons avec la base non mesurés, stock de Puma à lire par taille, plafond de 100 nouvelles offres par enseigne et par passage.

Durée ajoutée par le groupe 1 : environ 1 min 30 sans Skechers, 38 min avec (60 s imposées entre deux requêtes).

Les totaux ci-dessus datent d'avant le complément. De'Longhi, Skechers, Puma, Dolidol, King Jouet et Gobébé sont repris par le lot SRC-8 (amendement 69).

## 6. Complément (SRC-8, partie A)

Une seule exécution, 40 requêtes au plus par site, liste et critères figés avant. Aucun 401, 403, 429 ni défi.

| Site | Lus | En promotion | Offres gardées | Fiches, figé | Fiches, relecture | Société | Classe |
|---|---:|---:|---:|---|---|---|---|
| Connecto | 2 582 | 1 035 | 178 | 0/10 | 10/10 | NEW VISION MARKET SARL, RC 367031, ICE 001841048000033 | **B** |
| Bébémaman | 313 (page des promotions) | 313 | 87 | 10/10 | 10/10 | CHRONO BOX SARL, RC 347019 | **B** |
| Sportera | 88 (page des promotions) | 88 | 85 | 0/10 | 10/10 | « édité par Sportera », sans numéro | **B** |
| Nespresso | 122 | 107 | 40 | 7/10 | 9/9 lisibles | Nestlé Maroc S.A., registre d'El Jadida 279 | **B** |
| EDP | 133 | 106 | 34 | 10/10 | 10/10 | non trouvée | **B** |
| Link Solutions | 34 | 34 | 27 | 9/10 | 9/10 | LINKS SOLUTIONS SARL, RC 229789, ICE 001541270000068 | **B** |
| Evo Trading | 46 (première page) | 28 | 25 | 0/10 | 10/10 | RC 383103, ICE 001967609000002 | **B** |
| Tecno | 30 sur 546 | 9 | aucune | non lues | non lues | non identifiée | **B** |
| Kärcher | 6 listes | aucun prix | aucune | sans objet | sans objet | Kärcher Maroc | **X** |

| Site | Constat | Ce qui manque, ou comment reprendre |
|---|---|---|
| Connecto | 40 % du catalogue en promotion, le plus proche de la classe A. 13 des 194 promotions disponibles ont un prix barré supérieur au double du prix (imprimante HP Neverstop 1200w : 3 600 barré à 9 919 DH) | expliquer ou écarter ces 13 prix barrés |
| Bébémaman | toutes les pages de promotions lues ; 30 % des remises valent 10 % | part du catalogue en promotion à mesurer |
| Sportera | les fiches ont bien une taille en stock au prix annoncé | demander RC ou ICE |
| Nespresso | 69 % des remises valent 20 % : « Year End Promotion », jusqu'au 31/12/2026. La dixième fiche est interdite par robots.txt. Aucun appel à `/graphql` | relire après le 31/12 pour voir les prix revenir au tarif normal |
| EDP | 109 mentions « Rappelle <parfum> » (parfums inspirés), 47 produits épuisés | société ; écarter les parfums inspirés |
| Link Solutions | un produit annoncé en stock par la liste est épuisé sur sa fiche | lire le stock sur la fiche ; part en promotion à mesurer |
| Evo Trading | les pages suivantes sont interdites par robots.txt ; vend aussi du reconditionné | ne lire que la première page et filtrer l'état ; part en promotion à mesurer |
| Tecno | la liste JSON répond 200, sans clé. Elle contient des produits d'essai (« BD test1 », « CAMON 50 Pro » à 30 000 DH) et des doublons par vendeur | société du vendeur ; à reprendre quand la liste sera propre |
| Kärcher | cartes sans prix, formulaire de contact à la place | rien à reprendre tant que les prix ne sont pas en ligne |

Écarts entre contrôle figé et relecture : bandeau « code C50 » commun à toutes les pages (Connecto), menu « Reconditionnés » (Evo Trading), tailles (Sportera),
adresse interdite et pages à variantes (Nespresso). Les pages gardées ont été relues sans nouvelle requête.

### Sociétés, par recherche web seulement

| Site | Trouvé | Source |
|---|---|---|
| totaloutillage.com | BRICOLAB MAROC SARL (associé unique), Laayayda, Salé : **RC 40235 Salé, ICE 003552388000094** | <https://bricolab.ma/mentions-legales/>, autre site de la même société |
| Allobébé | Webindustry : aucun numéro trouvé | <https://www.allobebe.ma/conditions-generales-vente-jouet/> |
| Parkman | « Parkman », SARL, 100 000 DH, avenue Mers Sultan, Casablanca : numéros masqués, adresse différente de celle du site | <https://www.charika.ma/societe-parkman-1362498> |
| StoreGSM | rien trouvé | — |
| Lhmiza | adresse au Technopark de Casablanca, ni société ni numéro | <https://lhmiza.ma/a-propos/> |
| Asus store Maroc | SARLAU, Casablanca : aucun numéro trouvé | <https://www.asus-store.ma/pages/terms-of-service> |

Total outillage : la société est maintenant identifiée. Restent la preuve du mandat de la marque et le suivi des prix barrés.

## 7. Non retenues pour l'instant

| Site | Raison | Moyen de reprendre |
|---|---|---|
| Kenwood | signes de promotion permanente : l'airfryer HFP76.000BK reste à 1 899 / 1 499 DH pendant les « Soldes d'été 2026 » et encore ensuite. Prix utiles comme référence | relecture vers le 05/01 : des prix doivent avoir bougé |
| Braun | plusieurs mixeurs ont le même prix barré et le même prix sur une ancienne et une nouvelle version de la page. Prix utiles comme référence | même relecture |
| Casa Kids | prix barrés peu fiables : la même poussette Belecoo à 1 399 DH est barrée à 3 200 DH dans un coloris et à 2 300 DH dans un autre ; un produit est barré à 11 200 800 DH | même relecture, puis un contrôle des prix barrés par modèle |

Constats de prix : pages vues par recherche web le 25/12, transmis avec la demande du lot SRC-8.

Relecture prête, **non programmée** : `gh workflow run src-ht-essai.yml --ref audit/src-7 -f partie=relecture-05-01`, avec le même code. Les prix lus se comparent
à ceux des exécutions 51818432729 (Kenwood, Braun) et 51824559733 (Casa Kids), dont les pages expirent le 08/01/2027 : les télécharger avant.

## 8. Essai de www.marjane.ma (25/12/2026)

Un seul lancement signé depuis un runner GitHub (exécution 51856941092, code figé en a5e5a4f), contrôle de la clé réussi. Un envoi sur les deux permis.

| Lecture | Code | server | cf-mitigated | cf-ray | location |
|---|---|---|---|---|---|
| `/robots.txt`, 22:24 UTC | **403** | cloudflare | absent | a6fb40fafb254518-PDX | absent |
| page « four posable » | non demandée, arrêt au premier 403 | — | — | — | — |

Titre : « Access Restricted ». Texte visible, repris en anglais, espagnol, allemand et arabe : « Access Restricted / Accès Restreint. Votre IP : ... Accès non disponible dans votre région. »

- **Nature** : blocage par région, avec une page propre au site, servie derrière Cloudflare. Ni défi, ni « you have been blocked », ni code 1010 ou 1020.
- **Ce que le texte met en cause** : l'origine de la requête, pas l'identité du robot. `PDX` désigne le centre Cloudflare de Portland (États-Unis) qui l'a reçue.
- **Non établi** : si le robot signé serait accepté depuis une région admise, et si robots.txt autorise la page. Produits, prix et prix barrés : non mesurés.
- **Moyen de le lever** : accord de Marjane pour admettre le robot signé quelle que soit la région. Aucun changement d'adresse ni proxy.

L'essai du 23/12 n'avait pas gardé le corps du refus. Correction : il visait déjà `www.marjane.ma` (`scripts/audit/src-ht-2/bloques.json`,
commit b6b9051), et non l'adresse sans « www ».

## 9. Essai région, depuis le serveur (25/12/2026, 22:33 UTC)

Accord de Kamel pour cet essai unique : lecture depuis le serveur de production, sans signature. Un seul curl par site, `/robots.txt` seulement,
User-Agent exact du robot, 2 s entre deux, redirections non suivies. Rien n'a été écrit ni installé sur le serveur.
Adresses : celles jouées le 23/12 (`bloques.json`), le document SRC-HT-2 ne donnant que les noms de domaine.

| Site | GitHub, signé (23/12 ; Marjane 25/12) | Serveur, non signé | server | cf-mitigated | cf-ray | Titre et phrase affichée |
|---|---|---|---|---|---|---|
| www.marjane.ma | 403, page de région | **403**, même page | cloudflare | absent | a6fb4e319c56e5da-FRA | « Access Restricted » : « Accès non disponible dans votre région. » |
| www.marjanemall.ma | 403, « you have been blocked » | **403**, défi | cloudflare | challenge | a6fb4e3f0c949165-FRA | « Just a moment... » : « Enable JavaScript and cookies to continue » |
| www.electroplanet.ma | 403, « you have been blocked » | **403**, même page | cloudflare | absent | a6fb4e4cbfe3d9c4-FRA | « Attention Required! » : « Sorry, you have been blocked » |
| duga.ma | 403, « you have been blocked » | **403**, même page | cloudflare | absent | a6fb4e5a3b7d7c98-FRA | « Attention Required! » : « Sorry, you have been blocked » |
| supeco.ma | redirection vers construction.supeco.ma, puis 403 | **302**, même redirection | cloudflare | absent | a6fb4e67dc25e858-FRA | aucune ; location `https://construction.supeco.ma/` |
| www.atacadao.ma | 403, « you have been blocked » | **302** | cloudflare | absent | a6fb4e75495bd288-FRA | aucune ; location `https://atacadaomaroc.ma/robots.txt` |
| www.acima.ma | 403, « you have been blocked » | **403**, défi | cloudflare | challenge | a6fb4e82dbccf49b-FRA | « Just a moment... » : « Enable JavaScript and cookies to continue » |
| www.defacto.com | 403, Akamai | **403** | absent | absent | absent | « Access Denied » : « You don't have permission to access… » |
| www.zara.com | 403, Akamai | **403** | absent | absent | absent | « Access Denied » : « You don't have permission to access… » |

Aucun 200 : robots.txt n'a été lu sur aucun site, ses règles pour notre robot restent inconnues. `FRA` : centre Cloudflare de Francfort.

- **Marjane : piste non confirmée telle que posée.** Le refus n'est pas propre à la région des machines GitHub : le serveur reçoit la même page.
  Le texte parle bien de région ; les deux origines seraient donc hors de la zone admise. Aucune origine n'ayant été acceptée, un refus du robot
  lui-même n'est pas écarté.
- **Atacadao : seul site qui ne refuse plus au premier envoi.** L'origine peut l'expliquer, mais aussi l'absence de signature, ou un changement du
  site depuis le 23/12. La nouvelle adresse n'a pas été lue.
- **Marjane Mall et Acima** : la réponse change (défi au lieu du blocage), le refus reste. **Supeco** : même redirection, la suite n'a pas été lue.
- **Electroplanet, Duga, Defacto, Zara** : même refus des deux côtés, rien n'indique une cause de région.

Limite : deux choses changent à la fois entre les essais, l'origine et la signature, et deux jours les séparent (sauf Marjane).
