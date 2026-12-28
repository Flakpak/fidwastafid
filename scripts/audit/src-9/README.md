# SRC-9 — critères figés avant le premier envoi

Étude en lecture seule de Connecto, iboga, Babyfive, Coin des Prix, Techspace, SmartGSM et Oraimo ; Duga est lu depuis Paris (branche
`audit/scw-2`). Rien n'est branché au pipeline, rien n'est écrit en base. Résultats : `docs/audits/SRC-9.md`.

| Fichier | Rôle |
|---|---|
| `etapes/*.json` | sites, budgets, adresses |
| `client.mjs`, `recueil.mjs` | lecture polie et signée, recueil des pages, chiffrement (le dépôt est public) |
| `regles.mjs` | règles d'évaluation ; celles du pipeline (`main` du 28/12/2026) sont appelées, jamais copiées |
| `test.mjs` | essais sans réseau |

## Lecture

- Runner GitHub, robot déclaré et signé, après « Contrôle de la clé du robot ». Aucun lancement entre 05:20 et 13:25.
- robots.txt d'abord ; 60 requêtes au plus par site, les deux passages réunis, 25 pour Connecto ; redirections et échecs compris.
- 2 s au moins entre deux requêtes d'un site, ou le délai demandé s'il est plus long.
- Premier 401, 403, 429 ou défi : le site est arrêté. Délai dépassé : un seul nouvel essai, puis arrêt du site.
- Seul le domaine du site est joint. Les adresses interdites par la demande sont aussi refusées par le client.
- `coindesprix.ma` était classé comparateur dans l'outil SRC-7, sans preuve. Kamel demande de l'étudier. Si l'accueil n'a ni panier ni achat,
  c'est un comparateur : arrêt.

## Deux passages

1. **Passage 1** : accueil, pages de preuve (retours, garantie, conditions, mentions, magasins, contact), catalogue.
2. **Passage 2** : fiches tirées au hasard, et pages manquantes, dans le reste du budget. La lecture propre au thème d'un site s'écrit entre les
   deux, sur les pages gardées, sans requête ; elle ne change ni critère, ni seuil. Le passage 2 est figé dans son propre commit.

## Offre retenue

Dans l'ordre (`motif`) : prix à 0 ; prix barré absent ; contenu exclu ; non neuf ; piraté ; épuisé ; `evaluerRemise` avec la catégorie du pipeline.
Prix barré gonflé (`gonfles`) : même EAN ou même référence chez une autre source, barré au-dessus du double du prix le plus bas.
Le plafond de 100 nouvelles offres par enseigne et par passage est rappelé à côté du total.
Produit à versions : prix, prix barré et stock d'une même version, titre exact. Une version sans ces trois données n'est pas comptée.

## Prix barrés fabriqués

Rapport ancien prix / prix, au centième, sur toutes les promotions lues. Une même valeur au-dessus de 30 % (dix offres au moins) : classe **X**, sauf
solde datée et annoncée. La part des valeurs voisines (± 0,02) est donnée comme indice, sans effet sur la classe.

## Fiche juste

Dix fiches des offres retenues, tirage `tirer`, graine `SRC-9:<site>` ; toutes s'il y en a moins. Juste : fiche lue ; titre, prix, prix barré, version,
stock et photo identiques à la liste ; aucune mention « reconditionné », « occasion », « comme neuf », « quasi neuf », « sans boîte », « import » ou
« sans garantie » sur le produit. Un menu ou un pied de page n'est pas une mention du produit.

## Règle des trois points (décision du 28/12/2026)

Pour un revendeur dont la société n'est pas nommée. Les trois, chacun avec l'adresse de la page : (1) un vrai magasin à une adresse complète et
vérifiable ; (2) des produits neufs, écrit par le site ou établi par ses fiches ; (3) retour ET garantie écrits. Un point manquant : source non retenue.

## Classes

- **A** : 10 fiches justes sur 10, stock lisible chaque jour, société nommée ou trois points prouvés, aucune alerte non expliquée.
- **B** : un seul point manque, nommé. **C** : accès refusé ou injoignable. **X** : écarté, avec la raison (dont prix barrés fabriqués, trois points manquants).
