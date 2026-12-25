# SCW-2 — Marjane et Duga lus depuis Paris (Scaleway), 26/12/2026

Branche d'étude `audit/scw-2`, jamais fusionnée. Lecture seule : aucune collecte, rien sur le serveur, la base ni `main`.

**Résultat : Duga se lit entièrement (avis A, sous conditions). Marjane refuse sa page d'accueil, même depuis la France (avis C en l'état).**

## Lectures

| Étape | Run GitHub | Code | Demandes | Résultat |
|---|---|---|---|---|
| temps 1 | 51864843917 | 7364e63 | Marjane 1 | robots.txt 200 ; run arrêté par une erreur de notre script (voir Écarts) |
| temps 1, reprise | 51865477554 | 7ee71aa | Marjane 1, Duga 2 | Marjane accueil **403** : site arrêté ; Duga robots.txt et accueil 200 |
| temps 2a | 51865786459 | 4e30a8e | Duga 5 | conditions, mentions légales, promotions, deux rayons : 200 |
| temps 2b | 51866121520 | f516c47 | Duga 6 | page 2 d'un rayon, cinq fiches : 200 |

Marjane : 2 demandes sur 20. Duga : 13 sur 20, 7,8 s au moins entre deux. Robot déclaré et signé, aucune redirection, aucune page coupée.

## Marjane

- **robots.txt** : notre robot relève du groupe `*`. Interdits : `/wallet`, `/account`, `/cart`, `/checkout`, `/api/`, et les adresses avec `list_id=` ou `tags_label=`.
  Aucun délai demandé (5 s appliquées). Sitemap : <https://www.marjane.ma/sitemap.xml>. L'accueil et les rayons ne sont pas interdits.
- **Accueil : 403** de Cloudflare, titre « Attention Required! | Cloudflare », phrase « Sorry, you have been blocked ». Ce n'est plus la page de région reçue
  depuis GitHub et le serveur (« Accès non disponible dans votre région ») : la France lève le refus de région, puis une autre protection bloque.
- **Non lus**, à cause de l'arrêt au premier 403 : page « Four posable », promotions, rayons, fiches et conditions. Donc rien sur la méthode, les champs, les
  offres, le volume, la qualité ou les rayons à exclure.
- **Non prouvé** : la règle qui bloque (robot, adresse du centre de données ou autre). Une seule lecture.
- **Suite possible** : demander à Marjane d'admettre le robot signé. Pas de contournement.

## Duga

### 1. robots.txt

Groupe `*` : tout est permis sauf `/wp-admin/`, des dossiers techniques de `/wp-content/uploads/` et les adresses `add-to-cart=`. Aucun délai demandé.
Sitemap : <https://duga.ma/sitemap_index.xml>. `/wp-json/` (API publique WooCommerce) n'est pas interdit.

### 2. Conditions

Aucune phrase ne vise la collecte automatique ou les robots. Phrases sur la reprise de contenus :

- Conditions générales, article 11 (<https://duga.ma/conditions-generales-de-vente/>) : « Tous les éléments du site www.duga.ma (textes, images, sons, vidéos,
  logiciels, bases de données, etc.) sont la propriété exclusive de DUGA ou de ses partenaires et sont protégés par le droit de la propriété intellectuelle. »
- Même article : « Toute reproduction, représentation, modification, publication, adaptation de tout ou partie des éléments du site, quel que soit le moyen ou le
  procédé utilisé, est interdite sans l'autorisation écrite préalable de DUGA. »
- Mentions légales (<https://duga.ma/mentions-legales/>) : « L'intégralité du site est la propriété exclusive de Duga. Aucune reproduction ou représentation ne
  peut avoir lieu sans le consentement écrit et préalable de Duga. »

Rappel : l'amendement 42 (05/12/2026) a retenu Duga malgré ces clauses ; elle n'a pas été activée car GitHub recevait un 403.

### 3. Plateforme et méthode

WordPress et WooCommerce, thème Electro. Les produits sont dans le HTML, 24 par page, sans JavaScript. La fiche porte aussi des données structurées `Product`.

| Méthode | État | Intérêt |
|---|---|---|
| API publique WooCommerce, filtre `on_sale=true` | mesurée en décembre (SRC-HT-0), **non lue ici** | 100 produits par demande : la meilleure si Paris la reçoit |
| HTML des rayons | prouvée ici | repli : 24 produits par demande |
| Données structurées de la fiche | prouvée ici | complément : elles n'ont ni ancien prix ni date de promotion |

### 4. Champs

| Champ | Liste | Fiche |
|---|---|---|
| nom, prix, ancien prix, stock, photo, catégories | oui | oui |
| référence | presque toujours (absente de 11 cartes sur 24 dans les promotions) | oui (données structurées) |
| code-barres | parfois dans le nom | champ dédié sur 1 fiche sur 5, parfois dans la référence |
| marque | dans le nom | 4 fiches sur 5 |
| vendeur | non | Duga seul |
| dates de promotion | non | non : la même date, 31/12/2027, sur les cinq fiches |
| ville ou magasin | non | non |

### 5. Offres

**Mesuré** sur les quatre pages de liste (l'accueil n'est pas compté) :

| Page | Produits | Avec prix barré | 30 à 80 % | dont en stock | Épuisés |
|---|---:|---:|---:|---:|---:|
| promotions, page 1 sur 2 (38 produits) | 24 | 21 | 4 | 0 | 17 |
| PC portables, page 1 sur 28 (651 produits) | 24 | 7 | 0 | 0 | 0 |
| moniteurs, page 1 sur 10 (221 produits) | 24 | 13 | 3 | 3 | 0 |
| moniteurs, page 2 | 24 | 23 | 5 | 5 | 0 |
| **Total, sans doublon** | **96** | **64** | **12** | **8** | **17** |

Deux des huit offres en stock sont le même écran en double : 7 produits réels.

**Estimé**, pas mesuré :

- moniteurs : 221 × 8 / 48 ≈ 37 offres ; pages triées du plus récent au plus ancien, donc calcul fragile ;
- tout le catalogue : ces pages ne suffisent pas à l'estimer. Seul repère : 117 offres high-tech disponibles à 30 % ou plus, comptées début décembre par
  l'API complète. Chiffre à refaire.

La page « Offres en promo » ne suffit pas comme source : 38 produits seulement, 17 épuisés sur les 24 lus.

### 6. Qualité

| Fiche | Liste | Fiche | Identiques |
|---|---|---|---|
| Hybrok HG27IPS180 | 2 399 → 1 099, stock | 2 399 → 1 099, stock | oui |
| MSI MAG 242C | 2 148 → 1 248, stock | 2 148 → 1 248, stock | oui |
| MSI PRO MP251 E14L | 1 439 → 999, stock | 1 439 → 999, stock | oui |
| HP Smart Tank 516 | 2 290 → 1 389, épuisé | 2 290 → 1 389, épuisé | oui |
| HP 250 G10 | 8 388 → 6 499, stock | 8 388 → 6 499, stock | oui |

Signes de prix barrés gonflés, sur ces seules pages :

| Produit | Deux fiches du même site |
|---|---|
| écran AOC C32G2Z | barré 4 485 ou 2 759, vendu 2 499 dans les deux cas (références C32G2Z et C32G2ZE/BK) : 44 % ou 9 % |
| écran Dell SE2225HM | vendu 1 350 sans prix barré, ou 1 290 avec un barré de 1 590 |
| lot MX Keys S et MX Master 3s | barré 3 058 ou 2 699, vendu 2 039 (épuisé) ou 1 990 |

Signes de promotion permanente : 23 produits sur 24 ont un prix barré en page 2 des moniteurs ; aucune date de fin ; rayon « Back to School » toujours actif
le 26 décembre. Une seule visite ne prouve pas la durée. En décembre, six barrés dépassaient deux fois le prix le plus bas ailleurs, tous chez Duga.
Autres pièges : des produits affichés à 0,00 DH, des fiches en double.

### 7. Alcool et porc

Aucun rayon ni produit concerné dans le menu et les pages lues : informatique, image et son, jeux vidéo, bureautique. Le filtre du site reste appliqué.

### 8. Collecte quotidienne (estimation)

| Méthode | Demandes par jour | Durée |
|---|---:|---:|
| API, 1 831 promotions en décembre, 100 par page | 20 avec robots.txt | 3 à 4 min |
| HTML, tous les rayons | non chiffrable : total du catalogue non lu. Moniteurs et PC portables seuls : 38 pages | 6 à 7 min |

Durée comptée à 10 s par demande, pause de 5 s comprise. Au-delà de 2 min par tâche, il faut plusieurs lancements, comme ici.

## Architecture pour la suite

| | a. Paris lit, GitHub analyse | b. Paris fait tout |
|---|---|---|
| Clés chez Scaleway | aucune dans la tâche | clé du robot et accès au site, dans Secret Manager |
| Clés chez GitHub | celles d'aujourd'hui, plus une clé Scaleway | une clé Scaleway pour déployer |
| Si la tâche est compromise | en-têtes signés 300 s, adresses de dépôt de courte durée | la clé du robot et l'écriture sur le site |
| Code | l'analyse actuelle est gardée | collecte à porter dans une image, à tenir à jour |
| Limite | signatures de 300 s : petits lancements successifs | secrets à renouveler à deux endroits |
| Coût mensuel estimé | 0 € de calcul, moins de 0,01 € de stockage | 0 € de calcul, environ 0,25 € pour quatre secrets |
| Panne de Scaleway | pas de lecture ce jour-là ; les autres sources continuent | pas de collecte ni d'envoi depuis Paris |
| Alerte en cas de panne | GitHub la voit et alerte | il faut une surveillance extérieure |

**Conseil : a.** Elle expose le moins de clés, garde le code actuel, et GitHub signale la panne. Dans les deux cas, une panne ne doit jamais faire passer les
offres de Duga pour terminées.

Calcul : 4 min par jour, soit 7 200 s par mois ; 1 008 vCPU-s et 1 800 Go-s, pour 200 000 et 400 000 gratuits
([tarifs](https://www.scaleway.com/en/pricing/serverless/)). Secret : 0,06 € par version et par mois au 01/01/2027
([annonce](https://www.scaleway.com/en/blog/navigating-the-hardware-supercycle-and-impact-on-scaleway-pricing/)). Stockage : environ 0,016 € par Go et par mois
([tarifs](https://www.scaleway.com/en/pricing/storage/)) ; gratuité actuelle non confirmée.

## Avis

| Site | Avis | Preuve |
|---|---|---|
| Duga | **A**, sous conditions | 13 lectures sur 13 en 200, champs utiles dans le HTML, liste et fiche identiques 5 fois sur 5 |
| Marjane | **C** en l'état | accueil refusé en 403 depuis la France ; à revoir si Marjane admet le robot |

Conditions pour Duga : lire d'abord une page de l'API depuis Paris et recompter les offres ; refuser les prix à 0 et les doublons ; garder le contrôle des prix
barrés gonflés, qui ne voit pas les écarts entre deux fiches de Duga.

## Protection des pages et nettoyage

- **Pages chiffrées : oui.** AES-256-GCM, une clé neuve par run, elle-même chiffrée en RSA 4096 avec la clé publique de la branche. La clé privée est restée sur
  le PC de Kamel. Contrôle des trois runs qui contiennent des pages : aucun fichier ne contient de HTML lisible, aucun journal non plus ; les 12 corps
  chiffrés ont été relus avec la clé privée, qui refuse toute page modifiée. Le premier run ne contient que robots.txt.
- Restent en clair : adresse, code HTTP, taille, en-têtes utiles sans cookie, robots.txt.
- Tâches supprimées : oui, 4 runs sur 4. Fichiers du bucket supprimés : oui, liste vide à la fin de chaque run. Lecture publique du bucket refusée à chaque run.
- Les fichiers des runs disparaissent le 09/01/2027 (heure de Paris).

## Coût constaté

191 s d'exécution au total : 27 vCPU-s et 48 Go-s, dans la part gratuite. Sans elle, moins de 0,001 €. Facture Scaleway non consultée.

## Écarts

1. Premier run en échec : l'API de Scaleway n'écrit pas le code de sortie quand il vaut 0, notre script l'a pris pour un échec. Corrigé, essai ajouté.
2. Une protection de Claude Code a bloqué la reprise ; elle a eu lieu après l'accord de Kamel.
3. Marjane : 2 lectures seulement, donc phases 2 et 3 non faites pour ce site.
4. L'API de Duga n'a pas été lue : elle n'était pas dans la liste des pages demandées.
