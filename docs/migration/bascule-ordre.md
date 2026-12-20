# Bascule des données — ordre des actions (nuit du 27 au 28/12/2026)

Répétition générale : 26/12/2026 sur la recette. Durée estimée de la fenêtre : 2 h 30 (site en maintenance environ 1 h 15). Hors des plages interdites (17:50–18:15 et 21:50–22:15 heure de Paris) pour toute fusion ou déploiement.

| # | Action | Durée | Contrôle après l'étape | Retour arrière |
|---|---|---|---|---|
| 0 | Prérequis : DATA-4b fusionnée et déployée ; sauvegarde Supabase du jour présente ; secrets `github-dispatch` et `discord-alerte` posés ; `fws-verifier` sans échec | — | BILAN échecs=0 | — |
| 1 | `fws-images copier production` (copie préparatoire, site en ligne) | 5 min | attendues = copiées + présentes ; manquantes vides | effacer le dossier d'images |
| 2 | Maintenance du site ; pipeline suspendu (`INGESTION_ACTIVE=off`) | 5 min | page de maintenance servie | retirer la maintenance |
| 3 | Export final de la production Supabase (`public`, `analytique`) | 10 min | comptages tables relevés | — |
| 4 | Restauration dans la base du serveur (`fws-base-restaurer`), migrations serveur rejouées | 20 min | comptages égaux à l'export ; schéma `vault` absent ; 0 tâche pg_cron | base du serveur vidée, production Supabase intacte |
| 5 | `fws-images copier production` (rattrapage final) puis `--verifier` | 5 min | 0 manquante, empreintes relues | idem 1 |
| 6 | Recréation du compte administrateur avec double authentification | 10 min | connexion admin réussie | — |
| 7 | Bascule des variables du site : `DATABASE_URL` serveur, `STOCKAGE_IMAGES=disque`, redémarrage | 10 min | accueil, `/ar`, une fiche, une page rayon avec photos, `/api/sante` | variables précédentes, redémarrage |
| 8 | **Point de non-retour** : pg_cron Supabase désactivé puis `fws-taches activer --supabase-desactive` | 10 min | 6 tâches pg_cron, 5 minuteries actives, `fws-verifier` sans échec | avant cette étape seulement |
| 9 | Fin de la maintenance ; `INGESTION_ACTIVE=on` | 5 min | essai signé 200 ; site 200 | — |
| 10 | Premier contrôle à 05:07 UTC puis 06:00 UTC | — | pipeline déclenché (204), contrôle Discord reçu | `fws-taches desactiver`, rétablir pg_cron Supabase tant que l'étape 8 n'a pas supprimé ses données |

Retour arrière après l'étape 8 : les écritures faites depuis la bascule n'existent que sur le serveur ; on ne revient pas, on corrige en avant (restauration `fws-base-restaurer` depuis la dernière sauvegarde). Supabase reste intact 30 jours.
