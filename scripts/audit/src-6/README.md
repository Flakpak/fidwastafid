# SRC-6 : vérification des offres en ligne, simulation sur 30 jours

Critères fixés par Kamel avant la correction (23/12/2026) :

1. en régime établi (jours 11 à 30), aucune offre en ligne non revue depuis plus de 4 jours ;
2. chaque job sous 80 % de sa limite de temps ;
3. aucune expiration sans preuve ;
4. moins de 5 minutes GitHub ajoutées par jour, sinon donner le chiffre et s'arrêter.

Volumes : journaux des 12 collectes du 12 au 23/12/2026, lectures du 23/12 pour les cinq sources SRC-6. Aucune requête, aucune base.
Le taux de fin des sources SRC-6 (1 à 2 % par jour) et la part de Decathlon en stock (3 fiches sur 5) sont des hypothèses.

Lancer depuis `apps/pipeline` : `npx tsx ../../scripts/audit/src-6/simulation-verifications.mjs <avant|apres> <graine>`.
Variable `JITTER_MIN` : écart, en minutes, entre la collecte la plus courte et la plus longue (3 par défaut).
« avant » se rejoue sur le commit 1f14822, qui ajoute ce fichier : la sélection est le code de la branche.

« Non revue » se lit de deux façons, toutes deux mesurées : date de dernière lecture (`plusDe4j`) et `vu_le` (`plusDe4jVu`), plus stricte :
une offre lue épuisée avant ses 3 jours garde son ancien `vu_le` jusqu'au lendemain. Résultats : `docs/audits/SRC-6.md`, section 4.
