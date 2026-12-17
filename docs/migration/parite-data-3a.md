# Parité DATA-3a — module d'insertion partagé et API d'ingestion

Résultat de l'essai (outil : `apps/web/tests/parite.ts`, code figé au commit du lot avant lancement ; comparaison fixée avant l'essai, jamais ajustée).

## Protocole
- Trois bases PostgreSQL jetables, migrées à l'identique (0001 à 0053), mêmes 23 enseignes (liste publique de fidwastafid.com).
- A : code de `main` à `afb2852`, mode direct. B : nouveau code, API d'ingestion par HTTP (jeton + signature). C : nouveau code, mode direct.
- Rejeu des archives des runs du 15, 16 et 17/12/2026 (52 couples archive + trace), dans l'ordre, avec l'expiration des publiés avant, puis la publication automatique et l'expiration des `auto_draft` après chaque jour.
- Réseau sortant coupé (toute connexion hors machine locale est refusée), stockage absent : aucune requête vers une enseigne.
- Colonnes exclues de la comparaison : identifiants, `public_id`, `fusionne_dans`, tous les horodatages. Les liens vers un produit sont remplacés par son lien canonique.

## Résultat (essai local, 560 s)
| Table | Lignes A | Lignes B (API) | Lignes C (direct neuf) | Écart A/B | Écart A/C |
|---|---|---|---|---|---|
| deals | 2 687 | 2 687 | 2 687 | 0 | 0 |
| produits | 12 679 | 12 679 | 12 679 | 0 | 0 |
| releves_prix | 12 679 | 12 679 | 12 679 | 0 | 0 |
| pipeline_runs | 52 | 52 | 52 | 0 | 0 |
| pipeline_ecartes | 13 874 | 13 874 | 13 874 | 0 | 0 |
| runs_qualite | 52 | 52 | 52 | 0 | 0 |

Rejeu des 18 dépôts du 17/12 par l'API : tous acceptés (202, dépôt existant renvoyé), 0 ligne modifiée dans les six tables.

## Limites de l'essai
- `verifier-disparus` (réseau) et les descriptions de fiche Bringo (réseau) ne sont pas rejouées : réseau coupé des deux côtés ; les descriptions passent par la route `PUT /deals/{id}/description`, essayée à part.
- Les trois jours sont rejoués en quelques minutes : les règles qui dépendent d'un écart de jours réels entre runs ne sont pas exercées.

## Objets orphelins du stockage (lecture seule, base de production, ce jour)
2 342 objets de 44 octets dans `deals-images` ne sont rattachés à aucun deal (sur 9 169 objets ; 2 559 objets sans deal au total). Comptés, non supprimés.

## Plus gros dépôt observé
Biougnach, 1 914 068 octets de corps JSON (archive + trace), traité en 1,7 s ; le plus long : Monjouet, 1 453 190 octets en 2,8 s. Limites retenues : 4 Mio le dépôt, 2 Mio l'image.
