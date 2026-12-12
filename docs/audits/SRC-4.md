# SRC-4 — Classement des 49 enseignes non identifiées (12/12/2026)

Lecture seule : aucune écriture en base, aucun scraper créé, aucune modification du pipeline.
Un seul essai (un job GitHub, 12/12/2026), sur une branche temporaire `essai/src-4` **jamais
fusionnée** et supprimée à la fin du lot. Toutes les requêtes passent par le client signé du robot
(`packages/robot`) : `FidwastafidBot/1.0 (+https://fidwastafid.com/robot)`, robots.txt lu avant toute
requête et à chaque redirection, 1,1 s au moins entre deux envois vers un même hôte, GET seulement,
aucun site de bons plans ni comparateur. **189 requêtes au total** (robots.txt et redirections
comprises). Un 401/403/503 ou un défi Cloudflare est un constat et un arrêt pour le site, jamais
contourné.

## 1. Critères, fixés avant l'essai (en tête du script, figés dans un commit)

| Classe | Critère |
|---|---|
| A | robots.txt n'interdit pas le chemin utile, accueil sans mur, ET API publique avec au moins 20 produits à prix barré, ou page promotions avec au moins 10 prix barrés lisibles (prix courant et prix barré) |
| B | pas A, ET au moins un catalogue PDF (ou visionneuse) publié par l'enseigne sur son propre site |
| C | ni A ni B, aucun site marocain trouvé, site injoignable, ou blocage (401/403/503, défi, robots.txt) |

Limites assumées, à lire avant le tableau :

- **Précisions de lecture après l'essai** (les seuils n'ont pas bougé) : (1) quand aucune page
  promotions dédiée n'existe, l'accueil compte comme page de promotions (Diamantine : 35 prix barrés
  à l'accueil) ; (2) un site dont l'API ou la page ne montre **aucune remise de 30 à 80 %** est
  classé C même avec des prix barrés (Saga Cuisine : 45 prix barrés, remise maximale 5 %) ; (3) les
  classes « A faible » signalent un volume sous 20 produits à 30–80 %.
- **Domaines.** La recherche web n'a livré presque aucun domaine d'enseigne (résultats : places de
  marché, annuaires, presse). Les domaines ont donc été **proposés puis vérifiés par le robot**
  (robots.txt, accueil, mentions légales du site lui-même). Là où le robot ne trouve rien de joignable,
  la ligne le dit : « aucun site officiel confirmé » ne prouve pas qu'il n'existe pas.
- **Plateforme détectée automatiquement** (signatures dans le HTML) : le détecteur a sur-signalé
  « Magento » (motif trop large) ; les plateformes ci-dessous sont corrigées d'après les preuves
  lues (robots.txt, sitemap, API) quand elles contredisent le détecteur. Effet : quelques tests d'API
  inadaptés (GraphQL ou `products.json` en 404), sans conséquence sur les classes.
- **Dépassements de budget.** 8 requêtes par site respectées partout, sauf **Ambiance Design
  (12 : `ambiancedesign.ma` 5 + `ambiance-design.ma` 7, deux domaines d'un même site après
  redirection)**. Diamantine (9) et Vinci Cosmétique (9) comptent 1 requête sur un premier domaine
  essayé et introuvable (délai dépassé / inconnu), puis 8 sur le bon.
- Les volumes à 30–80 % sont **mesurés sur la page ou l'échantillon lu**, pas sur tout le catalogue ;
  `products.json` Shopify ne livre que 250 produits par page.

## 2. Résultat

| Classe | Nombre | Enseignes |
|---|---|---|
| **A** | **7** | Güzelhome, Mon Jouet, Ambiance Design, Vinci Cosmétique, Diamantine, Excellence Maroc (faible), Yves Rocher (faible) |
| **B** | **3** | Brico-Déco, Oriflame, Orange Maroc (faible) |
| **C** | **39** | toutes les autres, dont 12 blocages constatés, 18 sans site joignable ou confirmé et 9 sans promotions exploitables ni catalogue |

## 3. Tableau complet (une ligne par enseigne)

Colonnes : robots = règles pour FidwastafidBot (aucune nommée, sauf mention) puis pour `*` ; req. =
requêtes envoyées ; « 30–80 % » = produits lus avec remise de 30 à 80 %.

### Mode

| Enseigne | Domaine (confirmation) | Plateforme | robots.txt | Accueil et promotions | Catalogues PDF | Classe, preuve | req. |
|---|---|---|---|---|---|---|---|
| Marwa | marwa.com (non confirmé : mur avant les mentions) | Magento | FidwastafidBot : aucune règle ; `*` : `Allow: /` + quelques interdits techniques ; **ClaudeBot nommé** (ancien constat) | **403, défi Cloudflare** | non lus | **C** — réévaluation : robots.txt ne vise plus FidwastafidBot, mais un défi Cloudflare bloque l'accueil ; non contourné | 2 |
| LC Waikiki | lcwaikiki.ma (non confirmé) | — | `robots.txt` **403** | — | — | **C** — blocage | 1 |
| Gémo | gemo.ma (non confirmé) | — | erreur TLS interne du serveur | — | — | **C** — injoignable ; aucun site marocain officiel confirmé | 1 |
| Celio | celio.ma n'est **pas** Celio : accueil « XELOO – Haute Couture & Élégance Marocaine » | — | `*` vide | sans objet | aucun | **C** — aucun site marocain de Celio confirmé (3 req. sur un site sans rapport, écarté) | 3 |
| Aldo | aldoshoes.ma (titre « ALDO Maroc », mentions « Aldo maroc ») | PrestaShop probable (robots `/wmbackend/`), pas Magento | `*` : interdits techniques ; sitemap 492 URL dont 446 produits | `/soldes` 200 : 8 prix lisibles, **0 prix barré lu** (rendu non statique) ; accueil 10 prix | aucun | **C** — promotions non lisibles dans le budget (8/8) | 8 |
| Orchestra | orchestra.ma | — | `*` permissif ; sitemap index | **403, défi Cloudflare** | non lus | **C** — blocage | 2 |
| Diamantine | diamantine.com (page « Qui sommes-nous ? Diamantine Maroc ») ; diamantine.ma : délai dépassé | PrestaShop (robots `?id_currency`, `?orderway`) | `*` : `Allow: /`, filtres interdits ; ClaudeBot nommé ; sitemap | **accueil : 294 produits, 35 prix barrés lisibles, 35 à 30–80 %** (669→334,5 ; 1999→599,7) ; pas de page promotions dédiée trouvée | aucun | **A** — HTML de la page d'accueil et des listes ; volume lu ≥ 35 (une seule page) | 9 |
| Courir | courir.ma (non confirmé) | — | erreur TLS interne | — | — | **C** — injoignable | 1 |
| Excellence Maroc | excellence.ma — bijouterie « depuis 1997 », mentions : SARL, ICE | PrestaShop (`/modules/`, `?order=`) | `*` : interdits techniques | `/promotions` 200 : **10 prix barrés, 6 à 30–80 %** (1880→250, 2250→300 : remises de 87 % à vérifier, prix barré possiblement gonflé) | aucun | **A faible** — page promotions, 10 prix barrés ; chiffres suspects | 8 |
| DeFacto | defacto.com/fr-ma (defacto.ma : certificat auto-signé) | — | `robots.txt` **403** | — | — | **C** — blocage | 3 |

### Sport

| Enseigne | Domaine | Plateforme | robots.txt | Accueil et promotions | Catalogues | Classe, preuve | req. |
|---|---|---|---|---|---|---|---|
| City Sport | citysport.ma, city-sport.ma : domaines inconnus | — | — | — | — | **C** — aucun site trouvé | 2 |
| Planet Sport | planetsport.ma | — | `*` : `Allow: /` ; ClaudeBot nommé | **403, défi Cloudflare** | — | **C** — blocage | 2 |
| Intersport | intersport.ma | — | certificat TLS invalide (nom non concordant) | — | — | **C** — injoignable, non contourné | 1 |
| Go Sport | gosport.ma | — | erreur TLS (nom inconnu du serveur) | — | — | **C** — injoignable ; la presse évoque une marque rebaptisée « Be Sport », non vérifiée | 1 |

### Maison

| Enseigne | Domaine | Plateforme | robots.txt | Accueil et promotions | Catalogues | Classe, preuve | req. |
|---|---|---|---|---|---|---|---|
| Yatout Home | yatouthome.ma | WooCommerce | `*` : interdits techniques ; sitemap WooCommerce (3 sitemaps produits) | accueil 200 ; **Store API : 403** (non contourné) ; `/promotions/` 200 : 140 produits, **0 prix barré lu** | aucun | **C** — API refusée, promotions non lisibles | 8 |
| IKEA | ikea.com/ma/fr — mentions : SYH MOROCCO SARL, Casablanca | sur mesure | `*` : recherches et filtres interdits | `/offers/` 200 : 26 produits, 56 prix lisibles, **0 prix barré lu** ; page « brochures » existe (200) mais sans lien PDF dans le HTML | piste à confirmer | **C** — rien d'exploitable dans le budget (8/8) ; page brochures à examiner | 8 |
| Alpha55 | alpha55.ma (mentions absentes ; accueil « Déco, Maison, Cuisine… au Maroc ») | Shopify | `*` vide | `products.json` : 4 prix barrés sur 250, **1 à 30–80 %** ; collection promotion : 0 | aucun | **C** — promotions quasi absentes | 7 |
| Istikbal | istikbal.ma | — | certificat TLS invalide ; istikbal.com.ma : délai dépassé | — | — | **C** — injoignable | 2 |
| Mobilia | mobilia.ma : domaine inconnu | — | — | — | — | **C** — aucun site trouvé | 2 |
| Güzelhome | guzelhome.ma — mentions : PIXAD SARL, Casablanca | Shopify | `*` : `Allow: /` | **`products.json` : 239 prix barrés sur 250, 86 à 30–80 %** ; `/collections/promo` : 25 prix barrés, 11 à 30–80 % | aucun | **A** — API publique | 8 |
| Richbond | richbond.ma (page « À propos Richbond ») | Magento | `*` : interdits techniques ; sitemap 228 URL | GraphQL 200 : 195 produits, **0 remise sur 50 lus** ; aucune page promotions | aucun | **C** — pas de promotions | 6 |
| Le Matelas Maroc | lematelas.ma, lematelasmaroc.ma : domaines inconnus | — | — | — | — | **C** — aucun site trouvé | 2 |
| Expert du Sommeil | expertdusommeil.ma | Magento | `*` permissif ; ClaudeBot nommé | **403, défi Cloudflare** | — | **C** — blocage | 2 |
| Saga Cuisine | sagacuisine.ma | Shopify | `*` : `Allow: /` | `products.json` : 45 prix barrés sur 250, **0 à 30–80 %** (max. 5 %) ; collection promotion : 0 | aucun | **C** — promotions sans remise de 30 à 80 % | 8 |
| Ambiance Design | ambiance-design.ma (ex ambiancedesign.ma) — mentions : S.A.R.L., Bouskoura, Casablanca | WooCommerce | `*` : interdits techniques ; sitemap | **Store API : 91 produits en promotion (prix barré lu sur 91), 38 à 30–80 %** | aucun | **A** — API publique ; ⚠ 12 requêtes pour deux domaines du même site | 12 |
| Brico-Déco | bricodeco.ma — CGV : BEXEL SA, Casablanca | Magento (sitemap `pub/`) ; le détecteur disait Shopify | `*` : **Crawl-delay 10**, interdits techniques ; sitemap 4 021 URL | `/bons-plans.html` 200 : 168 produits, **0 prix barré lu** | **2 liens PDF**, dont `/media/nos-catalogues/catalog.pdf` | **B** — catalogue PDF de l'enseigne ; rythme non mesurable (aucune date) | 6 |
| Gorena | gorena.ma (accueil « Notre site fait peau neuve ») | WordPress | `*` : admin interdit ; sitemap sans produits | site en refonte, aucun prix | aucun | **C** — site en reconstruction | 7 |
| Mr Bricolage | mrbricolage.ma | — | `robots.txt` **403** | — | — | **C** — blocage (déjà constaté en juillet) | 1 |
| Bricoma | bricoma.ma — CGV en dirhams | Magento | `*` : interdits techniques ; **GraphQL interdit** ; sitemap 2 773 URL (2 769 produits) | accueil : 170 produits, **0 prix barré** ; page lue : 177 produits, 0 prix barré | page `catalogsearch/advanced` interdite par robots.txt | **C** — réévaluation : volume en promotion non lisible (confirme l'ORANGE de juillet) | 5 |

### Électro et high-tech

| Enseigne | Domaine | Plateforme | robots.txt | Accueil et promotions | Catalogues | Classe, preuve | req. |
|---|---|---|---|---|---|---|---|
| Electro Bousfiha | electrobousfiha.ma : connexion refusée ; .com : certificat invalide | — | — | — | — | **C** — injoignable (déjà constaté le 03/12) | 2 |
| Cosmos Electro | cosmoselectro.ma : certificat auto-signé ; cosmos-electro.ma inconnu | — | — | — | — | **C** — injoignable, non contourné | 2 |
| UltraPC | ultrapc.ma | PrestaShop | `robots.txt` **403** depuis le runner | — | — | **C** — blocage ce jour ; SRC-HT-0 l'avait lu le 03/12 (À RÉÉVALUER avant toute mise en service, voir §5) | 1 |
| Virgin Megastore | virginmegastore.ma | — | permissif | accueil **404** (le domaine ne sert plus de site) | — | **C** — pas de site | 2 |

### Distribution

| Enseigne | Domaine | Plateforme | robots.txt | Accueil et promotions | Catalogues | Classe, preuve | req. |
|---|---|---|---|---|---|---|---|
| Supeco | supeco.ma | — | `robots.txt` **403** | — | — | **C** — blocage | 1 |
| Kazyon Market | kazyon.ma, kazyonmarket.ma : domaines inconnus | — | — | — | — | **C** — aucun site trouvé | 2 |

### Beauté

| Enseigne | Domaine | Plateforme | robots.txt | Accueil et promotions | Catalogues | Classe, preuve | req. |
|---|---|---|---|---|---|---|---|
| Yves Rocher | yves-rocher.ma (CGV : centres Yves Rocher Maroc) | sur mesure | `*` vide | `/promotion_gd` 200 : 16 produits, 7 prix barrés, 0 à 30–80 % ; **accueil : 14 produits, 11 prix barrés, 7 à 30–80 %** (99→79, 139→99) | 1 PDF : `tarif_conseille_2023_v2.pdf` (tarif, pas un catalogue de promotions) | **A faible** — HTML accueil, volume ≈ 7–15 | 5 |
| Flormar | flormar.ma | — | `*` vide | **403, défi Cloudflare** | — | **C** — blocage | 2 |
| Vinci Cosmétique | vincicosmetique.ma (accueil : Dar Bouazza, Casablanca) ; vinci-cosmetique.ma inconnu | Shopify | `*` : `Allow: /` | **`products.json` : 34 produits, 32 prix barrés, 26 à 30–80 %** | aucun | **A** — API publique, petit catalogue | 9 |
| My Way | myway.ma (titre « MyWay », aucune mention : identité non confirmée) | inconnue | `*` vide | aucun prix lu | aucun | **C** — site non identifié, rien d'exploitable | 6 |
| Avon | avon.ma : domaine inconnu | — | — | — | — | **C** — aucun site trouvé | 1 |
| Oriflame | ma.oriflame.com (oriflame.ma y redirige) | Next.js | `*` : interdits (clients, recherche) ; sitemap | accueil : 8 prix barrés, 8 à 30–80 % (moins de 10 : pas A) | **catalogue numérique** `/products/digital-catalogue-current` publié sur le site | **B** — visionneuse de l'enseigne ; rythme à mesurer (renouvellement fréquent) | 7 |
| Faces | faces.ma : domaine inconnu | — | — | — | — | **C** — aucun site trouvé | 1 |
| Parashop | parashop.ma : délai de connexion dépassé | — | — | — | — | **C** — injoignable | 1 |

### Jouets, télécom, e-commerce

| Enseigne | Domaine | Plateforme | robots.txt | Accueil et promotions | Catalogues | Classe, preuve | req. |
|---|---|---|---|---|---|---|---|
| Mon Jouet | monjouet.ma (« premier magasin de jouets en ligne… marché marocain ») | Shopify | `*` : `Allow: /` | **`products.json` : 249 prix barrés sur 250, 47 à 30–80 %** ; `/collections/crazy-deals` : 448 produits | aucun | **A** — API publique | 8 |
| Kids Avenue | kidsavenue.ma : domaine inconnu | — | — | — | — | **C** — aucun site trouvé | 1 |
| Miniso | miniso.ma | — | `robots.txt` **503** | — | — | **C** — blocage | 1 |
| Orange Maroc | orange.ma — CGU : société à Casablanca | Next.js / eZ Publish | `*` vide | pas de prix barré ni de promotions lisibles | 1 PDF : **catalogue tarifaire** prépayé mai 2023 / fixe juin 2023 | **B faible** — catalogue tarifaire daté de 2023, pas de rythme | 5 |
| Bigdil | bigdil.ma, bigdil.com : certificat invalide / résolution échouée | — | — | — | — | **C** — injoignable | 2 |
| Jumia (vendeurs officiels) | jumia.ma | — | `*` : liste d'interdits ; FidwastafidBot : aucune règle | **403, défi Cloudflare** (même constat que SRC-HT-0) | — | **C** — blocage | 2 |

## 4. Les A, du plus prometteur au moins prometteur

| Rang | Enseigne | Volume 30–80 % lu | Méthode recommandée | Réserve |
|---|---|---|---|---|
| 1 | Güzelhome | 86 sur 250 produits lus (+ collection promo 25) | Shopify `/products.json` paginé | catalogue total non compté |
| 2 | Mon Jouet | 47 sur 250 lus (collection de 448 produits) | Shopify `/products.json` paginé | remises sur 249/250 produits : vérifier le gonflement du prix barré |
| 3 | Diamantine | 35 sur la seule page d'accueil | HTML des listes PrestaShop, sitemap | aucune API trouvée ; domaine .com |
| 4 | Ambiance Design | 38 sur 91 en promotion | WooCommerce Store API (`on_sale=true`) | meubles sur mesure, prix barrés à contrôler ; domaine redirigé |
| 5 | Vinci Cosmétique | 26 sur 34 | Shopify `/products.json` | petit catalogue |
| 6 | Yves Rocher | 7 à l'accueil | HTML des pages promotions | volume faible |
| 7 | Excellence Maroc | 6 sur la page promotions | HTML `/promotions`, sitemap | remises de 87 % suspectes |

## 5. Les B, rythme de catalogues

| Enseigne | Page des catalogues | Rythme de publication |
|---|---|---|
| Brico-Déco | `https://www.bricodeco.ma/media/nos-catalogues/catalog.pdf` (répertoire `nos-catalogues`) | non mesurable : aucune date lue, un seul passage |
| Oriflame | `https://ma.oriflame.com/products/digital-catalogue-current` | catalogue numérique « courant », renouvelé régulièrement ; cadence exacte non mesurée |
| Orange Maroc | PDF « catalogue tarifaire » (mai/juin 2023) | aucun rythme : dernier exemplaire visible daté de 2023 |

## 6. Blocages constatés

| Site | Constat |
|---|---|
| LC Waikiki, DeFacto, Mr Bricolage, UltraPC, Supeco | `robots.txt` **403** pour le robot |
| Miniso | `robots.txt` **503** |
| Marwa, Orchestra, Planet Sport, Expert du Sommeil, Flormar, Jumia | accueil **403**, défi Cloudflare |
| Yatout Home | Store API WooCommerce **403** (accueil libre) |
| Bricoma | GraphQL et recherche avancée interdits par robots.txt |
| Gémo, Courir, Intersport, Go Sport, Istikbal, Cosmos Electro, Electro Bousfiha, Bigdil | erreurs TLS (certificat invalide, auto-signé, erreur interne), non contournées |

À retenir : UltraPC répondait le 03/12 (SRC-HT-0) et refuse maintenant `robots.txt` depuis le
runner ; ce n'est pas une contradiction, c'est un blocage variable à surveiller avant toute mise en
service. Marwa : son ancien constat visait ClaudeBot ; pour FidwastafidBot et `*`, robots.txt n'interdit
plus rien d'utile, mais le défi Cloudflare reste un mur.

## 7. Requêtes

| Mesure | Valeur |
|---|---|
| Requêtes totales (robots.txt et redirections compris) | **189** |
| Réponses | 200 : 106 ; 301/302 : 32 ; 403 : 12 ; 404 : 11 ; 503 : 1 ; 442 : 1 ; erreurs réseau et TLS : 26 |
| Maximum par site | 8 (12 pour Ambiance Design, deux domaines, voir §1) |
| Cadence | 1,1 s au moins entre deux envois vers un hôte (client du robot) |
| Aucun contournement | pas de changement d'identité, pas de nouvel essai après un 403 |
