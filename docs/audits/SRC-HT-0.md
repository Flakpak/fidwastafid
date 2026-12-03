# SRC-HT-0 — Audit des sources High-Tech (03/12/2026)

Lecture seule : aucune écriture en base, aucune modification de `apps/pipeline` ni des crons.
Robot déclaré `FidwastafidBot/1.0 (+https://fidwastafid.com)`, robots.txt lu avant toute autre
requête (redirections comprises), au plus 40 requêtes par site, au moins 2 s entre deux envois
(vérifié sur le journal : écart minimal à l'envoi de 2,0 s). GET seulement : ni formulaire, ni
connexion, ni panier. Aucun site de deals ni comparateur interrogé. **147 requêtes au total**
(détail par site plus bas).

Outils : `scripts/audit/` (non branchés au pipeline) — `client.ts` (client poli, cache, budget),
`robots-sites.ts` (étape 1), `src-ht-0.ts` (simulation), `croisement.ts` (prix barrés gonflés),
`turbo-stream.ts` (décodage Hydrogen). Le cache et les JSON de simulation sont écrits hors dépôt
(`AUDIT_ETAT`, par défaut le dossier temporaire) ; la simulation relit le cache et n'a envoyé
**aucune requête**.

## 1. Historique interne (docs et git)

1. electroplanet.ma : ROUGE le 22/07 (challenge Cloudflare sur tout le domaine), puis
   `robots.txt` `Disallow: /` constaté le 02/08 — sujet clos (IDEES.md).
2. mrbricolage.ma (Bricolage) : VERT puis non retenu le 23/07 — Cloudflare bloque l'empreinte TLS du
   client Node (curl passe) ; comparé côte à côte, non contourné.
3. bricoma.ma : Magento, ORANGE (6 promos visibles seulement) ; mutualisation Magento/Woo impossible.
4. 14/08 : cinq faux négatifs (carrefour.ma, ab-maroc, aswakassalam, lemobilier, biougnach, gamezone)
   dus au HTML brut lu sans chercher d'API ni de sitemap → règle permanente des quatre passes.
5. biougnach.ma : catalogue réel reconnu le 14/08, effort chiffré le 15/08 et non engagé (XHR jamais
   capturé, Playwright jugé trop lourd). L'API est en fait dans le bundle et se lit sans navigateur.
6. Decathlon : 403 du 11/08 d'abord attribué aux IP des runners, corrigé le 15/08 (challenge
   Cloudflare depuis tout réseau) ; Bestmark : `fetch failed` depuis les runners, rendement 1/865, retiré.
7. Gaming : gamezone (sitemap valide mais 0 % de remise sur 41 fiches), mgamesstore (28 promos,
   renouvellement jamais mesuré) ; Marjane exploré via `discover-site.mjs` sans suite.
8. Jumia : 403 applicatif noté en passant le 22/07 (SPIKE-SOURCES §4), jamais audité.

## 2. Tableau par site

| Site | Statut | Méthode de lecture | robots.txt (FidwastafidBot / *) | Clause CGU (citation courte) | HT en promo 20–80 % (dispo.) | Part vendeur officiel | EAN / SKU | Expiration |
|---|---|---|---|---|---|---|---|---|
| duga.ma | **exploitable** | a. WooCommerce Store API `on_sale=true` (19 pages de 100) | `*` permissif, `/wp-json/` autorisé ; sitemap `sitemap_index.xml` | « Toute reproduction […] est interdite sans l'autorisation écrite préalable de DUGA » ([CGV](https://duga.ma/conditions-generales-de-vente/)) | 779 (272 dispo., 117 ≥ 30 %) | — | SKU = réf. fabricant (270/272), EAN parfois ; marque absente de l'API | 404 |
| ultrapc.ma | **exploitable** | a. JSON des pages liste PrestaShop (`/promotions`, `Accept: application/json`, 16 pages) | `*` : seuls panier/compte/recherche/tri interdits ; sitemap `1_index_sitemap.xml` | « Toute reproduction […] exploitation non autorisée […] est interdite » ([mentions](https://www.ultrapc.ma/2/mentions-legales)) | 581 (165 ≥ 30 %) | — | référence = EAN (532/581), marque 578/581 | 404 |
| marjanemall.ma | **avec réserve** | c. données Next.js embarquées dans les pages rayon (carrousels) ; fiche : `price`/`special_price`/`maas_gtin` | `*` : `/api/` interdit ; **`api.marjanemall.ma` : `Disallow: /`** ; sitemap produits figé au 25/12/2025 | « Il est strictement interdit de […] Entreprendre des activités de collecte de données systématiques ou automatisées » ([CGU](https://www.marjanemall.ma/cgu-cgv)) | 52 sur 3 pages (42 ≥ 30 %) | **25/52 (48 %)** MARJANEMALL/MARJANE | SKU Marjane ; EAN sur la fiche seulement | **200** (« introuvable ») |
| biougnach.ma | **avec réserve** | a. API JSON du site `webapigw/api/v1/c/Catalog/FilterItemsAsync` (10 sous-catégories, `pageSize=1000`) | aucun robots.txt réel (la SPA renvoie sa page) → tout permis | non lisible (SPA, aucune page CGU servie) | 169 actifs, **14 en stock** (3 ≥ 30 %) | — | code = réf. fabricant ; pas d'EAN | API : 200 `{"item":null}` |
| electroplus.ma | **avec réserve** | c. données du loader Hydrogen (turbo-stream) de `/collections/promotions` ; `products.json` = 404 | `*` permissif (Shopify standard) | « vous ne devez pas utiliser le site […] à des fins de […] spider, d'exploration ou de scrape » ([CGV](https://electroplus.ma/pages/conditions-de-vente)) | 2 (TV) sur 29 promos | — | SKU = réf. fabricant | 404 |
| samsung.com/n_africa | **avec réserve** | b. fiches `/buy/` : JSON-LD Product (prix MAD, stock) ; aucune liste de promos lisible | `www` permissif pour `*` ; `resources.samsung.com` robots **403**, `esapi.samsung.com` **502** → non lus | « toute utilisation ou reproduction […] est strictement prohibée » ([légal](https://www.samsung.com/n_africa/info/legal/)) | non mesurable sans liste | — | code modèle (`SM-…MWD`) | 404 |
| osaka.ma | **inutilisable** (faux prix barrés) | a. WooCommerce Store API `on_sale=true` | `*` permissif ; `/wp-json/` autorisé | aucune CGU trouvée (FAQ seule) | 13 sur 473 lus (2 dispo.) | — | aucun SKU | 404 |
| jumia.ma | **bloqué** | — | `*` permissif hors paramètres ; mais accueil et rayon → **403 challenge Cloudflare** | non lue (bloqué) | non mesurable | non mesurable | — | — |
| digitronics.ma | **bloqué** | — | `*` permissif, `/api/` interdit ; accueil 200 puis **403 challenge** sur promotions, fiches, sitemap produits | « l'extraction automatisée massive non autorisée » interdite ([CGV](https://digitronics.ma/fr/aide/cgv)) | non mesurable | — | — | — |
| electroplanet.ma | **bloqué** | — | robots.txt → **403** (Cloudflare) : rien n'est lu | non lue | — | — | — | — |
| virginmegastore.ma | **inutilisable** | — | permissif | sans objet | 0 : le domaine sert un site d'abonnement IPTV, pas l'enseigne | — | — | — |
| cosmoselectro.ma | **injoignable** | — | certificat TLS auto-signé (www et apex) : non contourné | — | — | — | — | — |
| electrobousfiha.ma | **injoignable** | — | connexion refusée (apex et www) | — | — | — | — | — |

Requêtes par site : duga 26, ultrapc 25, electroplus 17, biougnach 20, marjanemall 14, samsung 13,
osaka 11, digitronics 8, jumia 4, virginmegastore 4, cosmoselectro 2, electrobousfiha 2, electroplanet 1.

### Rayons High-Tech et paramètres

- **duga.ma** : tout le catalogue (informatique, image/son, gaming, téléphonie) ; catégories via
  `/wp-json/wc/store/v1/products/categories` ; consommables d'impression exclus du décompte HT.
- **ultrapc.ma** : tout le catalogue (composants, PC, moniteurs, périphériques, manettes) ; liste promo
  `/promotions?resultsPerPage=100&page=N`.
- **marjanemall.ma** : `/telephone-objets-connectes`, `/tv-son-photo`, `/informatique-gaming` et leurs
  sous-rayons (`/telephone-objets-connectes/smartphone-telephone/smartphone`, …) ; la grille paginée de
  ces sous-rayons est chargée par `api.marjanemall.ma`, interdite : seuls les carrousels sont lisibles.
- **biougnach.ma** : `SubCategoryCode` 75 (téléphones), 76 (tablettes), 91 (montres), 1098 (chargeurs),
  1114 (consoles), 21 (TV), 1096 (casques), 74 (PC portables), 95 (PC bureau), 73 (imprimantes),
  avec `FamilyCode=0&CategoryCode=0&OfferId=0`.
- **electroplus.ma** : `/collections/televiseurs`, `/enceintes`, `/barres-de-son`, `/home-cinema` ;
  les promos sont regroupées dans `/collections/promotions` (29 produits, 2 pages).
- **samsung.com/n_africa** : `/smartphones/`, `/tablets/`, `/watches/`, `/tvs/`, `/monitors/`, `/audio-sound/` ;
  prix uniquement sur les fiches `/…/buy/`.

### Prix barré vérifié sur la fiche produit

| Site | Produit | Liste / API | Fiche |
|---|---|---|---|
| duga.ma | Xiaomi Lite souris | 69 / 199 | HTML `<del>199,00 DH</del>` ✔ (JSON-LD : prix seul, `OutOfStock`) |
| ultrapc.ma | 8BitDo SN30 Pro | 249 / 449 | HTML `regular-price 449,00 MAD` ✔ (JSON-LD : prix seul) |
| osaka.ma | Tapis XXL 80 cm | 59 / 137 | JSON-LD `ListPrice 137` ✔ |
| marjanemall.ma | Redmi batterie 20000 mAh | 195 / 349 | `price 349`, `special_price 195`, `maas_gtin 6934177716874` ✔ |
| electroplus.ma | Samsung 85″ UA85U8000FUX | 7999 / 9999 | `compareAtPrice 9999` ✔ (`availableForSale: false`) |
| biougnach.ma | LG 98″ 98UT90006LA | 18999 / 29999 | API `ProductItem` 18999 / 29999 ✔ (page SPA non rendue) |

## 3. Simulation (`scripts/audit/src-ht-0.ts`)

Règles : remise 20–80 % (borne du lot ; **le code du pipeline applique aujourd'hui un minimum de
30 %**, `remise.mjs` — colonne « ≥ 30 % »), contenu exclu (`termeExclu`), plafond 100 par enseigne
(plus fortes remises d'abord), catégorie proposée par `mapCategorie` (titre, table CLS-1, rayon).

| Site | Lus | En promo | 20–80 % | ≥ 30 % | Retenus (plafond 100) | dont rayon HT | dont catégorie CLS-1 « High-Tech » | dont indisponibles | Rejets par règle |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| duga.ma | 1831 | 1831 | 922 | 355 | 100 | 83 | 40 | **53** | < 20 % : 907 · > 80 % : 2 · plafond : 822 |
| ultrapc.ma | 1516 | 1516 | 581 | 165 | 100 | 100 | **2** | 0 | < 20 % : 935 · plafond : 481 |
| marjanemall.ma | 67 | 59 | 53 | 43 | 53 | 52 | 49 | ? | prix barré absent : 8 · < 20 % : 4 · > 80 % : 2 |
| biougnach.ma | 1841 | 314 | 169 | 124 | 100 | 100 | 83 | **99** | prix barré absent : 1527 · < 20 % : 143 · > 80 % : 2 · plafond : 69 |
| osaka.ma | 473 | 473 | 13 | 6 | 13 | 13 | 1 | 11 | < 20 % : 460 |
| electroplus.ma | 29 | 28 | 14 | 2 | 14 | 2 | 2 | ? | < 20 % : 14 · prix barré absent : 1 |

Contenu exclu : 0 cas sur les six sources. Cinq exemples retenus par site : champ `exemples` des JSON
de simulation ; dix produits High-Tech disponibles par site en annexe.

Deux constats de simulation, indépendants des sites :

- **Disponibilité** : aucune règle existante ne l'exige. Le plafond, qui trie par remise, remplit
  Biougnach de 99 produits épuisés sur 100 et Duga de 53. La Store API (`is_in_stock`) et l'API
  Biougnach (`availableStock`) donnent l'information : la filtrer avant le plafond est indispensable.
- **Catégorie** : `mapCategorie` classe 98 % des retenus UltraPC et 59 % des retenus Duga en « Autre »
  (composants, alimentations, RAM, « headset »…). Les rayons sont pourtant fournis
  (`category_name`, slugs Woo) : il faut des entrées `ultrapc` et `duga` dans la table CLS-1
  (`categories-origine.mjs`) avant la mise en service.

## 4. Prix barrés gonflés (`scripts/audit/croisement.ts`)

Appariement par EAN, SKU ou référence fabricant entre parenthèses dans le titre (les jetons libres
comme « AC1200 » ou « i7-13700 » ont été écartés : ils appariaient des produits différents).
**177 références communes à au moins deux sites ; 6 prix barrés dépassent 2 × le prix le plus bas
constaté ailleurs**, tous chez Duga :

| Référence | Duga (prix / barré) | Plus bas ailleurs |
|---|---|---|
| 4RY26A HP Neverstop 1200W | 3600 / **9919** | Biougnach 3590 |
| Z4B53A HP Ink Tank 415 | 1908 / 2868 | Biougnach 999 |
| N4K99C HP OfficeJet 202 | 3600 / 4560 | Biougnach 1599 |
| EAN 8887910073070 Razer Ornata V3 TKL | 1049 / 1299 | UltraPC 549 |
| EAN 8887910060421 Razer BlackShark V2 X | 659 / 1099 | UltraPC 549 |
| EAN 5099206020726 Logitech K120 | 89 / 195 | UltraPC 89 |

Réserve : le prix « ailleurs » peut être celui d'un produit épuisé (Biougnach). Osaka relève d'un autre
motif : **442 de ses 473 prix barrés valent exactement prix × 1,15** — une remise permanente
mécanique, pas une promotion. Marjane (SKU internes, EAN seulement sur la fiche) et Jumia (bloqué)
n'ont pas pu être croisés.

## 5. Classement des 5 premières sources à mettre en service

| Rang | Source | Raison | Requêtes par run | Conditions préalables |
|---|---|---|---:|---|
| 1 | **duga.ma** | API publique documentée (même famille qu'ab-maroc/aswakassalam), 272 promos HT disponibles en 20–80 % | 20 | filtre `is_in_stock` ; entrées CLS-1 ; garde contre les prix barrés gonflés (6 cas) ; clause « reproduction » à arbitrer |
| 2 | **ultrapc.ma** | JSON des pages liste, 581 promos HT, EAN sur 92 % | 17 | entrées CLS-1 (98 % « Autre » sinon) ; seuil 30 % → 165 ; disponibilité à confirmer (le lien panier est toujours présent) |
| 3 | **marjanemall.ma** | seule source grand public téléphone/TV/audio lisible, remises fortes (42 ≥ 30 % sur 3 pages) | ~10 | **décision de Kamel** sur la clause CGU anti-collecte ; volume limité aux carrousels ; 52 % de vendeurs tiers ; expiration par contenu (soft 404) |
| 4 | **biougnach.ma** | API JSON du site, TV de marque (LG, Samsung) avec remises réelles | 11 | filtre `availableStock > 0` (14 produits restants) ; URL produit à confirmer (`/product/:id`) ; pas de robots.txt ni de CGU lisible |
| 5 | **electroplus.ma** | prix barrés cohérents, références fabricant exactes (TV Samsung) | 3 | volume marginal (2 TV) ; clause CGV explicite anti-« scrape » : à ne prendre qu'avec décision écrite |

Écartés : osaka.ma (prix barrés mécaniques), samsung.com/n_africa (aucune liste de promos lisible,
clause d'interdiction), jumia.ma / digitronics.ma / electroplanet.ma (bloqués), virginmegastore.ma
(pas l'enseigne), cosmoselectro.ma / electrobousfiha.ma (injoignables).

## 6. Risques

- **Faux prix barrés** : Osaka (× 1,15 systématique), Duga (6 écarts > 2× sur 177 références communes,
  dont un barré à 9 919 DH pour un produit vendu 3 590 DH ailleurs), Marjane (vendeurs tiers à 70–80 %
  sur des accessoires sans marque). Un contrôle de cohérence inter-sources par EAN/référence serait
  la garde naturelle.
- **Volume** : au seuil réel de 30 %, il reste ~117 (Duga, disponibles) + 165 (UltraPC) + 42 (Marjane,
  3 pages) + 3 (Biougnach) + 0 (Electroplus) ≈ **330 deals HT** par run avant déduplication, surtout
  informatique et périphériques ; peu de smartphones (Biougnach : 0 en stock, Jumia bloqué).
- **Blocage** : trois sites lèvent un challenge Cloudflare au robot déclaré (Jumia, Digitronics,
  Electroplanet) ; aucun contournement. Les cinq sources classées n'ont jamais renvoyé de 401/403 pendant l'audit,
  mais depuis ce poste : la joignabilité depuis les runners du pipeline (leçon Bestmark/Decathlon)
  reste à vérifier.
- **CGU** : six des sept sites dont les conditions ont pu être lues ont une clause d'interdiction de reproduction ou de collecte
  (Marjane, Electroplus, Digitronics, Samsung explicites sur la collecte automatisée ; Duga, UltraPC
  sur la reproduction). Notée, non tranchée : décision de gouvernance à prendre (déjà ouverte pour
  Zara, IDEES.md).
- **Fraîcheur** : sitemap produits Marjane figé depuis décembre 2025 ; Marjane renvoie 200 pour une
  fiche inexistante (expiration à détecter par contenu, règle SEO-2f).

## Annexe — échantillons (10 produits High-Tech en promo, disponibles, par site)

Les images, marques, SKU/EAN et URL complètes sont dans les JSON de simulation (`echantillon`).

### duga.ma

| Produit | Prix | Barré | Remise | Dispo | SKU / EAN |
|---|---:|---:|---:|---|---|
| [Pointeur Laser Eyeplay EPP-22B](https://duga.ma/pointeur-laser-eyeplay-epp-22b-noir-epp-22b/) | 350 | 1067 | 67,2 % | oui | EPP-22B |
| [Écran Dell SE2425HM 23,8″](https://duga.ma/ecran-dell-se2425hm-23-8%e2%80%b3-full-hd-se2425hm/) | 1490 | 2639 | 43,5 % | oui | SE2425HM-3Y |
| [Logitech Desk Mat Studio](https://duga.ma/logitech-desk-mat-studio-series-gris-956-000052/) | 229 | 360 | 36,4 % | oui | 956-000052 |
| [Goui Brave 10000 mAh](https://duga.ma/goui-brave-10000-mah-powerbank-g-epb102-3a-k/) | 199 | 299 | 33,4 % | oui | G-EPB102-3A-K |
| [Logitech G Pro X Superlight](https://duga.ma/souris-gamer-sans-fil-logitech-g-pro-x-superlight-noir-910-005881/) | 999 | 1450 | 31,1 % | oui | 910-005881 |
| [HP Laser M141a](https://duga.ma/imprimante-multifonction-laser-monochrome-hp-laser-m141a-7md73a/) | 1950 | 2730 | 28,6 % | oui | 7MD73A |
| [HOLOWITS enregistreur 8 canaux](https://duga.ma/holowits-enregistreur-video-hd-8-canaux-1-disque-hwt-xvr620-a01-8ch/) | 533 | 720 | 26 % | oui | HWT-XVR620-A01 |
| [Kaspersky Plus 10 postes](https://duga.ma/kaspersky-plus-antivirus-10-postes-1-an-kl10428bkfs-25ffp_ma/) | 750 | 984 | 23,8 % | oui | KL10428BKFS-25FFP_MA |
| [MSI Cyborg 15 B2RWEKG](https://duga.ma/ordinateur-portable-msi-cyborg-15-b2rwekg-096xma-15-6-144hz-intel-core-7-240h-8gb2-ddr5-1tb-ssd-gen-4-rtx-5060-freedos-4711377370363/) | 14899 | 19188 | 22,4 % | oui | 4711377370363 |
| [LG Ultragear 24GN53A](https://duga.ma/moniteur-gaming-lg-ultragear-de-235-led-24gn53a/) | 2250 | 2819 | 20,2 % | oui | 24GN53A |

### ultrapc.ma

| Produit | Prix | Barré | Remise | Marque | EAN |
|---|---:|---:|---:|---|---|
| [XTRMLAB Strike](https://www.ultrapc.ma/souris/9322-xtrmlab-strike.html) | 99 | 249 | 60,2 % | XTRMLAB | 5489882721145 |
| [Ugreen câble CAT6 3 m](https://www.ultrapc.ma/connectique/9269-ugreen-cable-ethernet-flat-cat6-3m.html) | 24 | 39 | 38,5 % | UGREEN | 6957303851751 |
| [Kingsons Kincase K9474](https://www.ultrapc.ma/sac-sacoche-housse/10943-kingsons-kincase-k9474.html) | 999 | 1499 | 33,4 % | Kingsons | 6941580900899 |
| [XTRMLAB X-03 Pad L](https://www.ultrapc.ma/tapis-de-souris/12196-xtrmlab-x-03-pad-l.html) | 49 | 69 | 29 % | XTRMLAB | 5489883040375 |
| [Logitech MX Keys S](https://www.ultrapc.ma/claviers/8473-logitech-mx-keys-s-graphite.html) | 1099 | 1499 | 26,7 % | Logitech | 5099206112261 |
| [DeepCool CG590U 5F](https://www.ultrapc.ma/les-moyennes-tours/12081-deepcool-cg590u-5f-black.html) | 1199 | 1599 | 25 % | DeepCool | 6933412765639 |
| [APNX V1](https://www.ultrapc.ma/les-moyennes-tours/10728-apnx-v1-black-white.html) | 999 | 1299 | 23,1 % | APNX | 4711099479542 |
| [Razer Nommo V2](https://www.ultrapc.ma/enceinte-pc/5540-razer-nommo-v2.html) | 2499 | 3199 | 21,9 % | Razer | 8887910060469 |
| [Corsair TM30](https://www.ultrapc.ma/pate-thermique-pc/5111-corsair-tm30-3-grammes.html) | 79 | 99 | 20,2 % | Corsair | 843591074506 |
| [Attack Shark X8 Pro](https://www.ultrapc.ma/souris/11487-attack-shark-x8pro-white.html) | 519 | 649 | 20 % | Attack Shark | 6972792471815 |

### marjanemall.ma

| Produit | Prix | Barré | Remise | Vendeur | SKU |
|---|---:|---:|---:|---|---|
| [Wekome câble Type-C/Lightning](https://www.marjanemall.ma/p/wekome-kinkong-cable-de-donnees-en-pvc-27w-type-c-vers-iphone-lightning-ab25b7712201222992) | 20 | 93 | 78,5 % | Nice Picks | AB25B7712201222992 |
| [Souris sans fil rechargeable](https://www.marjanemall.ma/p/souris-sans-fil-rechargeable-ergonomique-silencieuse-bluetooth-usb-2-4-ghz-aaaqm72328) | 42 | 139 | 69,8 % | MIFOY | AAAQM72328 |
| [Écouteurs filaires Type-C](https://www.marjanemall.ma/p/ecouteurs-filaires-type-c-compatibles-iphone-son-clair-et-confort-blanc-aaaah37208) | 19,28 | 49,99 | 61,4 % | ALMAS SHOP | AAAAH37208 |
| [Télécommande Smart TV LG](https://www.marjanemall.ma/p/telecommande-de-remplacement-pour-smart-tv-lg-compatible-magic-remote-ab1e32770311091602) | 85 | 190 | 55,3 % | Starexpress | AB1E32770311091602 |
| [Adaptateur USB WiFi AC650](https://www.marjanemall.ma/p/adaptateur-usb-wifi-wdn650a-ac650-650-mbps-antennes-6dbi-aaaia10676) | 125 | 235 | 46,8 % | SAIS SHOP | AAAIA10676 |
| [Casque Honor Choice VZ](https://www.marjanemall.ma/p/casque-honor-choice-vz-sport-lite-black-aae9a07205250421890) | 229 | 399 | 42,6 % | MARJANEMALL | AAE9A07205250421890 |
| [Xiaomi Redmi Watch 5 Active](https://www.marjanemall.ma/p/montre-connectee-xiaomi-redmi-watch-5-active-avec-bracelet-noir-xia1729017211119) | 299 | 499 | 40,1 % | MARJANEMALL | XIA1729017211119 |
| [UGREEN HiTune Max5C](https://www.marjanemall.ma/p/casque-bluetooth-ugreen-hitune-max5c-reduction-active-du-bruit-anc-aaee54503120435473) | 349 | 549 | 36,4 % | MARJANEMALL | AAEE54503120435473 |
| [Zeblaze Beyond 3 Pro](https://www.marjanemall.ma/p/zeblazetm-beyond-3-pro-gps-smartwatch-1-43-amoled-appels-bluetooth-multi-gnss-100-sports-20-j-autonomie-ab0099811220642486) | 959 | 1399 | 31,5 % | KIMO SHOP | AB0099811220642486 |
| [Itel Smart TV QLED 32″](https://www.marjanemall.ma/p/itel-smart-tv-qled-32-pouces-frameless-modele-l3260n-color-gamut-son-hifi-20w-abbb366009160325863) | 1099 | 1499 | 26,7 % | ElectroElaissi | ABBB366009160325863 |

### biougnach.ma (en stock ; URL `/product/<code>` non confirmée)

| Produit | Prix | Barré | Remise | Marque | Code |
|---|---:|---:|---:|---|---|
| TV LG LED UHD 98″ | 18999 | 29999 | 36,7 % | LG | 98UT90006LA |
| Projecteur Samsung The Premiere 5 | 10999 | 15990 | 31,2 % | Samsung | SP-LPF5DSAXXZN |
| TV Intek UHD 65″ | 3999 | 5799 | 31 % | Intek | IN-65KA1U |
| TV Intek UHD 55″ | 2999 | 4199 | 28,6 % | Intek | IN-55KA1U |
| TV Samsung QLED 85″ | 14999 | 20990 | 28,5 % | Samsung | QA85Q7FAAUXMV |
| TV Samsung UHD 75″ | 7299 | 9999 | 27 % | Samsung | UA75U8000HUXM |
| HP Sprocket 100 | 749 | 999 | 25 % | HP | SNPRH-1603 |
| TV Samsung UHD 85″ | 9999 | 12999 | 23,1 % | Samsung | UA85U8000HUXM |
| TV Haier QLED 32″ | 1859 | 2399 | 22,5 % | Haier | H32S80EFX |
| TV Samsung UHD 65″ | 6199 | 7999 | 22,5 % | Samsung | UA65M70HAUXMV |

### osaka.ma et electroplus.ma (tout ce qui passe les règles et le rayon HT)

| Site | Produit | Prix | Barré | Remise | Réf. |
|---|---|---:|---:|---:|---|
| osaka.ma | [Tapis de souris XXL 80 cm](https://osaka.ma/product/tapis-de-souris-gaming-xxl-80cm/) | 59 | 137 | 56,9 % | — |
| osaka.ma | [Lenovo 100 Stereo Headset](https://osaka.ma/product/lenovo-100-stereo-analog-headset-cloud-grey/) | 149 | 344 | 56,7 % | — |
| electroplus.ma | [Samsung OLED 55″ QE55S85FA](https://electroplus.ma/products/samsung-tv-oled-55-4k-vision-ai-processeur-nq4-ai-gen2-oled-hdr-dolby-atmos-gaming-4k-120hz-qe55s85fa) | 9999 | 12999 | 23,1 % | QE55S85FA |
| electroplus.ma | [Samsung Crystal UHD 85″](https://electroplus.ma/products/samsung-tv-crystal-uhd-4k-85-processeur-crystal-4k-motion-xcelerator-ots-lite-tizen-smart-tv-ua85u8000fux) | 7999 | 9999 | 20 % | UA85U8000FUX |
