# SOLDES-2 — soldes annoncées sur l'accueil (amendement 75)

Préparé le 29/12/2026. Rien n'est fusionné ni mis en ligne.

## Skechers : le bandeau est antérieur à la fenêtre

| Point | Constat | Source |
|---|---|---|
| Accueil lu avant le 26/12 | oui, le 25/12/2026 à 17:01:39 UTC, HTTP 200 | run 51818432729 (SRC-7), page gardée dans l'artefact |
| « SOLDE D'HIVER » présent ce jour-là | **oui**, en texte (`qode-text-marquee-title`), sans lien ni date | même page |
| Prix entre le 25/12 et le 29/12 | 29 produits communs, **29 inchangés**, 0 baisse, 0 hausse | même run et collecte 52453888354 |
| Depuis quand le bandeau est là | inconnu : à confirmer | aucune lecture plus ancienne |

Conclusion : le libellé n'est pas apparu pendant la fenêtre et aucun prix ne baisse. Skechers n'est pas marquée.

## Ce que fait la collecte

| Règle | Où |
|---|---|
| Dans la fenêtre d'une édition, un accueil par source et par jour, après le catalogue | `apps/pipeline/_lib/accueil.mjs`, appelé par `insert-deals.mjs` ; dans l'étape de collecte pour les six sources dont une page utile est déjà lue |
| Déjà lu par la collecte, jamais relu | universparadiscount, diamantine, yves-rocher, playstore |
| Sans accueil utile | bringo-casablanca : l'accueil est celui de Bringo ; Carrefour est lu par sa propre source. biougnach et inwi : accueil rempli par script, sans texte lisible sans navigateur ; leur collecte ne change pas |
| Page liée | une requête au plus par source et par jour, pour le libellé le plus précis. Jamais pour Skechers (60 s entre deux requêtes) |
| Refus (401, 403, 429, 503, défi) | aucun réessai, site laissé pour le run (amendement 64). Catalogue et prix sont déjà lus ; les photos du même site attendent le lendemain |
| Accueil vide ou rendu par script | compté « non lu », jamais « plus de soldes » |
| `EVENEMENTS_MARQUAGE=off`, hors fenêtre, hors d'un workflow de collecte | aucune requête, trace et dépôt inchangés |

## Suivi, sans migration

L'état est une entrée `{ "signal": "accueil" }` du champ `detail` de `evenement_constats` : libellé, lien, nature, première et dernière date. Une source hors des cinq de l'amendement 63 n'est jugée que sur son accueil.

| Cas | Marquage | Alerte |
|---|---|---|
| Saison ou édition nommée, absente d'une lecture antérieure | oui, cas 1 | « oui » (« à confirmer » si l'édition n'est pas encore ouverte) |
| Saison ou édition nommée, présente dès la première lecture | seulement si 30 % des prix baissent (cas 2) | « à confirmer » |
| Libellé générique | seulement si 30 % des prix baissent | « non » sans baisse |
| Libellé disparu puis revenu | garde sa première date | aucune nouvelle alerte |

Limites connues : une page liée est lue sur sa première page seulement (250 produits pour Shopify) ; seuls les produits lus par la collecte comptent ; inwi n'a pas de lien par offre, rien ne peut y être marqué.

## Requêtes et durée, avec REPRISE-1, OFFRES-1 et RATTRAPAGE-1

| Job | Pire cas sans les accueils | Accueils, attendu | Accueils, au plus (`ACCUEILS_MAX_S`) | Pire cas avec | Limite |
|---|---|---|---|---|---|
| pipeline (23 sources) | 66 min, un jour chargé | 16 accueils, environ 1 min | 180 s | **69 min** | **85 min** (70 avant) |
| nouvelles-enseignes (5) | 35 min 46, dont 1 min de plus pour gobebe.ma (2 s entre deux requêtes) | 5 accueils, 8 à 21 s | 60 s | **36 min 46** | **45 min** (35 avant) |
| skechers | 14 min 27 | 1 accueil, 60 s d'attente | 90 s | **15 min 57** | 20 min |
| rattrapage, second-rattrapage | 18 min de lectures et 2 min d'insertion, **pour les deux ensemble** | accueils des sources rattrapées, quelques secondes | 60 s chacun | 21 min 15, installation et publication en plus | 25 min chacun |

Pire cas sans les accueils : `docs/audits/REPRISE-1.md` et `docs/audits/OFFRES-1.md`. Limites relevées sur accord de Kamel du 29/12/2026 : les pires cas frôlaient 70 et 35 minutes, et une collecte coupée perdrait des enseignes. Les budgets de lecture des sources ne changent pas. Le temps des accueils est commun à toutes les étapes d'un job ; une page n'en prend jamais plus de la moitié. Épuisé, les accueils suivants ne sont pas lus ce jour-là : le catalogue n'y perd rien.

Au total : 22 accueils demandés et un `robots.txt` de plus (carrefour.ma), puis une page liée au plus par source qui affiche un libellé.

### Ce qui dépend de ces limites

Départ de la collecte à 06:07, heures de Paris.

| Élément | Effet d'une collecte longue mais normale | Suite |
|---|---|---|
| Fin de la collecte | **08:29 au pire**, chaque job au bout de sa limite et les deux rattrapages compris (tableau ci-dessous) | avant 08:30 et la vague de 09:00 |
| Contrôle du jour, 07:45 depuis OFFRES-1 | peut signaler à tort une source encore en rattrapage | 08:15 proposé dans `RATTRAPAGE-1.md` (minuterie du serveur, autre lot) ; rien n'est changé ici |
| Indicateurs de 07:30 | calculés sur une collecte incomplète, puis recalculés le lendemain | aucune |
| Fenêtre interdite aux mises à jour | fermée jusqu'à 08:00 (collecte, puis sauvegarde de 07:35) | aucune |
| Mise à jour de l'image de la base | attend 10 min après le dernier dépôt, un lot en cours est protégé 2 h | aucune |
| Message de fin, vérifications, alerte « coupée avant la fin » | attendent la fin des trois jobs et du rattrapage | texte de l'alerte : 45 minutes |

| Étape, au pire | Fin (Paris) |
|---|---|
| `verrou` à sa limite de 10 min | 06:17 |
| `pipeline` à sa limite de 85 min | 07:42 |
| `rattrapage` et `second-rattrapage` : 08:08 dans `RATTRAPAGE-1.md`, plus 1 min 15 pour un accueil lu juste avant la fin | 08:09 |
| `verification-disparus` à sa limite de 20 min | **08:29** |

Avec les pires durées calculées au lieu des limites (`verrou` 30 s, `pipeline` 69 min) : 07:17, 07:44 après rattrapage, 08:04 après vérification.

### Accueil d'une source rattrapée (amendement 77)

| Point | Règle |
|---|---|
| Combien de lectures | une seule : une source muette n'a rien déposé pendant la collecte, donc aucun accueil lu ; rattrapée, il est lu sur la machine du rattrapage |
| Toujours muette | aucun accueil demandé ; le jour compte dans « accueil non lu 3 jours de suite » |
| Rattrapée sans aucune offre retenue | pas de dépôt, donc pas d'accueil, comme dans la collecte |
| Accueil en échec | la source reste « rattrapée ». Aucune lecture d'accueil dans les 30 dernières secondes avant l'échéance (`ACCUEILS_FIN`), et l'insertion garde ses 2 minutes, le temps de l'accueil en plus (75 s) |
| Skechers | 60 s d'attente demandées par le site, 60 s d'accueils par job : si une autre source a été rattrapée avant, son accueil attend le lendemain |
| Délais par site | les mêmes que la collecte (`DELAIS_PAR_SITE`) : 2 s pour gobebe.ma |

## Avec REPRISE-1 (amendement 76)

| Point | Règle |
|---|---|
| robots.txt sans réponse | jamais redemandé pour un accueil ; l'essai depuis GitHub, seul, le fait |
| Accueil refusé | cause gardée dans le motif et dans `incidents-accueil.jsonl`, que le message de fin de collecte ne lit pas : la source n'est ni dégradée, ni comptée comme refusée |
| Fiche disparue | le lecteur qui note l'accueil transmet `attendus` : un 404 attendu n'est pas un refus |

## Essai depuis GitHub, le 29/12 à 13:42 (run 52520510575)

Une page d'accueil par source, ni page liée, ni dépôt, ni alerte. 28 accueils demandés en 1 min 24 s, installation comprise.

| Résultat | Sources |
|---|---|
| Lu, aucun libellé (19) | universparadiscount, kiabi, carrefour, aswakassalam, guzelhome, monjouet, vincicosmetique, lematelas, diamantine, excellence, electrobousfiha, decathlon, istyle, playstore, lemobilier, delonghi, dolidol, king-jouet, gobebe |
| Lu, libellés génériques (2) | mobilia : « PROFITEZ DE NOS SOLDES JUSQU’À -70 % », « SOLDES » ; mojaa : « Soldes » |
| Accueil vide (3) | inwi, biougnach, puma |
| `robots.txt` injoignable, aucune page demandée (4) | ab-maroc, ambiance-design, yves-rocher, skechers |
| Pas d'accueil utile (1) | bringo-casablanca |

Corrigé après cet essai, à revoir par un second :

- mojaa : un menu entier, « Essentiels d’Hiver … Soldes », était pris pour un libellé de saison. Un bloc de plusieurs liens ou entrées n'est plus jamais un libellé.
- inwi : `/particuliers` remplace la racine du site (HTTP 200, 283 Ko à l'audit EV-AUDIT).
- biougnach : retiré, sans accueil utile.
- puma : cause inconnue. Le 25/12 (run 51818432729), le même accueil était complet : 307 Ko, 297 liens, aucun libellé. Il n'est donc pas rempli par script. La source est suivie par ses prix ; son accueil reste demandé chaque jour, et le motif donne maintenant la taille reçue.

Sites sans réponse, machine en `us-east-1`, client d'avant REPRISE-1 :

| Site | Page | Erreur | Durée |
|---|---|---|---|
| ab-maroc | robots.txt | ETIMEDOUT | 0,5 s |
| ambiance-design | robots.txt | ETIMEDOUT | 0,6 s |
| yves-rocher | robots.txt | délai dépassé | 10,0 s |
| skechers | robots.txt | délai dépassé | 10,0 s |

## Second essai, le 29/12 à 15:30 (run 52541771334)

Mêmes règles, client de REPRISE-1, seconde tentative de robots.txt permise pour cet essai : aucune n'a servi. 27 accueils demandés en 2 min 02, 26 lus.

| Résultat | Sources |
|---|---|
| Lu, libellé de saison (1) | skechers : « SOLDE D'HIVER », présent depuis le 25/12 au moins, donc « à confirmer » |
| Lu, libellés génériques (3) | mobilia : « PROFITEZ DE NOS SOLDES JUSQU’À -70 % », « SOLDES » ; mojaa : « Soldes » ; ab-maroc : « Soldes et Promotions » |
| Lu, aucun libellé (22) | les autres, puma compris (vide au premier essai, cause inconnue) |
| Vide (1) | inwi : 281 632 caractères reçus, sans texte lisible. Retiré ensuite, comme biougnach |
| Non demandés (2) | bringo-casablanca, biougnach |

king-jouet a pris 13,0 s : le temps des accueils de nouvelles-enseignes passe de 12 à 60 s, soit 15 s au plus par page.

| Site | Premier essai, us-east-1, client d'avant REPRISE-1 | Second essai, westus2, client de REPRISE-1 |
|---|---|---|
| ab-maroc | ETIMEDOUT, 0,5 s | lu, 2,0 s |
| ambiance-design | ETIMEDOUT, 0,6 s | lu, 1,3 s |
| yves-rocher | délai dépassé, 10,0 s | lu, 3,2 s |
| skechers | délai dépassé, 10,0 s | lu, 61,2 s, dont 60 s demandées par le site |

**Cause non isolée** : la région de la machine et le client du robot ont changé ensemble entre les deux essais.
