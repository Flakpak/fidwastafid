# SRC-HT-2 — Nouvelles enseignes, constructeurs et nouvel essai des enseignes bloquées (23/12/2026)

Lecture seule : aucune écriture en base, aucun dépôt, aucune modification de `apps/pipeline` ni de `packages/robot`,
aucune action sur le serveur, aucune mise en service. **Un seul essai**, depuis un runner GitHub
([run 51397288681](https://github.com/Flakpak/fidwastafid/actions/runs/51397288681)), par le client signé commun.
Critères et code figés dans le commit `b6b9051` avant l'essai ; règles de lecture : `scripts/audit/src-ht-2/README.md`.

**549 requêtes** : 42 pour le lot A (29 sites, 3 au plus chacun), 507 pour le lot B (37 sites, 39 au plus chacun).
robots.txt, redirections et échecs compris.

## 1. Conclusion

| Classe | Sites |
|---|---|
| **A** | **Le Mobilier** seul (Maison : aucune offre dans les familles recherchées) |
| **Il ne manque que la société** (tout le reste est vérifié) | iStyle, Chorafa Phone, Mokhtar GSM, One Store Officiel, Playstore |
| **R** (prix de référence) | Samsung Maroc (réserve sur ses conditions, §4), Iwashop (Huawei, peu de produits) |
| **Mis de côté**, décision de Kamel | Beauty Mall, Hey Para, MGames Store (plus de 80 % en promotion) ; Mojaa, Sentoria (authenticité) |
| **Pas A : contrôle des fiches insuffisant** | inwi, Mediazone, Teleboutique, SmartGSM, Zonetech |
| **X** | Access Computer (occasion), ISSA Mobiles (société non renseignée), Gamezone (hébergement suspendu) |
| **C** | sites bloqués, injoignables ou sans promotion lisible (§2 et §3) |

Aucun site A strict ne couvre iPhone, Xiaomi, Honor, Oppo, tablettes, PC portables, consoles, parfums ou baskets.

## 2. Lot A — enseignes bloquées

Nature du blocage : **défi** = Cloudflare demande une vérification (`cf-mitigated: challenge`) ; **règle du site** = page
de blocage Cloudflare « you have been blocked », décidée par le pare-feu du site ; **Akamai** = autre pare-feu.
La dernière colonne est une déduction de la nature du blocage, pas un résultat d'essai.

| Enseigne | Requêtes | Réponse exacte | Nature | Ce qui manque |
|---|---:|---|---|---|
| marjane.ma | 1 | robots.txt 403, `server: cloudflare`, sans `cf-mitigated` | règle du site **probable** : mêmes en-têtes que marjanemall.ma, corps du refus non lu | accord de Marjane |
| marjanemall.ma | 1 | robots.txt 403, page « you have been blocked » | règle du site | accord de Marjane |
| electroplanet.ma | 1 | robots.txt 403, même page | règle du site | accord de l'enseigne |
| duga.ma | 1 | robots.txt 403, même page | règle du site | accord de l'enseigne |
| supeco.ma | 2 | redirigé vers construction.supeco.ma, 403, même page | règle du site | accord de l'enseigne |
| atacadao.ma | 1 | robots.txt 403, même page | règle du site | accord de l'enseigne |
| acima.ma | 1 | robots.txt 403, même page | règle du site | accord de l'enseigne |
| kitea.ma | 1 | robots.txt 403, défi | défi | accord Cloudflare, peut suffire |
| ultrapc.ma | 1 | robots.txt 403, défi | défi | accord Cloudflare, peut suffire |
| lcwaikiki.ma | 1 | robots.txt 403, défi | défi | accord Cloudflare, peut suffire |
| mrbricolage.ma | 1 | robots.txt 403, défi | défi | accord Cloudflare, peut suffire |
| orchestra.ma | 3 | robots.txt 200, accueil 403, défi | défi | accord Cloudflare, peut suffire |
| marwa.com | 2 | robots.txt 200, accueil 403, défi | défi | accord Cloudflare, peut suffire |
| flormar.ma | 2 | robots.txt 200, accueil 403, défi | défi | accord Cloudflare, peut suffire |
| expertdusommeil.ma | 2 | robots.txt 200, accueil 403, défi | défi | accord Cloudflare, peut suffire |
| defacto, zara, bershka, pullandbear, massimodutti, stradivarius, oysho | 1 chacun | robots.txt 403 | Akamai | accord de l'enseigne |
| **decathlon.ma** | 3 | robots.txt, accueil et `/5080-promotions` 200, 103 prix lus | **répond** | rien |
| **digitronics.ma** | 3 | robots.txt et accueil 200 | **répond**, page promotions non lue (plafond atteint) | lire `/fr/promotions` |
| besport.ma | 3 | robots.txt 200, accueil non lu (redirections) | indéterminé | — |
| planetsport.ma | 1 | robots.txt 200 avec un en-tête `cf-mitigated` | arrêt par prudence, indéterminé | — |
| miniso.ma | 1 | robots.txt 503 | erreur du serveur | réessayer |
| celio-maroc.com | 2 | accueil 503 (LiteSpeed) | erreur du serveur | réessayer |
| cosmoselectro.ma | 1 | certificat auto-signé | injoignable | certificat valide côté enseigne |

Pourquoi « peut suffire » : l'accord Cloudflare fait reconnaître le robot, mais chaque site garde la main sur ses propres
règles. Seule une relance de `scripts/audit/reprise-bloques.ts`, à l'identique, le dira.

## 3. Lot B — nouvelles enseignes

« Justes » : fiches contrôlées justes / fiches contrôlées. Moins de 10 promotions gardées : toutes sont contrôlées.
« Gardées » : promotions en stock retenues par `evaluerRemise`, occasion et contenus exclus écartés.

### 3.1 Sites dont les promotions ont été lues

| Enseigne | Méthode | Lus | Promotions | Gardées | Justes | Requêtes | Fiche inexistante | Classe et raison |
|---|---|---:|---:|---:|---:|---:|---|---|
| Le Mobilier | HTML PrestaShop, `/399-promotions` | 290 | 290 | 276 | 10/10 | 39 | 404 | **A** |
| iStyle | Shopify `products.json` | 924 | 74 | 9 | 9/9 | 16 | 404 | société non trouvée dans les pages lues ; se présente comme revendeur Apple agréé |
| Chorafa Phone | HTML | 19 | 7 | 6 | 6/6 | 14 | 404 | société non trouvée |
| Mokhtar GSM | HTML | 9 | 6 | 6 | 6/6 | 15 | 404 | magasin et adresse à Derb Ghallef, mais ni RC ni ICE |
| One Store Officiel | HTML Next.js | 26 | 7 | 4 | 4/4 | 12 | **200** | société non trouvée ; téléviseurs seulement |
| Playstore | HTML PrestaShop | 99 | 14 | 7 | 7/7 | 19 | 404 | page de mentions légales repérée, non lue |
| inwi | HTML du catalogue | 28 | 12 | 12 | 2/10 | 38 | **200** | 8 fiches « En rupture de stock » |
| Mediazone | HTML | 13 | 54 | 42 | 2/10 | 39 | **200** (renvoi vers la liste) | 8 fiches en rupture, non signalées par la liste |
| Teleboutique | WooCommerce Store API | 121 | 114 | 105 | 5/10 | 16 | 404 | prix « de… à… » : le prix barré de l'API n'est pas sur la fiche ; société non trouvée |
| SmartGSM | WooCommerce Store API | 136 | 124 | 113 | 6/10 | 17 | 404 | même défaut ; société non trouvée |
| Zonetech | WooCommerce Store API | 1589 | 1554 | 426 | 9/10 | 32 | 404 | une fiche « Comme Neuf » non signalée par l'API |
| MGames Store | WooCommerce Store API | 530 | 519 | 334 | 9/10 | 21 | 404 | 86 % en promotion ; 1 fiche en délai dépassé ; société non trouvée |
| Beauty Mall | WooCommerce Store API | 2400 sur 13 746 | 2400 | 1989 | 10/10 | 39 | 404 | **100 %** des produits lus en promotion |
| Hey Para | Shopify `products.json` | 4642 | 4576 | 45 | 10/10 | 34 | 404 | **99 %** en promotion |
| Mojaa | Shopify `products.json` | 1391 | 1076 | 958 | 10/10 | 21 | 404 | 77 % en promotion ; baskets de marque, société non trouvée |
| Sentoria | Shopify `products.json` | 84 | 45 | 22 | 10/10 | 18 | 404 | parfums de marque, société non trouvée |
| Access Computer | HTML | 97 | 78 | 41 | 10/10 *(faux)* | 21 | 404 | **X** : la relecture trouve 8 fiches « occasion » ou « comme neuf » sur 10 |
| Iwashop (Huawei) | HTML | 1 | 1 | 1 | 0/1 | 8 | 404 | **R** ; la seule promotion est épuisée |

### 3.2 Sites sans promotion lue

| Enseigne | Requêtes | Constat | Classe |
|---|---:|---|---|
| Samsung Maroc | 10 | 13 smartphones avec prix en MAD, aucune promotion lue | **R** |
| Oppo Maroc | 7 | aucun prix sur les pages lues | C |
| LG Maroc | 5 | aucun prix lisible sans JavaScript | C |
| Tefal Store | 4 | Shopify, `products.json` **401** : arrêt | C |
| Xiaomi, Adidas | 1 chacun | 403 Akamai | C |
| Honor Maroc | 2 | délai dépassé | C |
| Iris | 1 | 403, défi Cloudflare | C |
| Setup Game | 2 | 403, défi Cloudflare | C |
| Sporteo | 1 | robots.txt 403 (hcdn) | C |
| Parachezvous | 2 | accueil 403 (LiteSpeed) : la part en promotion n'a pas pu être regardée | C |
| Boutique Orange | 3 | redirigée vers `http://boutique.orange.ma`, connexion refusée | C |
| Boutique Maroc Telecom | 1 | délai dépassé ; adresse non confirmée | C |
| Gamezone | 4 | « Account Suspended » | X |
| ISSA Mobiles | 9 | prix lisibles, aucun prix barré ; mentions légales « [À COMPLÉTER] » | X |
| Boutika | 11 | prix lisibles, aucun prix barré lu sur les pages vues ; SARL à Casablanca | C |
| Dream Beauty | 8 | prix lisibles, aucun prix barré lu ; Mohammedia | C |
| Lattafa Maroc | 8 | se dit distributeur officiel ; prix chargés par JavaScript | C |
| Jabador Maroc | 8 | page `/store/promotion` présente, prix non lus par l'outil | C, à reprendre |

### 3.3 Familles recherchées, lien, image, référence

Comptes sur les promotions **gardées**. Le lien direct vers la fiche existe partout.

| Enseigne | Familles recherchées | Image dans la liste | EAN ou référence |
|---|---|---|---|
| iStyle | 3 iPhone, 1 tablette, 4 MacBook | 9 sur 9 | référence 9 sur 9 |
| Chorafa Phone | 2 iPhone (17 Pro, 17 Pro Max) | non relevé ici | non |
| Mokhtar GSM | 3 Oppo Find X9 (l'outil en compte 2) | non relevé ici | non |
| Playstore | 1 console (Switch Lite) | non relevé ici | non |
| Mediazone | 33 PC portables, 1 iPhone, stock non fiable | 0 sur 42 | non |
| Mojaa | 383 baskets | 958 sur 958 | référence 958 ; EAN sur 6 fiches sur 10 |
| Sentoria | 22 parfums (l'outil n'en reconnaît aucun par le titre) | 22 sur 22 | référence 5 sur 22 |
| Beauty Mall | 8 parfums, 539 soins | 1762 sur 1989 | référence 1984 ; EAN sur 6 fiches sur 10 |
| Hey Para | 33 soins | 45 sur 45 | référence 45 ; EAN sur 10 fiches sur 10 |
| Zonetech | 10 « consoles », surtout jeux et accessoires | 424 sur 426 | référence 14 sur 426 |
| Le Mobilier | 0 (11 faux positifs : « crème », « console » de meuble) | 115 sur 276 | non |

## 4. Preuves pour les sites A et R

**Le Mobilier** : robots.txt autorise `/399-promotions` ; exploité par 33INVEST S.A.R.L, RC 294739 (mentions du site) ;
prix en « DHS T.T.C » ; les 10 fiches montrent l'ancien prix et un état de stock (« Expédition immédiate », « En stock »).
Conditions, citation : « La reproduction illimitée ou massive, la copie du contenu ». Aucune clause sur les robots trouvée.
Le paramètre `?p=` renvoie toujours la même page complète : 1 requête suffit, 23 pages ont été relues pour rien.

**Samsung Maroc** : prix dans le JSON-LD des pages de liste. Exemples du 23/12 : Galaxy A55 5749, A07 2490, S26 12 990,
S26 Ultra 16 990 DH. Réserve : SRC-HT-0 avait relevé une clause explicite sur la collecte automatisée ; elle n'a pas été
relue ici. À trancher avant tout usage.

**Iwashop** : exploité par IWACO (ICE 000028308000044, RC 157559), se présente comme site officiel Huawei au Maroc.
Une seule fiche lue (FreeBuds SE 3).

**iStyle** peut aussi servir de prix de référence Apple (62 iPhone, iPad et MacBook disponibles avec prix), sous la même
réserve d'identité ; c'est un revendeur, pas le constructeur.

**Mojaa** : ses conditions visent les « procédés automatisés non autorisés ». À peser avant toute décision.

## 5. Simulation du premier jour, sans écriture

Ordre réel du pipeline : contenu exclu, épuisé, `evaluerRemise`, prix gonflé, plafond de 100. « Autre » : part classée
en « Autre » **sans** catégorie par défaut pour l'enseigne ; avec une catégorie par défaut, elle est de 0 % partout.
Seul Le Mobilier est A : les autres lignes montrent ce que la source donnerait si sa réserve tombait.

| Enseigne | Entrées | Dont familles recherchées | « Autre » sans défaut |
|---|---:|---|---:|
| **Le Mobilier (A)** | 100 | 0 | 81 % |
| iStyle | 9 | 8 | 100 % |
| Chorafa Phone | 6 | 2 | 100 % |
| Mokhtar GSM | 6 | 3 | 50 % |
| Playstore | 7 | 1 | 57 % |
| One Store Officiel | 4 | 0 | 25 % |
| Mojaa | 100 | 61 baskets | 79 % |
| Beauty Mall | 100 | 15 soins | 70 % |
| Hey Para | 45 | 33 soins | 89 % |
| Sentoria | 22 | 22 parfums | 100 % |
| MGames Store | 100 | 1 console | 73 % |
| Zonetech | 100 | 2 consoles | 79 % |
| Mediazone | 42 | 34 | 52 % |
| Teleboutique | 100 | 17 | 88 % |
| SmartGSM | 100 | 31 | 75 % |
| inwi | 12 | 12 dans la liste, 8 des 10 contrôlées en rupture | 100 % |

L'objectif de moins de 10 % en « Autre » n'est donc tenu qu'avec une catégorie par défaut par enseigne. Pour un site
généraliste, ce réglage masque des erreurs : Beauty Mall place des produits en « Enfants & Jouets » et « Alimentaire ».

## 6. Familles toujours sans source A

| Famille | Meilleure piste | Ce qui bloque |
|---|---|---|
| iPhone, tablette, MacBook | iStyle, puis Chorafa Phone | société à identifier |
| Oppo | Mokhtar GSM | société à identifier |
| PC portable | Mediazone | stock à lire sur chaque fiche |
| Console | Playstore (1 offre) | société à identifier, volume très faible |
| Parfum | Sentoria, Beauty Mall | décision de Kamel |
| Baskets, Adidas, Nike | Mojaa | décision de Kamel |
| Xiaomi, Honor, Realme | SmartGSM, Teleboutique | prix barrés non confirmés sur les fiches |
| Infinix | aucune | — |

## 7. Limites et écarts, à lire avant toute décision

- **Correction après l'essai.** L'analyse de MGames Store plantait sur la fiche en délai dépassé. Une ligne corrigée
  (`c.conditions?.length`), puis relecture des pages déjà enregistrées, **sans nouvelle requête**. Aucun critère ni seuil
  changé. Les autres sites gardent le même résultat à la relecture.
- **Aucune requête ajoutée après lecture des résultats.** Les pages de mentions légales repérées trop tard (iStyle,
  Playstore, Mojaa, One Store) n'ont pas été lues : « société non trouvée » ne veut pas dire « société inexistante ».
- **Occasion.** L'outil a jugé Access Computer 10/10 : ses fiches déclarent `NewCondition` dans leurs données, alors que le
  texte dit « occasion ». Un futur scraper devra lire l'état affiché, pas seulement les données structurées.
- **Prix non lus ne veut pas dire absents** : Jabador Maroc, Lattafa Maroc, LG et Oppo n'ont pas passé les quatre passes
  imposées par `docs/SPIKE-SOURCES.md` avant un verdict négatif définitif.
- **Mediazone** : l'API n'a pas été trouvée ; le compte « lus » (13) ne couvre pas les 54 promotions des listes.
- **Prix gonflé** : comparé aux seuls prix lus pendant l'audit, la base n'étant pas interrogée.
- **besport.ma** : le script affiche « interdit-robots » ; en réalité, le plafond de 3 requêtes était atteint.

## 8. Relancer

`scripts/audit/reprise-bloques.ts` relit la liste `scripts/audit/src-ht-2/bloques.json` à l'identique, depuis un runner
GitHub. Le workflow temporaire a été retiré ; il se retrouve dans le commit `7d80a60`.

---

## 9. SRC-HT-3 — second essai (23/12/2026)

**Nouvel essai, déclaré comme tel.** Les résultats ci-dessus (sections 1 à 8) sont ceux de SRC-HT-2 et ne sont pas réécrits.
Critères et code figés dans le commit `7d3897f` avant l'envoi ; un seul essai, depuis un runner GitHub
([run 51401778827](https://github.com/Flakpak/fidwastafid/actions/runs/51401778827)), par le client signé commun.
139 lignes au journal, demandes refusées par le client comprises. Règles : `scripts/audit/src-ht-3/README.md`.

### 9.1 Sociétés

| Site | Société affichée | Page lue | Clause relevée | Verdict |
|---|---|---|---|---|
| iStyle | SOUTHCOMP DISTRIBUTION MAROC (SCDM), SARL, RC Casablanca 108287 ; groupe Midis cité | `/pages/terms-and-conditions`, `/pages/about-us` | reproduction « illimitée ou massive » interdite | **confirmée** |
| Playstore | JEUX VIDÉO MAROC, RC 74722, ICE 001725280000041, Meknès | `/fr/content/qui-sommes-nous` | reproduction ou utilisation sans autorisation écrite interdite | **confirmée** |
| Mojaa | DGMC SARL, RC 538197, ICE 003032021000038, Casablanca | `/pages/mentions-legales` et une seconde page | « extraction ou exploitation, totale ou partielle » interdite sans accord | **confirmée** ; clause acceptée par Kamel (prompt SRC-HT-3) |
| Chorafa Phone | aucune ; adresse à Derb Ghallef | contact, confidentialité | — | non confirmée |
| Sentoria | aucune ; e-mail et téléphone seulement | contact, coordonnées | — | non confirmée |
| SmartGSM, Teleboutique | rien lu : robots.txt en délai dépassé | — | — | **non vérifiée** |

L'outil n'a pas reconnu les numéros RC et ICE : ils ont été relevés à la relecture du texte des pages gardées.

### 9.2 Audits complétés

| Site | Requêtes et arrêt | Résultat | Classe |
|---|---|---|---|
| Digitronics | défi Cloudflare (403) sur `/fr/promotions` : arrêt | 6 promotions vues à l'accueil, aucune contrôlée | bloqué ; l'accord Cloudflare peut suffire |
| iboga.ma | 18 requêtes | 300 produits lus sur 1087 en promotion ; 165 gardées, 10/10 justes ; 123 épuisées ; fiche inexistante 404 | pas A : aucune société affichée |
| gsm.ma | erreur TLS dès robots.txt | rien lu | injoignable |
| SmartGSM, Teleboutique | délai dépassé dès robots.txt | variantes **non lues** | inchangé, pas A |
| Mediazone | 40 requêtes, 37 fiches sur 42 | 12 en stock et justes, 24 en rupture, 1 prix absent | **A sous réserve** (voir dessous) |
| inwi | 29 requêtes, 13 fiches sur 13 | 4 en stock et justes, 9 en rupture | pas A tant que la réserve n'est pas levée |
| Jabador Maroc | 403 du serveur sur la première fiche : arrêt | 48 promotions lues dans la liste, 0 contrôlée | bloqué |
| Lattafa Maroc | 12 au plus | prix et disponibilité dans 6 fiches sur 6, aucun prix barré dans le HTML | pas A : prix barré illisible |
| Decathlon | 10 requêtes | 1287 produits, 54 pages ; 5 fiches : 3 justes, 2 épuisées | **A**, à condition de lire le stock sur la fiche |

- **Mediazone** : « Nethub SARL » est nommée en pied des conditions, sans RC ni ICE. Les conditions interdisent « toute
  extraction, même partielle, des bases de données ». Les 12 offres sont surtout des PC portables. À décider par Kamel.
- **inwi** : le bouton « Smartphone seul » donne un prix sans SIM ni engagement (Galaxy S25+, S25, A25, Redmi Note 13 Pro).
  Mais la fiche contient « Pour récompenser votre fidélité, les modèles suivants sont à prix préférentiels » : rien ne
  prouve que ce prix est ouvert à tous.
- **iboga.ma** : familles gardées 4 Xiaomi, 4 Samsung, 1 Honor, 1 Realme ; **aucun Infinix** gardé dans la partie lue.
- **Lattafa** : l'ancien prix n'existe que dans une base interrogée par le JavaScript, avec une clé présente dans le code du
  site. Elle n'a pas été utilisée. La passe par navigateur est interdite par les règles de l'essai : passe **non faite**.
- **Decathlon** : la liste ne dit pas le stock ; la fiche le donne dans le JSON-LD, pour chaque coloris. L'outil ne rapprochait
  pas la fiche de son coloris : il annonçait 4 fiches justes, stock inconnu sur 3. **Relecture à la main des pages gardées,
  sans nouvelle requête** : 3 justes et en stock, 2 épuisées (moulinet à 99 DH, veste camo à 269 DH).
- **Playstore vend aussi de l'occasion** (consoles, jeux, lunettes) dans sa page de promotions : filtre « neuf » indispensable.

### 9.3 Samsung Maroc

| Page | Clause (citation) |
|---|---|
| `shop.samsung.com/ma/terms-and-conditions` | usage « personnel et non commercial uniquement » ; toute autre utilisation y est interdite |
| `samsung.com/n_africa/info/legal/` | interdit aussi l'utilisation ou la reproduction des informations du site |

Aucune mention des robots ni de l'extraction n'a été trouvée sur ces deux pages. La page des offres présente des campagnes,
sans liste de prix barrés lisible. **Aucune décision n'est prise ici.**

### 9.4 Decathlon : depuis quand, et pourquoi aucune alerte

| Question | Constat (journaux des collectes) |
|---|---|
| Depuis quand répond-il ? | au moins depuis le 13/12, premier jour du contrôle ; avant, aucun relevé |
| Que dit le contrôle ? | chaque jour « inaccessible (HTTP 200 sans produit reconnu) » |
| Alerte « de nouveau accessible » ? | **jamais partie** |
| Pourquoi ? | les prix sont affichés sans centimes (« 299 MAD ») ; notre lecture exigeait « ,00 » et ne reconnaissait aucun produit |

### 9.5 Conclusion

| Classe | Sites |
|---|---|
| **A**, à coder (SRC-6) | Decathlon, iStyle, Playstore, Le Mobilier, Mojaa |
| **A sous réserve**, décision de Kamel | Mediazone |
| À relire avec accord de Kamel (site injoignable ce jour-là) | SmartGSM, Teleboutique, gsm.ma |
| Pas A | inwi (réserve fidélité), iboga.ma, Chorafa Phone, Sentoria (société), Lattafa (prix barré) |
| Bloqués | Digitronics, Jabador Maroc |

Familles toujours sans source A : Oppo, Honor, Realme, Infinix, Xiaomi (téléphones), parfums ; PC portables hors Apple sauf Mediazone.
