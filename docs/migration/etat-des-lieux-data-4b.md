# DATA-4b — État des lieux des dépendances à Supabase (C0)

Lecture seule, établi le 20/12/2026 à partir de `ecarts-portabilite.md` (REC-1), du dépôt et de la production (comptages uniquement).
Principe du lot : tout est préparé et **inactif** ; la production reste sur Supabase jusqu'à la BASCULE (27 au 28/12/2026).

| Dépendance | Constat | Traité dans DATA-4b | À la BASCULE | Après |
|---|---|---|---|---|
| Stockage `deals-images` (Supabase) | 7 701 images référencées par un deal (263 Mo), 10 294 objets au total (268 Mo), 0 référence sans objet | module d'accès unique `STOCKAGE_IMAGES` (supabase par défaut, disque), outil `fws-images copier`, sauvegarde chiffrée | copie finale, `STOCKAGE_IMAGES=disque` | purge des 2 593 objets non référencés côté Supabase (hors DATA-4b) |
| Extension `http` et appels sortants | 3 fonctions (`declencher_workflow`, `verifier_declenchements`, `envoyer_resume_hebdomadaire`) | retirées par `migrations-serveur/0001` ; calculs rendus en données | — | — |
| Vault | secrets du webhook Discord et du jeton GitHub | retiré ; secrets `discord-alerte` et `github-dispatch` du serveur | créer les deux secrets (valeurs fournies par Kamel) | — |
| pg_cron | 10 tâches Supabase | 6 tâches internes (4 vagues, indicateurs, rétention des relevés), mêmes heures UTC, plantées seulement à l'activation | désactiver pg_cron Supabase puis `fws-taches activer --supabase-desactive` | — |
| Déclenchement du pipeline 05:07 UTC, contrôle 06:00 (06:45 UTC depuis OFFRES-1), résumé du lundi | faits par la base (http) | minuteries systemd `fws-taches-*`, installées, non activées | activation | — |
| `db-backup.yml` (dump Supabase par GitHub) | déclenché par pg_cron Supabase | retiré du contrôle du jour ; remplacé par `fws-sauvegarde` (DATA-4a) | workflow désactivé avec pg_cron Supabase | suppression du workflow |
| `purge-images.yml`, `purge-lignes.yml` | tournent sur GitHub avec `DATABASE_URL` et le stockage Supabase | module de stockage utilisé ; mode à blanc par défaut inchangé | **à déplacer sur le serveur** (la base du serveur n'est pas joignable depuis GitHub) | — |
| `apps/pipeline/images.mjs` (envoi direct, mode « base ») | écrit dans Supabase Storage | inchangé (mode « api » passe par l'API d'ingestion et le module) | disparaît avec le mode « base » | suppression |
| Authentification | comptes Supabase Auth non migrés | décidé par l'amendement 58 | compte administrateur recréé, double authentification | — |
| Schémas Supabase (`auth`, `storage`, `realtime`…) | non exportés | sans objet | sans objet | — |
| Disjoncteur (amendement 56) | compte les deals | surveillance de l'espace (`fws-taches espace`), inactive, seuils proposés non validés | activation | validation des seuils |

## Seuils proposés (à valider par Kamel)

Disque 80 % (attention) et 90 % (anomalie) ; base 15 Go et 20 Go ; images 15 Go et 20 Go. Alerte infra au plus une par jour. Réglables dans `/etc/fidwastafid/espace.conf`.

## Jeton GitHub (non créé)

Nom proposé : `fws-serveur-dispatch`. Jeton à grain fin, dépôt `Flakpak/fidwastafid` seul, permission **Actions : lecture et écriture** seule (déclenche `pipeline-quotidien.yml`). Secret serveur `github-dispatch`.

## Questions ouvertes

- Le message d'écart du pipeline garde le texte « pg_cron » (mot pour mot) alors que le déclenchement vient du serveur : texte à valider.
- `purge-images.yml` et `purge-lignes.yml` : où les faire tourner après la BASCULE.
