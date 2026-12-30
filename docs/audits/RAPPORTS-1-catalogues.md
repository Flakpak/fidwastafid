# RAPPORTS-1 : quelles sources lues sur leurs promotions pourraient être lues en entier ?

30/12/2026. Étude sur le code et les audits existants : **aucune requête vers une enseigne**, aucun code de collecte. But : donner une part
en promotion (`docs/DONNEES.md` §10) à plus d'enseignes. Elle n'est donnée aujourd'hui que pour 8 boutiques, toutes Shopify.

« Estimé » : calculé ici, jamais mesuré. Délai de base : une requête par seconde et par site, deux secondes pour gobebe.ma. Une réponse d'API
prend moins de 2 s d'après l'audit du 16/12 (25 requêtes en 49 s, à 2 s d'écart) : la durée est comptée entre 1 et 2,5 s par requête.

## Classement par intérêt

| Rang | Source | Moyen | Produits connus | Requêtes en plus par jour | Durée ajoutée | Limite connue du site |
|---|---|---|---|---|---|---|
| 1 | aswakassalam | API WooCommerce, sans le filtre `on_sale` | 1 053 en promotion (14/08) ; total inconnu, plusieurs milliers (estimé : 6 plans du site non lus) | 60 au plus (estimé pour 7 000) | 1 à 2 min 30 | aucun refus sur 25 requêtes ; notre plafond de 30 pages serait à relever |
| 2 | ab-maroc | même API | 544 en promotion (14/08) ; environ 4 500 en tout (estimé sur 5 plans du site) | 40 environ | 40 s à 1 min 40 | muet depuis les machines AWS (6 lectures sur 12) ; environ 1 Mo par page ; plafond de 30 pages à relever |
| 3 | gobebe | même API | 695 lus par SRC-7, mais 9 pages de promotions le 30/12, soit plus de 800 : total à remesurer | 8 environ (estimé) | 20 s | **429 après 79 requêtes en 98 s** ; deux secondes entre requêtes depuis |
| 4 | dolidol | même API | 99, dont 52 en promotion | 0 : une page de 100 suffit | 0 | prix d'une dimension et prix barré d'une autre dans la liste : la part en promotion serait approchée |
| 5 | ambiance-design | même API | 91 en promotion ; 143 adresses au plus en tout | 1 | 3 s | muet depuis AWS (6 sur 6) |
| 6 | lematelas | même API | 56 lus, dont 46 avec prix barré ; 160 adresses au plus | 1 | 3 s | aucune ; prix par dimension, comme Dolidol |
| 7 | excellence | pages PrestaShop, rayon par rayon | environ 1 550 (estimé sur 7 plans du site) | 65 à 130 (estimé, 12 à 24 par page) | 2 à 5 min | aucun refus sur 14 requêtes ; remises de 87 % suspectes |
| 8 | electrobousfiha | pages PrestaShop | 217 sur `/promotions`, dont 16 avec un prix barré ; total inconnu, aucun plan du site | inconnu | inconnue | `www.` a un certificat invalide : adresse sans `www.` seulement |
| 9 | lemobilier | pages PrestaShop 1.6 | 290 en promotion ; total inconnu | inconnu | inconnue | stock absent de la liste : une fiche par produit |
| 10 | yves-rocher | pages du site, rayon par rayon | 1 019 adresses au plan du site, pages de campagne comprises | inconnu | inconnue | 403 sur `/c/soldes-beaute` ; muet depuis AWS (4 sur 6) |
| 11 | decathlon | pages, 24 produits chacune | 1 287 en promotion, 54 pages ; total inconnu | inconnu, plus de 54 | plus de 2 min | 2 s entre requêtes ; 325 s déjà prises sur un budget de 6 min ; stock sur la fiche seulement |
| 12 | king-jouet | pages WooCommerce, pas d'API | 71 pages de promotions ; total inconnu | inconnu | inconnue | **12,6 s par page** : les promotions seules prennent déjà 5 jours |
| 13 | carrefour | API du site, sans `isPromotion` | 326 renvoyés, dont 43 promotions en cours (05/12) ; total inconnu | inconnu | inconnue | aucun effet sur les rapports : Bringo, même enseigne, reste une lecture partielle |
| 14 | inwi | sans objet | environ 10 offres | – | – | des forfaits, pas un catalogue : ni lien ni référence, aucun relevé |

## Ce qu'il faut retenir

| Point | Détail |
|---|---|
| Les trois meilleures | aswakassalam (premier catalogue alimentaire), ab-maroc (premier en bricolage), gobebe (enfants) |
| Presque gratuites | dolidol, ambiance-design et lematelas : 2 requêtes en plus par jour à elles trois |
| Les six premières | même API et même lecteur ; environ 110 requêtes et 2 à 5 minutes de plus par jour, réparties sur deux jobs. Pire cas du job `pipeline` : 66 min sur 85 |
| Pas encore prouvé | que l'API réponde pareil sans `on_sale=true`. Une lecture unique, depuis GitHub, le dirait pour chaque site |
| Effet en base | jusqu'à 11 000 relevés de plus par jour (estimé), à comparer à la rétention de 13 mois avant toute décision |
| Stock | un produit épuisé est écrit même sans remise par le lecteur WooCommerce ; le calcul l'écarte |

Sources : `SPIKE-SOURCES.md`, `SRC-4.md`, `SRC-4b.md`, `REPRISE-1.md`, `RATTRAPAGE-1.md`, `ev-audit/resultats/` ; branches jamais fusionnées
`audit/src-7` (Dolidol, Gobébé, King Jouet), `docs/src-ht-2` (Decathlon, Le Mobilier), `audit/src-crf-0` (Carrefour),
`audit/offres-bloquees` (Yves Rocher).
