# Bascule des données — ordre des actions (nuit du 27 au 28/12/2026)

Répétition générale : 26/12/2026 avec le script unique `ops/vps/ci/bascule-essai-complet.sh` (même enchaînement que ci-dessous, sur machine jetable en CI) puis sur la recette par `sudo fws-appliquer --repetition` (REPET-1 : mêmes étapes sur la recette, chronométrées, avec retour arrière et rapport comparant les durées mesurées aux estimations ci-dessous ; étapes substituées, ignorées et limites : [repetition-recette.md](repetition-recette.md)). Aucune étape, fusion ou déploiement entre 17:50–18:15 et 21:50–22:15 (heure de Paris). Les durées sont **estimées** sauf mention « mesurée ». Le run du pipeline du 28/12 à 05:07 UTC doit être déclenché **par le serveur**.

## Ce que deviennent les comptes, votes et commentaires (état de la production au 20/12/2026, lecture seule)

| Donnée | Volume | Après la bascule |
|---|---|---|
| `public.users` (profils) | 5 | migrés avec la base ; aucun compte d'authentification ne leur correspond |
| Comptes Supabase Auth (`auth.users`) | 6 | **non migrés** (amendement 58) : personne ne peut se reconnecter avec son ancien compte |
| `public.votes` | 16 | migrés, restent rattachés à leur profil ; plus modifiables par leur auteur tant qu'il n'a pas de compte |
| `public.commentaires` | 0 | rien à migrer |
| Compte administrateur | 1 | recréé sur le serveur avec double authentification (action de Kamel) |

## Avant la fenêtre (la veille)

| # | Action | Durée | Contrôle | Retour arrière |
|---|---|---|---|---|
| A0 | **À faire avant toute sauvegarde d'images** (donc avant A2, et avant l'activation de `fws-images-sauvegarde`) : mettre à jour `recuperer-base.sh` sur le NAS. Geste : copier `ops/nas/recuperer-base.sh` **et** `ops/nas/Dockerfile.base` (version de `main`) dans le dossier du NAS où se trouve `lancer-base.sh` (par défaut `/volume1/docker/fidwastafid-sauvegarde/`), en remplaçant les deux fichiers ; puis, dans DSM, Planificateur de tâches, sélectionner la tâche de `lancer-base.sh` et cliquer sur « Exécuter » (l'image `fidwastafid-base` se reconstruit d'elle-même). Sans cela, l'ancienne version refuse la première archive d'images du manifeste (« ligne inattendue dans le manifeste ») et la récupération de la nuit échoue | ≈ 5 min (estimée) | **Version installée = version du dépôt** : dans le dossier du NAS, `cat Dockerfile.base recuperer-base.sh \| sha256sum \| cut -c1-12` donne la même valeur que, sur le poste dans le dépôt, `git show origin/main:ops/nas/Dockerfile.base origin/main:ops/nas/recuperer-base.sh \| sha256sum \| cut -c1-12` (valeur au commit de cette étape : `c63aaabca433`, à recalculer si l'un des deux fichiers change avant la nuit) ; `docker images fidwastafid-base --format '{{.Tag}}'` sur le NAS affiche la même étiquette après l'exécution de la tâche ; `grep -c 'images/images-n' recuperer-base.sh` donne au moins 1 (l'ancienne version donne 0) | remettre les deux anciens fichiers et exécuter la tâche |
| A1 | Prérequis : DATA-4b fusionnée et déployée ; secrets `github-dispatch`, `discord-alerte`, `resend-api-key` posés ; `fws-verifier` sans échec | — | BILAN échecs=0 | — |
| A2 | Copie préparatoire des images, site en ligne : `fws-appliquer --images copier production --cles supabase` (lit les clés dans Supabase, lecture seule) | **701 s (≈ 11 min 41 s), mesurée le 21/12 sur le serveur : 7 992 images, 290 Mo** (l'estimation de ≈ 6 min, faite sur 500 images, était trop basse) | attendues = copiées ; manquantes et échecs vides | effacer le dossier d'images |

## Fenêtre de bascule

| # | Action | Durée | Contrôle après l'étape | Retour arrière |
|---|---|---|---|---|
| 1 | **Geler avant d'exporter** : `fws-maintenance on` ; `INGESTION_ACTIVE=off` (`fws-appliquer --variable`) | 5 min | page de maintenance servie ; `/api/sante` ingestion « off » | `fws-maintenance off`, `INGESTION_ACTIVE=on` |
| 2 | Désactiver **toutes** les tâches pg_cron de Supabase (liste notée avant, gardée pour le retour : noms, horaires, commandes) | 5 min | `select count(*) from cron.job where active` = 0 chez Supabase | réactiver la liste gardée |
| 3 | **Export final de Supabase** (schémas `public` et `analytique`), seulement après 1 et 2 : première partie de `fws-appliquer --donnees production --remplacer` (BASCULE-CHEMIN ; **code commun avec la répétition**, `fws-donnees-commun`). Refus (code 3) si le site n'est pas gelé. **Supabase en lecture seule PROUVÉE à chaque session** : `set session characteristics as transaction read only`, puis `show transaction_read_only` doit répondre `on`, arrêt sinon | 10 min | comptages de Supabase relevés dans la même opération | — |
| 4 | Suite de la même commande : **sauvegarde chiffrée de l'état courant**, base courante mise de côté, base neuve préparée, **restauration de l'export** (`pg_restore`, **erreurs classées** : seules les erreurs « attendues », dont `schema "public" already exists`, sont admises, toute autre arrête l'étape et remet la base d'avant en service), **comptages de toutes les tables égaux à Supabase (0 écart)**, propriété, rôles, droits et migrations du serveur rejouées automatiquement (`fws-base demarrer`), tâches internes reposées si elles étaient actives, **séquences remises au niveau max(colonne) puis contrôlées**, rôles `fws_*` et tâches pg_cron contrôlés intacts, base de côté supprimée. **Aucune anonymisation** : toutes les tables sont copiées, `ingestion_depots` et `ingestion_nonces` comprises. (L'ancien chemin `fws-base-restaurer production --remplacer`, qui lit une archive de sauvegarde du serveur, reste l'outil de restauration d'une sauvegarde du serveur ; il n'est plus celui de la bascule.) | 20 min | lignes `COMPTAGE` sans écart, lignes `SEQUENCE` toutes `OK`, `DONNEES\|résultat\|ok` ; schéma `vault` absent ; 0 tâche pg_cron | base d'avant remise en service automatiquement en cas d'échec ; production Supabase intacte |
| 5 | Rattrapage des images pendant la maintenance : `--images copier production --cles supabase`, puis `--cles serveur --verifier` | **8 min (≈ 7 min 33 s, mesurée le 21/12 en répétition : chaque clé de 7 992 images est revérifiée même sans changement)** | 0 manquante, 0 échec | idem A2 |
| 6 | Jeton d'ingestion actif dans la **nouvelle** base (`fws-appliquer --ingestion jeton production <nom>`) ; clé de signature présente dans `app-env` | 5 min | `fws-bascule preparer` : jeton ok | — |
| 7 | **Workflow `db-backup` désactivé** (GitHub) ; sauvegarde du serveur prise (`fws-sauvegarde dump`) puis **restaurée en base jetable** (`fws-base-restaurer essai`) | 15 min | restauration d'essai réussie | réactiver `db-backup` |
| 8 | `fws-appliquer --bascule preparer` : vérifie tout, **n'écrit rien** | 2 min | résultat ok | corriger puis relancer |
| 9 | `fws-appliquer --bascule serveur` : en une opération `DATABASE_URL` (rôle `fws_web`), `INGESTION_DATABASE_URL` (rôle `fws_ingestion`), `AUTH_MODE=local` avec ses secrets et l'envoi d'e-mails, `STOCKAGE_IMAGES=disque` ; copie root 0600 de l'état précédent ; contrôle `/api/sante` | 5 min | `/api/sante` : `base_utilisee` serveur, `auth_mode` local, `stockage_images` disque | **retour automatique** si le site ne répond pas comme attendu ; `--bascule supabase` ensuite |
| 10 | Compte administrateur recréé avec double authentification : inscription et confirmation de l'adresse, puis `fws-appliquer --admin production <email>` (secours : `--admin-totp-reinit <email> production`) | 10 min | connexion admin réussie | — |
| 11 | Essai signé sur l'API d'ingestion : `fws-appliquer --ingestion essai-production` (`INGESTION_ACTIVE=on` le temps de l'essai, maintenance maintenue) puis **preuve** : la ligne écrite est dans la base du serveur et pas chez Supabase | 10 min | HTTP 200 ; `select` sur la base du serveur trouve la ligne ; rien chez Supabase | `--bascule supabase` |
| 12 | `fws-taches activer --supabase-desactive` (6 tâches pg_cron, 8 minuteries) ; `fws-verifier`. **Suppose le script du NAS à jour** : `fws-taches activer` arme la sauvegarde des images, dont les archives `images/images-n0-…` et `images/images-n1-…` entrent dans le manifeste ; l'ancien `recuperer-base.sh` rejetterait tout le manifeste et plus aucune sauvegarde ne serait récupérée. Installer et contrôler le `recuperer-base.sh` de ce dépôt sur le NAS **avant** cette étape | 5 min | 6 tâches actives ; aucune anomalie dans `fws-sante` | `fws-taches desactiver`, puis `--bascule supabase` |
| 13 | Parcours de contrôle (accueil, `/ar`, une fiche, une page rayon avec photos) | 10 min | pages 200, photos affichées depuis le disque | `--bascule supabase` |
| 14 | **RÉOUVERTURE** : `fws-appliquer --bascule rouvrir` (lève la maintenance), puis `INGESTION_ACTIVE=on` | 5 min | site 200 ; essai signé 200 | **point de non-retour** |

Durée de la fenêtre (estimée) : environ 2 h 10, dont environ 1 h 40 de maintenance.

## Point de non-retour et retour arrière

| Moment | Retour possible | Comment |
|---|---|---|
| Avant l'étape 14 (site en maintenance, aucune écriture de visiteur) | Oui, libre | `fws-appliquer --bascule supabase` : app-env précédent réinstallé depuis la copie root 0600, web recréé, `/api/sante` contrôlé ; réactiver la liste des tâches pg_cron de Supabase gardée à l'étape 2 et `db-backup` |
| À partir de l'étape 14 (**réouverture aux écritures**) | Non | `--bascule supabase` est **refusé** dès qu'une écriture a eu lieu sur le serveur depuis la réouverture ; il n'est accepté qu'avec `--perte-des-ecritures-du-serveur`, qui nomme la perte. Sinon on corrige **en avant** (restauration depuis la dernière sauvegarde) |

Le point de non-retour n'est donc **pas** l'arrêt de pg_cron : c'est la réouverture du site aux écritures. Supabase reste intact 30 jours.

## Ce que fera Kamel lui-même

| Action | Durée (estimée) |
|---|---|
| Créer le jeton GitHub à grain fin `fws-serveur-dispatch` (dépôt Flakpak/fidwastafid, Actions lecture/écriture) et le poser (`fws-appliquer --secret github-dispatch`) | 10 min |
| Créer le webhook Discord `discord-alerte` et le poser | 5 min |
| Créer le compte administrateur avec double authentification (étape 10) | 10 min |

## Premiers contrôles

| Quand | Quoi |
|---|---|
| 28/12 05:07 UTC | pipeline quotidien déclenché **par le serveur** (HTTP 204 journalisé par `fws-taches pipeline`) |
| 28/12 06:00 UTC | contrôle du jour reçu sur Discord |
| Dimanche suivant 04:00 et 04:30 UTC | rapports à blanc des purges (rien n'est supprimé : aucune suppression armée) |
