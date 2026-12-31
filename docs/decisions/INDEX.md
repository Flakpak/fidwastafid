# Index des décisions

Le contrat `docs/CONTRAT-V1.md` reste le document qui fait foi ; cet index ne fait que lister ses amendements et renvoyer à la section qui les contient.

Règle : tout nouvel amendement ajoute sa ligne ici, dans la même PR que l'amendement.

Statuts : « en vigueur » ; « modifié par n » (une partie a été changée par un amendement plus récent) ; « en partie remplacé par n » ; « en attente » (amendement rédigé dans une PR non fusionnée).

## Amendements numérotés

| N° | Date | Titre court | Domaine | Statut | Section du contrat |
|---|---|---|---|---|---|
| 1 | 16/07/2026 | Espace membre : accès, rectification, effacement (loi 09-08) | Membres | en vigueur | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 2 | 18/07/2026 | Consentement WhatsApp public | Membres | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine), [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 3 | 19/07/2026 | Édition curateur complète et récupération d'image | Admin | modifié par 64 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine), [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 4 | 20/07/2026 | Cron quotidien et route `/api/revalidate` | Pipeline | en vigueur | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 5 | 21/07/2026 | Taxonomie v2 | Catégories | modifié par 22 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 6 | 22/07/2026 | Surface plateforme (RLS) | Sécurité | en vigueur | [§9](../CONTRAT-V1.md#9--sécurité-by-design) |
| 7 | 27/07/2026 | Compte de résultats (`GET /api/v1/deals/compte`) | API | en vigueur | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 8 | 02/08/2026 | Diffusion communautaire (Telegram) | Diffusion | en partie remplacé par 17 | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 9 | 05/08/2026 | La file admin filtre en base | Admin | en vigueur | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 10 | 05/08/2026 | Suppression douce | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 11 | 05/08/2026 | Mémoire de curation | Pipeline | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 12 | 05/08/2026 | Critère de protection contre la purge | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 13 | 05/08/2026 | Purge d'images | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 14 | 05/08/2026 | Purge automatique des lignes | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 15 | 05/08/2026 | Recherche insensible aux accents | Recherche | modifié par 29 ; remplacé par 61 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 16 | 05/08/2026 | État voté persistant | Membres | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 17 | 08/08/2026 | Mode de diffusion explicite, fail-closed | Diffusion | en vigueur | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 18 | 12/08/2026 | Indexabilité des deals expirés liée à une publication réelle | SEO | en vigueur | [§1](../CONTRAT-V1.md#1--identité--slugs-des-deals) |
| 19 | 15/08/2026 | Diffusion en masse | Diffusion | en vigueur | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 20 | 15/08/2026 | « Tout sélectionner » généralisé | Admin | en vigueur | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 21 | 15/08/2026 | Partage WhatsApp manuel | Diffusion | en vigueur | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 22 | 22/11/2026 | Pages hub SEO et taxonomie v3 | SEO | modifié par 59 (page `/ar`) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 23 | 23/11/2026 | Fraîcheur des deals | Pipeline | en partie remplacé par 31 (règles d'expiration) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 24 | 23/11/2026 | Publication automatique des deals scrapés | Pipeline | modifié par 28 et 33 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 25 | 23/11/2026 | Un produit, une fiche | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 26 | 23/11/2026 | Fusion des fiches en double | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 27 | 30/11/2026 | Pages événement | SEO | modifié par 54 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 28 | 30/11/2026 | Jour marocain à décalage fixe | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 29 | 01/12/2026 | Déclenchement à heure fixe (pg_cron) | Exploitation | modifié par 30 et 39 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 30 | 01/12/2026 | Appels HTTP sortants de la base | Exploitation | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 31 | 01/12/2026 | Expiration automatique des deals disparus | Pipeline | modifié par 76 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 32 | 01/12/2026 | Conformité de la collecte | Collecte | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 33 | 01/12/2026 | Plafond d'insertion et publication par vagues | Pipeline | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 34 | 01/12/2026 | Calendrier des promos | SEO | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 35 | 02/12/2026 | Contenu exclu à l'insertion, règle « champagne », carrefour.ma par l'API | Contenu | modifié par 76 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 36 | 02/12/2026 | Expression « à champagne » | Contenu | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 37 | 02/12/2026 | Produits et historique des prix | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 38 | 02/12/2026 | Couche de consultation des données | Données | modifié par 40 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 39 | 03/12/2026 | Stabilisation des runs quotidiens et exceptions d'exclusion | Exploitation | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 40 | 03/12/2026 | Fiabilité des indicateurs | Données | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 41 | 03/12/2026 | Refonte visuelle des pages événement | Site | modifié par 54, 55 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 42 | 05/12/2026 | Sources high-tech | Collecte | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 43 | 06/12/2026 | Images du pipeline | Pipeline | en vigueur | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 44 | 06/12/2026 | Seuil de remise, disjoncteur et journal des écartés | Pipeline | en partie remplacé par 56 (PR #268, fusionnée le 07/12/2026) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 45 | 06/12/2026 | Robot signé (Web Bot Auth) et délai minimal d'une seconde par site | Collecte | modifié par 64 (PR #271, fusionnée le 08/12/2026) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 46 | 07/12/2026 | Fiches de deals expirés et doublons | Site | en vigueur (PR #280, fusionnée le 07/12/2026) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 47 | 07/12/2026 | Sauvegarde externe et surveillance des tâches | Exploitation | en vigueur (PR #286, fusionnée le 08/12/2026, migration 0049) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 48 | 07/12/2026 | Historique du prix sur la fiche deal | Site | en vigueur (PR #287, fusionnée le 07/12/2026) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 49 | 14/12/2026 | Hébergement sur serveur administré, accès privés par réseau privé | Exploitation | en vigueur depuis le 15/12/2026 (SITE-1, bascule à 10:50 heure de Paris) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 50 | 12/12/2026 | Isolement des sources et contrôle par source | Collecte | modifié par 76 (PR #293, fusionnée le 12/12/2026, migration 0050) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 51 | 12/12/2026 | Sources retirées : contrôle quotidien, alerte au retour seulement | Collecte | en vigueur (PR #295, fusionnée le 12/12/2026, migration 0051) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 52 | 12/12/2026 | Crawl-delay et dix sources SRC-5 | Collecte | en vigueur (PR #299, migration 0052) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 53 | 15/12/2026 | Mesure d'audience sans cookie | Site | en vigueur (lot MESURE-1 ; texte validé par Kamel le 15/12/2026) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 54 | 16/12/2026 | Pages événements à deux blocs | SEO | en vigueur (PR #361, fusionnée le 16/12/2026) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 55 | 16/12/2026 | Visuel propre à chaque événement | Site | en vigueur (PR #361, fusionnée le 16/12/2026 ; validé par Kamel le 16/12) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 56 | 17/12/2026 | Disjoncteur relevé à 20 000 | Pipeline | en vigueur (lot DISJ-1) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 57 | 17/12/2026 | API d'ingestion | Pipeline | en vigueur (lot DATA-3a, PR #383 fusionnée le 20/12/2026 ; texte validé par Kamel mot pour mot) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 58 | 20/12/2026 | Données, comptes et collecte | Pipeline | en brouillon (lot DATA-4b, PR en brouillon : en vigueur à sa fusion, applicable à la bascule des données ; texte fourni mot pour mot par Kamel) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 59 | 17/12/2026 | Page en arabe | SEO | en vigueur (PR #385 fusionnée le 20/12/2026, SEO-10 et SEO-11) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 60 | 17/12/2026 | Charte de la page en arabe | Site | en vigueur (PR #385 fusionnée le 20/12/2026, SEO-11) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 61 | 20/12/2026 | Recherche par mots | Recherche | en vigueur (PR #397, fusionnée le 23/12/2026, RECH-1) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 62 | 20/12/2026 | Correctifs de sécurité automatiques | Sécurité / Exploitation | en brouillon (lot SEC-AUTO-1, PR en brouillon : en vigueur à sa fusion ; texte validé par Kamel mot pour mot ; le numéro 61 est réservé à une autre PR) | [§4](../CONTRAT-V1.md#4--contrat-api-v1) |
| 63 | 23/12/2026 | Offres rattachées à un événement | Domaine | en vigueur (PR #428, fusionnée le 26/12/2026, EV-MARQUAGE) ; texte fourni mot pour mot par Kamel | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 64 | 23/12/2026 | Robot strictement signé | Collecte | en vigueur (PR #431, fusionnée le 24/12/2026, BOT-2) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 65 | 23/12/2026 | Nouvelles enseignes et revendeurs vérifiés | Collecte | en vigueur (PR #430, fusionnée le 27/12/2026, SRC-6) ; texte validé par Kamel mot pour mot | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 66 | 24/12/2026 | Pages prix par type de produit | SEO | en vigueur (PR #435, fusionnée le 25/12/2026, SEO-9) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 67 | 25/12/2026 | Photos AVIF | Pipeline | en vigueur à la fusion de la PR #438 (SOURCES-2) ; texte validé par Kamel mot pour mot | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 69 | 25/12/2026 | Boutiques de marques et nouvelles enseignes | Collecte | en vigueur (PR #440, fusionnée le 28/12/2026, SRC-8) ; texte validé par Kamel mot pour mot ; 68 est réservé à RECH-2 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 75 | 29/12/2026 | Soldes annoncées sur l'accueil | Domaine | en vigueur (PR #457, fusionnée le 31/12/2026, SOLDES-2, aucune migration ; complète 63 ; texte validé par Kamel mot pour mot ; 70 à 74 sont réservés à d'autres PR) | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 76 | 29/12/2026 | Aucune source laissée sans cause connue | Collecte | en vigueur (PR #456, fusionnée le 29/12/2026, aucune migration) ; modifie 31, 35 et 50 ; complété par 77 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 77 | 30/12/2026 | Rattrapage d'une source muette | Collecte | en vigueur (PR #459, fusionnée le 30/12/2026, RATTRAPAGE-1, aucune migration) ; texte validé par Kamel mot pour mot ; complète 76 | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 79 | 30/12/2026 | Une langue à la fois | Site | en vigueur (PR #462, fusionnée le 31/12/2026, TEXTES-1, aucune migration) ; texte validé par Kamel mot pour mot ; 78 est réservé | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 81 | 31/12/2026 | Expirations massives vérifiées le jour même, prix toujours TTC | Collecte | en brouillon (lot DIAM-1 : en vigueur à la fusion de sa PR, aucune migration) ; texte validé par Kamel mot pour mot ; 78 à 80 réservés à d'autres lots | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 82 | 31/12/2026 | Page du robot : finalité de recherche | Collecte | en vigueur (PR #457, fusionnée le 31/12/2026, aucune migration) ; texte validé par Kamel mot pour mot ; complète 64 ; 78 à 81 sont réservés à d'autres lots | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 83 | 31/12/2026 | Jamais de retour en arrière involontaire | Exploitation | en vigueur à la fusion de DEPLOYEUR-1 (aucune migration) ; texte validé par Kamel mot pour mot ; 78, 80 et 81 restent réservés à d'autres lots | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |

## Amendements non numérotés

| Date | Titre court | Domaine | Section du contrat |
|---|---|---|---|
| 18/07/2026 | Soumission terrain | Membres | [§3](../CONTRAT-V1.md#3--modèle-de-domaine) |
| 24/07/2026 | Palette « Tadelakt » | Design | [§8](../CONTRAT-V1.md#8--design-tokens-déjà-tranchés-non-négociables) |
| 27/07/2026 | Qui exécute les migrations en production | Base | [§7](../CONTRAT-V1.md#7--conventions-base-de-données) |
| 15/08/2026 | Variante og:image versionnée dans le chemin | Site | [§6](../CONTRAT-V1.md#6--schéma-durl-des-images) |
| 15/08/2026 | Le prix d'appliquer avant de fusionner, et l'ordre par défaut | Base | [§7](../CONTRAT-V1.md#7--conventions-base-de-données) |

Pour retrouver un amendement dans sa section : chercher « Amendement du JJ/MM/AAAA » suivi du titre.
