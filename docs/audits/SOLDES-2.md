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
| Sans accueil utile | bringo-casablanca : l'accueil est celui de Bringo ; Carrefour est lu par sa propre source. biougnach : accueil rempli par script, vide sans navigateur |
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

## Requêtes et durée, avec REPRISE-1 et OFFRES-1

| Job | Pire cas sans les accueils | Accueils, attendu | Accueils, au plus (`ACCUEILS_MAX_S`) | Pire cas avec | Limite |
|---|---|---|---|---|---|
| pipeline (23 sources) | 66 min, un jour chargé | 17 accueils, environ 1 min | 180 s | **69 min** | 70 min |
| nouvelles-enseignes (5) | 34 min 46 | 5 accueils, environ 8 s | 12 s | **34 min 58** | 35 min |
| skechers | 14 min 27 | 1 accueil, 60 s d'attente | 90 s | **15 min 57** | 20 min |

Pire cas sans les accueils : `docs/audits/REPRISE-1.md` et `docs/audits/OFFRES-1.md`. Sans plafond, cinq accueils muets auraient mené nouvelles-enseignes au-delà de 35 minutes. Le temps est commun à toutes les étapes d'un job ; une page n'en prend jamais plus de la moitié. Épuisé, les accueils suivants ne sont pas lus ce jour-là : le catalogue n'y perd rien.

Au total : 23 accueils demandés et un `robots.txt` de plus (carrefour.ma), puis une page liée au plus par source qui affiche un libellé.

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
