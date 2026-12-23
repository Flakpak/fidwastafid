# SRC-HT-3 — second essai, critères figés avant l'envoi

Complète SRC-HT-2 sans réécrire ses résultats. Un seul essai, depuis un runner GitHub, par le client signé.
Règles de lecture inchangées : `../src-ht-2/README.md` et `../src-ht-2/commun.mjs`. Résultats : `docs/audits/SRC-HT-2.md`, section SRC-HT-3.

## Cibles et plafonds (robots.txt et redirections compris)

| Site | Requêtes au plus | Lecture |
|---|---:|---|
| iStyle, Playstore, Mojaa, Chorafa Phone, Sentoria | 3 | pages légales |
| SmartGSM, Teleboutique | 3 + 25 | pages légales, puis chaque variante |
| Digitronics, iboga.ma, gsm.ma | 40 | audit complet du lot B (WooCommerce : par variante) |
| Mediazone, inwi | 40 | fiche de chaque promotion gardée par `evaluerRemise` |
| Samsung Maroc | 6 | page des offres, conditions |
| Jabador Maroc, Lattafa Maroc | 12 | passes de `docs/SPIKE-SOURCES.md` |
| Decathlon | 10 | pages 1, 2 et dernière, 5 fiches, une fiche inexistante |

Le rendu dans un navigateur (passe 2) est interdit par les règles de l'essai : il n'est pas fait, et c'est dit. Une clé
trouvée dans le code d'un site n'est jamais utilisée.

## Critères

Ceux de SRC-HT-2 (classes A, R, B, C, X, mis de côté), et :

- **Revendeur vérifié** : société ou chaîne identifiée (mentions légales ou site du groupe), produits neufs, 10 promotions
  contrôlées sur 10 justes ; toutes si moins de 10. Un nom commercial, une adresse ou un téléphone seuls ne suffisent pas.
- **Neuf** : jugé sur le texte affiché de la fiche (occasion, comme neuf, reconditionné, renewed, grade), hors menus,
  produits liés et avis, jamais sur les seules données structurées. Une mention trouvée rend la fiche fausse, sauf si l'extrait
  gardé montre qu'elle ne décrit pas le produit ; chaque exception est citée dans l'audit.
- **Variante** : une offre par produit et par capacité, la moins chère en stock. Juste si la variante de même identifiant
  porte sur la fiche le même prix, le même prix barré, et est en stock. Téléphone ou tablette sans capacité lisible : écarté.
- **Mediazone, inwi** : gardée si la fiche affiche le prix, le prix barré et n'est pas en rupture. Chaque offre gardée est donc
  contrôlée. inwi : en plus, achat possible sans SIM ni engagement ni points, d'après le texte de la fiche.
- **Jabador** : 10 fiches contrôlées. **Decathlon** : 5 fiches ; prix barré et stock lisibles.

Aucun réglage après l'essai : un écart est déclaré dans l'audit.
