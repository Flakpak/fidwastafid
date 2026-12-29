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

## Requêtes et durée (estimées sur la collecte du 29/12, run 52453888354)

| Job | Durée le 29/12 | Ajout attendu | Ajout au pire | Limite |
|---|---|---|---|---|
| pipeline (23 sources) | 28,2 min | 17 accueils, environ 1 min | environ 14 min (tous les sites muets) | 70 min |
| nouvelles-enseignes (5) | 16,8 min | 5 accueils, moins de 1 min | environ 4 min | 35 min |
| skechers | 12,5 min | 1 accueil, 60 s d'attente | 1 min 20 s | 20 min |

Au total : 23 accueils demandés et un `robots.txt` de plus (carrefour.ma), puis une page liée au plus par source qui affiche un libellé.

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
- puma : cause inconnue, laissé ; cité une fois après 3 jours s'il reste vide.
