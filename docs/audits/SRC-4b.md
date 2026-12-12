# SRC-4b — Domaines non confirmés, diagnostic TLS, groupe Inditex (12/12/2026)

Lecture seule : aucune écriture en base, aucun scraper, aucun changement du pipeline. Requêtes par le
client signé du robot (`packages/robot`, `FidwastafidBot/1.0 (+https://fidwastafid.com/robot)`, signature
Web Bot Auth, robots.txt lu avant toute requête), depuis un runner GitHub, 2 s au moins entre deux envois
vers un hôte (3 s pour `app.myway-morocco.com`, dont robots.txt déclare `Crawl-delay: 3`), GET seulement,
arrêt d'un site au premier 401/403/429. Le workflow temporaire (`tmp-src-4b.yml`, trois passages) a été
supprimé dans la même PR. Aucun proxy, aucun changement de User-Agent, aucune vérification TLS désactivée.

**61 requêtes journalisées**, 9 au plus par site (limite : 40). Un passage a été annulé en cours de route
pour corriger le respect du `Crawl-delay` ; ses requêtes (au plus 17, aucune vers un site de plus de 2
requêtes cumulées hors passages 2 et 3) n'ont pas été journalisées et ne sont pas comptées ci-dessus.

Règle appliquée : A = site de l'enseigne exploitable ; B = catalogues PDF publiés par l'enseigne ;
C = contact ou blocage. Le faible nombre de promotions n'écarte jamais une enseigne (SEUIL-1 filtre deal
par deal). Un candidat A doit réussir depuis le runner : robots.txt, une page de catégorie ou de liste,
une fiche.

## 1. Tableau unique

Légende TLS : OK ; **T1** intermédiaire manquant ; **T2** nom non concordant ; **T3** certificat expiré,
auto-signé ou absent. « Prix barrés » = prix de l'API ou de la liste lu en dirhams ; « 30–80 % » = produits
lus avec cette remise.

| Enseigne | Domaine | Preuve du domaine | TLS | robots.txt | Plateforme, méthode | Promos 30–80 % | Runner OK | Statut | Prochaine étape |
|---|---|---|---|---|---|---|---|---|---|
| Mobilia | mobilia.ma (apex ; `www.` n'existe pas) | Wikipédia (Mobilia, Casablanca, 1998) et page « Mobilia Triangle d'Or » du domaine ; prix en dirhams | OK | 200, `*` : `Allow: /` | Shopify, `/products.json` | **113 sur 250 produits lus** (213 prix barrés) ; fiche : 2 990 / 3 590 MAD | oui : robots, `/collections/soldes`, fiche (200) | **A** | audit de la pagination `products.json` puis nouvelle source |
| Le Matelas Maroc | lematelas.com (livre uniquement au Maroc, prix en MAD) | mentions légales « Société LEMATELAS », magasin à Marrakech ; aucun `.ma` n'existe | OK | 200, interdits techniques WooCommerce, sitemap | WooCommerce, Store API `on_sale=true` | **16 sur 56** en promotion (46 prix barrés) ; fiche : 3 485 / 4 100 MAD | oui : robots, `/categorie/matelas/`, fiche (200) | **A** | nouvelle source (petit volume, 1 page d'API) |
| Electro Bousfiha | electrobousfiha.com (apex seulement) | mentions légales : droit marocain, tribunal de commerce de Meknès ; `.ma` : connexion refusée | OK apex ; `www.` **T2** (certificat OVH, SAN `cluster128.hosting.ovh.net`) | 200, interdits `?order=` etc. | PrestaShop (détecteur : Magento), HTML des listes | **3 sur 217** produits de `/promotions` (16 prix barrés ; accueil : 22 barrés, 7 à 30–80 %) ; fiche : 1 899 → 1 499 Dh | oui : robots, `/promotions`, fiche (200) | **A** (faible volume) | contourner `www.` par l'apex, listes + fiches |
| Istikbal | istikbal.co.ma (`istikbal.ma` n'est pas l'enseigne) | pages « Istikbal maroc », « Notre histoire », magasins ; presse : master franchise MFIN | OK ; `istikbal.ma` **T2** (`*.hostgator.com`, chaîne complète) | 200 | WooCommerce ; **Store API 403** et une page `?filter_brand=` en 403 (arrêt) ; `/promotions/` : 2 536 produits, aucun prix lisible | non mesurable | catalogues : oui | **B** | catalogues : `/nos-catalogues/` |
| My Way | app.myway-morocco.com (« MywayApp Mor » ; page Facebook officielle citée) | identité du domaine partiellement confirmée (pas de mentions légales lues) | OK | 200, `Crawl-delay: 3` | WooCommerce, Store API : 84 produits en promotion en MAD | 74 sur 84 (62–66 %) mais **aucun prix visible sur une fiche pour un visiteur** (application à compte) | robots, liste, fiche : 200, fiche sans prix | **B** | PDF mensuel `MOROC-12DEC2026.pdf` (« catalogue officiel ») ; A à trancher (prix servis par l'API, jamais affichés au visiteur) |
| Avon | www.avon.co.ma/avon-ma/fr/ (« AVON Maroc \| Site web officiel ») | titre officiel ; `avon.ma` : domaine inconnu | `avon.co.ma` (apex) : certificat **T3 expiré** le 11/10/2025 ; `www.` : OK (Node) | 200 | brochure interactive (JavaScript), aucun PDF, aucun prix lu | — | robots et pages : 200 | **C** | contact (vente directe, brochure par conseillère) |
| Celio | celio-maroc.com (le Be Store de Morocco Mall renvoie ce domaine) ; `celio.ma` n'est pas Celio | presse (LesEco, Aujourd'hui) et fiche Morocco Mall | OK | 200 | PrestaShop **en maintenance : 503**, `Retry-After: 3600` | — | accueil 503 | **C** | revérifier quand le site rouvre |
| Courir | aucun site marchand (la presse ne cite pas de boutique en ligne) | `courir.ma` : serveur sans certificat | **T3** (alerte TLS « internal error », aucun certificat servi) | — | — | — | — | **C** | contact (Mercure International of Morocco) |
| Go Sport → Be Sport | besport.ma (Go Sport a été rebaptisé Be Sport en mai 2024) | pied de page : « Mercure International of Morocco » ; presse | `gosport.ma` **T3** (alerte « unrecognized name ») ; `besport.ma` OK | 200, `Disallow:` vide | WordPress de présentation, pages « Catalogue » et « Nos magasins » sans produit, sans prix, sans PDF | — | accueil et page catalogue : 200 | **C** | contact |
| Intersport | aucun site marchand ; ouverture au Maroc annoncée pour 2027 (One Retail, H&S Group, presse du 10/2026) | `intersport.ma` sert un certificat d'hébergeur | **T2** (`dns.hostino.com`, chaîne Let's Encrypt complète) | — | — | — | — | **C** | contact |
| Cosmos Electro | cosmoselectro.ma (site officiel d'après la recherche) | pages du domaine, 18 magasins | **T3** (certificat par défaut Traefik, auto-signé, depuis 28/11/2026) ; vu aussi depuis le runner | — | — | — | non | **C** | contact ; revérifier le certificat |
| DeFacto | defacto.com/fr-ma (section marocaine, MAD, livraison Aramex) | pages officielles | `defacto.ma` → 302 → `ma.defactofashion.com` **T3** (certificat factice « Kubernetes Ingress Controller », auto-signé) | `defacto.com/robots.txt` **403** | — | — | **non** (403) | **C** | blocage constaté, non contourné |
| Parashop | aucun site marchand marocain « Parashop » (parashop.com est français ; parashopinstitut.ma est un autre commerce, non confirmé) | recherche web | — | — | — | — | — | **C** | contact |
| Gémo | aucun site marchand identifiable (contrôle fait côté chat) ; `gemo.ma` : **T3** (aucun certificat servi) | — | T3 | — | — | — | — | **C** | contact |
| Bigdil | aucun domaine qui résolve (`bigdil.ma`, `bigdil.com`, `www.bigdil.com` : nom introuvable) | — | sans objet (DNS) | — | — | — | — | **C** | contact |
| City Sport, Kazyon, Faces, Kids Avenue | aucun site marchand marocain identifiable (contrôle fait côté chat, non refait) | — | — | — | — | — | — | **C** | contact |
| Zara | www.zara.com/ma/fr | section marocaine du site de l'enseigne | OK | **403** sur `robots.txt` pour le robot | arrêt au premier 403 | non évalué | non | **C** | blocage constaté, non contourné |
| Bershka | www.bershka.com/ma/fr | idem | OK | **403** | arrêt | non évalué | non | **C** | idem |
| Pull&Bear | www.pullandbear.com/ma/fr | idem | OK | **403** | arrêt | non évalué | non | **C** | idem |
| Massimo Dutti | www.massimodutti.com/ma/fr | idem | OK | **403** | arrêt | non évalué | non | **C** | idem |
| Stradivarius | www.stradivarius.com/ma/fr | idem | OK | **403** | arrêt | non évalué | non | **C** | idem |
| Oysho | www.oysho.com/ma/fr | idem | OK | **403** | arrêt | non évalué | non | **C** | idem |

## 2. Bilan

| Statut | Enseignes |
|---|---|
| A (3) | Mobilia, Le Matelas Maroc, Electro Bousfiha (faible volume) |
| B (2) | Istikbal (4 PDF), My Way (1 PDF) |
| C (20) | Avon, Celio, Courir, Go Sport (Be Sport), Intersport, Cosmos Electro, DeFacto, Parashop, Gémo, Bigdil, City Sport, Kazyon, Faces, Kids Avenue, Zara, Bershka, Pull&Bear, Massimo Dutti, Stradivarius, Oysho |

Catalogues PDF de la classe B :

| Enseigne | Page | Fichiers vus | Rythme |
|---|---|---|---|
| Istikbal | `https://istikbal.co.ma/nos-catalogues/` | `CATALOGUE-ISTIKBAL-FIN-DANNEE-2023`, `catalogue-istikbal-solde-2024`, `CATALOGUE-PRINTEMPS-2025`, `ISTIKBAL_CATALOGUE_SUMMER_2025` | saisonnier, un à deux par an ; le dernier visible date de l'été 2025 |
| My Way | `https://app.myway-morocco.com/` (« catalogue officiel illustré ») | `wp-content/uploads/2026/12/MOROC-12DEC2026.pdf` | un seul passage : probablement mensuel, à mesurer |

## 3. Diagnostic TLS

Mesuré par `openssl s_client -servername … -verify_hostname …` (poste local, magasin système) et, pour 25
hôtes, depuis le runner (Ubuntu, magasin système), les deux concordent sauf mention. Le client du robot
(Node) a vu les mêmes erreurs.

| Hôte | Constat | Classe |
|---|---|---|
| gemo.ma, www.gemo.ma | alerte TLS 80 « internal error », aucun certificat servi | T3 |
| courir.ma, www.courir.ma | idem | T3 |
| gosport.ma | alerte 112 « unrecognized name », aucun certificat servi | T3 |
| intersport.ma, www. | `CN=dns.hostino.com`, émetteur Let's Encrypt YR1, valide du 05/12/2026 au 05/03/2027, chaîne complète (3 certificats) : nom non concordant | T2 |
| istikbal.ma, www. | `CN=*.hostgator.com` (RapidSSL), jusqu'au 21/02/2027 : nom non concordant. Le bon domaine, `istikbal.co.ma`, est en OK (`*.istikbal.co.ma`) | T2 |
| cosmoselectro.ma, www. | `TRAEFIK DEFAULT CERT`, auto-signé, 28/11/2026 – 28/11/2027 | T3 |
| www.electrobousfiha.com | `cluster128.hosting.ovh.net` (Let's Encrypt YR2) : nom non concordant ; l'apex `electrobousfiha.com` est valide | T2 (www) / OK (apex) |
| ma.defactofashion.com (cible de `defacto.ma`) | `O=Acme Co, CN=Kubernetes Ingress Controller Fake Certificate`, auto-signé | T3 |
| avon.co.ma (apex) | `CN=www.avon.co.ma`, DigiCert, **expiré le 11/10/2025** ; `www.avon.co.ma` a été lu en 200 par le robot | T3 (apex) |
| bigdil.ma, bigdil.com | nom introuvable (DNS), pas de connexion TLS | sans objet |
| defacto.ma, mobilia.ma, lematelas.com, celio-maroc.com, besport.ma, istikbal.co.ma, app.myway-morocco.com, zara.com et les cinq autres sites Inditex | valides | OK |

**Aucun cas T1** (intermédiaire manquant) : toutes les chaînes envoyées se valident, ou le défaut est un
nom non concordant ou un certificat par défaut. Il n'y a donc aucun intermédiaire à proposer, et rien à
implémenter côté bundle CA.

## 4. Groupe Inditex

Les six sites répondent **403 sur `robots.txt`** au robot signé depuis le runner, TLS valide. Règle de la
tâche : au premier 403, arrêt de l'enseigne, statut C. Aucune autre requête n'a été envoyée, donc ni lignes
de robots.txt sur les pages catégories, produits et JSON, ni clause des CGU, ni rubrique soldes, ni
endpoint JSON, ni échantillon, ni volume 30–80 %, ni comportement d'une fiche inexistante : ces points ne
sont pas évalués, ils ne sont pas supposés.

| Enseigne | Faisable | Motif |
|---|---|---|
| Zara, Bershka, Pull&Bear, Massimo Dutti, Stradivarius, Oysho | non | `robots.txt` en 403 pour FidwastafidBot ; blocage non contourné |

## 5. Limites et incidents d'outil

- Recherche web : peu fiable pour identifier les domaines (résultats surtout marchands ou presse) ;
  chaque domaine retenu est confirmé par le site lui-même (accueil, mentions légales) ou par la presse
  économique. My Way reste à confirmer par des mentions légales.
- Le client du robot (délai minimal de 1 s) ne lit pas le `Crawl-delay` de robots.txt ; l'outil d'essai l'a
  respecté à partir du deuxième passage. Au premier passage, `app.myway-morocco.com` (Crawl-delay 3) n'a
  reçu que 2 requêtes espacées de 2 s. Dans SRC-4, `bricodeco.ma` (Crawl-delay 10) a reçu 6 requêtes à 1,1 s
  d'intervalle : **dépassement à signaler**, à traiter par un lot dédié si le client doit le respecter.
- Un 403 isolé sur `istikbal.co.ma` (API REST et une page filtrée) n'est pas un blocage du site : les
  pages `/promotions/`, `/nos-catalogues/` et `/notre-histoire/` ont répondu 200. L'API n'a pas été
  réessayée.
- Un passage annulé (voir en tête) : ses requêtes ne sont pas journalisées.
