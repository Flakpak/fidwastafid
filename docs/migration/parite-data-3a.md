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

## Même essai sur un exécuteur GitHub
Le workflow temporaire `data-3a-parite.yml` (sans secret de production ; trois services PostgreSQL ; artefacts des runs des 15, 16 et 17/12 téléchargés par `GITHUB_TOKEN`) a rendu : « PARITÉ : 0 ligne différente » (PR #383, commit `5cec2cb`). Le workflow est retiré au dernier commit du lot.

## Recette sur le serveur (17/12/2026)
- Branche `data-3a/api-ingestion` déployée sur la recette seulement (`fws-appliquer --recette-deployer`, commit `5cec2cb`, signature de l'image vérifiée, `/api/sante` au bon commit). Aucune migration appliquée à la production ; production non touchée.
- `fws-verifier --recette` : 0 échec ; `fws-verifier --site` : sortie 0 ; recette : mémoire du conteneur web 83,5 Mio au repos.
- Pages comparées recette / production : accueil 200 identique, enseigne 200 identique, `/concept` 200 identique, fiche d'un deal (redirection 308 vers l'adresse canonique) identique.
- Interrupteur : sur la recette, `/api/v1/ingestion/runs/jour` répond 404 (`INGESTION_ACTIVE` absent).
- NON FAIT : dépôt réel d'une source depuis le poste sur la recette. Il demande de relier la recette à l'API (variables `INGESTION_*` écrites par `fws-recette-commun`, migration 0053 et rôle `fws_ingestion` sur la base de recette), c'est-à-dire de modifier les scripts du serveur ; laissé à DATA-3b, avec la confirmation de Kamel. Les mêmes parcours (dépôt, rejeu, coupure, images, sécurité) sont prouvés par `apps/web/tests/ingestion.ts` contre PostgreSQL, en CI.
