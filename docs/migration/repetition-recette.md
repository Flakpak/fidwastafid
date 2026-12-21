# Répétition de la bascule sur la recette (REPET-1)

Commande unique, sans argument, sans rien d'interactif : `sudo fws-appliquer --repetition`. Elle enchaîne les étapes de [bascule-ordre.md](bascule-ordre.md) sur la **recette**, chronomètre chacune, s'arrête au premier échec et écrit un rapport (`/var/lib/fidwastafid/recette/repetition/<horodatage>/rapport.md`, root 0600). Elle termine par le retour arrière (`fws-appliquer --bascule supabase --cible recette`), chronométré aussi, puis remet la recette dans son état normal. Le rapport compare chaque durée mesurée à l'estimation de bascule-ordre.md.

La cible de `fws-appliquer --bascule` est « production » par défaut (comportement inchangé, prouvé par `bascule-essai-complet.sh`) ; `--cible recette` vise la base, le conteneur web, le dossier d'images et les variables de la recette.

## État des lieux (phase 1) : chaque étape de bascule-ordre.md

« Visée » : ce que la commande de la bascule touche. « Avant » : la recette pouvait-elle être visée au début de REPET-1 ? « Après » : et avec ce lot ?

| # | Commande de bascule-ordre.md | Visée | Recette avant | Recette après |
|---|---|---|---|---|
| A0 | (nouvelle) mettre à jour `recuperer-base.sh` sur le NAS | NAS | sans objet | sans objet : geste de Kamel sur le NAS, hors serveur |
| A1 | prérequis : `fws-verifier`, secrets posés | production (lecture) | oui : `fws-verifier --recette` existait | oui : `--recette` + présence des secrets (existence seule) |
| A2 | `--images copier production --cles supabase` | disque de la production ; lecture Supabase | partiel : `copier recette` existait mais lisait la clé de Supabase dans `app-env` (production) | oui, avec la clé de lecture propre `recette-supabase-cle` ; absente : **IGNORÉ et signalé**, vérification du disque seule |
| 1 | `fws-maintenance on` ; `--variable INGESTION_ACTIVE off` | site public et `app-env` de la production | non | oui, par **substitution** : témoin de maintenance de la recette + variable de `recette-env` (`fws-maintenance` n'est pas appelé) |
| 2 | désactiver les tâches pg_cron de Supabase | Supabase (écriture) | non | **lecture seule** : liste lue et notée (noms, horaires, commandes en root 0600), rien n'est désactivé, le rapport l'indique |
| 3 | export final de Supabase | Supabase (lecture) | oui : `fws-recette-charger` | oui : **code commun avec la vraie bascule** (`fws-donnees-commun`, `donnees_copier`) ; lecture seule prouvée à chaque session (`set session characteristics as transaction read only`, puis `show transaction_read_only` = `on`) |
| 4 | `fws-appliquer --donnees production --remplacer` (restauration dans la base du serveur) | base de la production | partiel : `fws-base-restaurer recette --remplacer` | oui : **même code commun** (export, restauration aux erreurs classées, comptages, séquences) ; **seule différence** : la cible (base de recette), puis droits, anonymisation, migrations et jeton de la recette ; six tables vidées exprès exclues du comptage. La production, elle, copie TOUTES les tables et remplace sa base après sauvegarde, avec retour arrière automatique |
| 5 | rattrapage des images, puis `--cles serveur --verifier` | disque de la production | partiel (voir A2) | oui (voir A2) ; `--verifier` : 0 manquante exigée |
| 6 | `--ingestion jeton production <nom>` | base de la production | partiel : lisait `app-env` | oui : empreinte du jeton de recette écrite directement dans la base de recette |
| 7 | désactiver `db-backup` (GitHub) ; `fws-sauvegarde dump` ; `fws-base-restaurer essai` | GitHub ; base de la production | non | **substitution** : `pg_dump` de la base de recette restauré en base jetable, comptages égaux ; `db-backup` n'est pas touché (action GitHub) |
| 8 | `--bascule preparer` | production | non | oui (`--cible recette`) |
| 9 | `--bascule serveur` | `app-env`, web de la production | non | oui : `recette-env`, web de la recette, retour automatique prouvé |
| 10 | compte administrateur avec double authentification | production (action de Kamel) | sans objet | **IGNORÉ et signalé** (aucun compte créé) |
| 11 | essai signé sur l'API d'ingestion, preuve en base | site et base de la production | aucune commande | oui : GET signé exécuté dans le conteneur web de la recette ; la ligne (nonce) est dans la base de recette ; aucune adresse Supabase dans `recette-env` |
| 12 | `fws-taches activer --supabase-desactive` ; `fws-verifier` | minuteries systemd et tâches de la base de la production | non | **substitution** : lecture seule des tâches pg_cron de la recette ; les minuteries du serveur ne sont pas activées (elles déclencheraient le pipeline) |
| 13 | parcours de contrôle (accueil, `/ar`, fiche, page, photos) | site de la production | aucune commande | oui sur le site de la recette ; photo vérifiée sur le disque de la recette |
| 14 | `--bascule rouvrir`, `INGESTION_ACTIVE=on` | production | non | oui ; une écriture de contrôle est posée pour **prouver le refus** du retour |
| R | `--bascule supabase` (retour arrière) | production | non | oui : refus après la réouverture puis acceptation avec `--perte-des-ecritures-du-serveur` (la perte est sans conséquence en recette) |

## Représentation de « Supabase » dans la recette

La recette n'a pas de Supabase : sa base est déjà celle du serveur. Pour répéter le changement de configuration, l'état « avant » de la recette est la **même base**, jointe par l'adresse `172.30.11.10` (seule représentation de « Supabase » dans la recette) ; l'état « après » la joint par son nom `postgres`, avec les images sur disque. `/api/sante` répond `base_utilisee = autre` dans les deux cas (adresses hors du réseau de la production) : la bascule de la recette est donc lue dans `recette-env` et dans `stockage_images`.

## Garde-fou

Avec `--cible recette`, `fws-bascule` refuse (code 4), **avant toute action**, si une désignation est celle de la production : conteneur (`fws-base-postgres-1`, `fws-web-1`), réseau `fws-data`, fichier compose de la production, dossier `/srv/fidwastafid/`, `app-env` ou tout secret autre que `recette-*`, état `/var/lib/fidwastafid/bascule`, témoin de maintenance public, adresse `127.0.0.1:3000`. `fws-repetition` exécute ce contrôle en premier. `fws-images copier recette` refuse le dossier d'images de la production et ne lit plus `app-env`.

**Deux lectures de la production sont nécessaires et décrites ici pour validation** : (1) l'export de l'étape 3 (via `fws-recette-charger`, existant, inchangé) et (2) la lecture de la liste des tâches pg_cron de Supabase (étape 2) utilisent `DATABASE_URL` de `app-env` pour joindre Supabase **en transaction en lecture seule** ; aucune écriture, aucun conteneur, réseau ou dossier de la production n'est visé.

## Ce que la répétition ne prouve pas pour la vraie nuit

| Non prouvé | Pourquoi |
|---|---|
| Le volume | la recette est une copie anonymisée : volumes proches, mais l'export de l'étape 3 dépend du réseau réel entre Supabase et le serveur |
| Cloudflare | aucun passage par Cloudflare (le site de la recette est servi en interne) : certificat d'origine, cache, mode maintenance public non essayés |
| Supabase en écriture | rien n'est écrit chez Supabase : la désactivation réelle des tâches pg_cron (étape 2) et sa réactivation au retour ne sont pas rejouées |
| Le compte administrateur | étape 10 ignorée (action de Kamel, double authentification) |
| Les images depuis Supabase | copiées seulement si `recette-supabase-cle` est posée ; sinon seul le disque de la recette est vérifié |
| Les minuteries et les tâches internes du serveur | `fws-taches activer` n'est pas appelé (il déclencherait le pipeline) ; le déclenchement GitHub (05:07 UTC) n'est pas rejoué |
| `db-backup` (GitHub) | désactivation non rejouée ; la sauvegarde restaurée est celle de la base de recette |
| La maintenance publique | `fws-maintenance on` n'est pas appelé (il coupe le site public de la production) |
| `/api/sante` de la production | la base « serveur » y est reconnue par 172.30.21.x ; en recette l'état est lu dans `recette-env` |
| Alertes Discord du retour automatique | non envoyées en recette |
| `fws-recette-charger` en CI | il lit Supabase : en CI, l'export est simulé et la restauration passe par `fws-base-restaurer recette --remplacer` |
