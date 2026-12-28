# SRC-7 — critères figés avant chaque partie

Audit en lecture seule, non branché au pipeline : les marques d'abord, les revendeurs ensuite. Résultats : `docs/audits/SRC-7.md`.

| Fichier | Rôle |
|---|---|
| `partie-1.json` | boutiques de marques (1a, 1b, 1c et neuf boutiques trouvées en 1e) |
| `audit.mjs` | audit complet, tri rapide (8 requêtes), second passage (fiches et pages légales manquantes) |
| `commun.mjs` | règles de lecture ; `lecture.mjs` : société, variantes, contrôle d'une fiche |
| `test.mjs` | essais sans réseau |

Repris sans changement de la branche `docs/src-ht-2` (PR 429) : `../src-ht-2/`, `../src-ht-3/`.

## Règles de lecture

- Runner GitHub, client signé commun, après l'étape « Contrôle de la clé du robot ». Signature impossible : arrêt complet.
- robots.txt avant tout ; 40 requêtes au plus par site pour les deux passages réunis, échecs et redirections compris ;
  2 s au moins entre deux requêtes, ou le Crawl-delay s'il est plus long ; 15 minutes au plus par site.
- Premier 401, 403, 429 ou défi : le site est arrêté. Aucune clé trouvée dans le code d'un site n'est utilisée.
- Hébergeur des photos : 3 requêtes au plus. Site mondial de la marque : 4 au plus, pour y chercher le lien vers la boutique.

## Boutique officielle

Prouvée par l'un des deux : le site mondial de la marque y renvoie (ou l'adresse est un sous-domaine ou une rubrique de ce
site) ; ou une société est nommée dans les mentions légales. « Officiel » écrit par le site lui-même ne compte pas.

## Offre gardée

`evaluerRemise` retient la remise ; ni épuisée dans la liste, ni occasion, ni contenu exclu ; lien direct. Nespresso : capsules,
lots et offres réservées aux entreprises écartés. Revendeurs : mentions « inspiré », « type », « générique », « copie » écartées.
« Combien seraient nouvelles » : le dépôt ne contient pas la liste des offres en base, la réponse est « non mesuré ».

## Fiche juste

10 fiches réparties régulièrement sur les offres gardées triées par remise, toutes s'il y en a moins. Juste si : fiche lue ; prix
retrouvé (donnée structurée d'abord, sinon texte affiché) ; prix barré présent ; en stock (donnée de la fiche, sinon bouton
d'achat actif ou mention « en stock », sans mention de rupture) ; photo ; aucune mention d'occasion ; ni code, ni carte, ni abonnement ; et, si le
produit a des tailles ou des coloris, variante retrouvée avec son prix et son stock.

## Fausses promotions : alertes

Plus de 50 % du catalogue en promotion ; plus de 90 % des remises identiques (à partir de 10) ; prix barré supérieur à deux fois un
autre prix lu pendant l'audit pour la même référence.

## Classes

- **A** : toutes les fiches contrôlées justes (10, ou toutes s'il y en a moins), société identifiée, aucune alerte non expliquée.
- **B** : un seul point manque ; il est nommé, avec le moyen de le lever.
- **R** : prix officiel lisible, aucune offre gardée. **C** : accès refusé, injoignable ou contact nécessaire, avec le moyen de le lever.
- **X** : écarté, avec la raison. Le faible volume n'écarte jamais.

La classe est donnée à la relecture des preuves gardées. LG et Oppo : passes 1, 3 et 4 de `docs/SPIKE-SOURCES.md` ; la passe 2
(navigateur) est interdite ici et reste donc non faite. Honor : un seul nouvel essai.

## Second passage de la partie 1 (figé avant son lancement)

`partie-1-complement.json`, mode `complement`, même code que le premier passage ; budget = 40 moins les requêtes déjà faites.
Skechers et Puma : fiches non lues. Richbond : page des promotions, fiches cherchées sur l'hôte qui sert ses photos. Bosch : page
d'offres trouvée par recherche web. Tecno : liste publique appelée par la boutique elle-même, sans clé. Karcher, Rowenta : un seul
nouvel essai. Nespresso n'y est pas : un 403 a arrêté le site au premier passage.

`relecture.mjs` relit les pages gardées sans réseau. Il a été écrit après le premier passage : ses chiffres sont donnés à côté
du contrôle figé, jamais à sa place.

## Partie 2 (figée avant le tri)

`tri-revendeurs.json` : 26 revendeurs, 8 requêtes au plus. Critères inchangés. Lecture corrigée avant ce gel, d'après les défauts
vus en partie 1 : prix « À l'origine », prix barré sans « DH », produit simple, stock et prix de la variante, photo de galerie.

Choix des 10 à auditer : accès ouvert, prix et prix barrés lisibles, vente de neuf. Ordre : nombre d'offres gardées lues ou
annoncées ; au moins un site par rayon s'il y en a un de lisible ; écartés d'office : copies ou parfums « inspirés ».

Dix retenus (`partie-2.json`, budget = 40 moins les requêtes du tri), par offres gardées lues ou annoncées : Allobébé (1 034 annoncées),
Casa Kids (877), Gobébé (697), Electrosalam (200), Elbarouki (160), Parkman (87), StoreGSM (57), Lhmiza (54), Gamer Store Maroc (37),
King Jouet (33). Suivants, non audités : Connecto (29 sur 750 produits lus), Evo Trading (26), Link Solutions (25), Bébémaman (25),
Parfumerie El Hasnaoui (6), EDP (2).

## Complément SRC-8, partie A (figé avant son unique exécution)

`complement-src-8.json`, mode `audit`, 40 requêtes au plus par site. Mêmes contrôles et mêmes classes qu'en partie 1.

- `htmlSeul` : aucune API de plateforme n'est appelée. Obligatoire pour Nespresso (jamais `/graphql`), appliqué aussi à Kärcher.
- `listesSeules` : seules les pages de `listes` et leurs suivantes. Evo Trading s'arrête à la première page, robots.txt interdit les autres.
- `carte` : sélecteurs propres au thème du site, essayés avant le gel sur les pages déjà gardées, sans requête.
- Nespresso : machines et accessoires. Un pack comprenant une machine ou une tasse compte ; un lot de capsules seul est écarté.
- Kärcher : si aucune page de rayon n'affiche de prix, le site est classé X (demande de devis), sans autre essai.
- Tecno : une seule requête vers la liste publique appelée par la boutique, en JSON, sans clé. Nouveau refus : C, accord de la marque.
- La part en promotion n'est mesurée que si le catalogue entier est lu ; sinon « non mesurée ».
