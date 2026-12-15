# Écarts de portabilité Supabase → PostgreSQL autonome (entrée du lot DATA-4)

Établi au lot REC-1 (15/12/2026) : restauration de la production (schémas `public` et `analytique`) dans la base de recette, PostgreSQL 17.12 + pg_cron, sans extension ni schéma propres à Supabase. Journal complet conservé sur le serveur (`/var/lib/fidwastafid/recette/restauration-*.log`, root) ; détail affiché par `fws-appliquer --recette-charger` (lignes `ERREUR|…`).

## 1. Erreurs de restauration, par catégorie

| Essai | Rôle absent | Extension (http, pg_net, Vault, pg_cron) | Schéma absent | Fonction ou type absent | Autre | Total |
|---|---|---|---|---|---|---|
| 1 (base préparée sans `lecture_analytique` et avec `unaccent` dans `extensions`) | 4 | 0 | 0 | 0 | 4 | 8 |
| 2 et suivants (après correction de la préparation) | 0 | 0 | 0 | 0 | 1 | 1 |

| Erreur | Cause | Traitement | Pour DATA-4 |
|---|---|---|---|
| 4 politiques RLS du schéma `analytique` : rôle `lecture_analytique` absent | rôle propre à la base de production, référencé par les politiques | rôle créé sans connexion dans la préparation de la recette | créer le rôle (sans connexion) dans les migrations de la base autonome |
| 4 erreurs « autre » : restauration de `public.produits` (0 ligne restaurée) | la colonne générée `recherche` appelle `analytique.sans_accents`, qui référence `public.unaccent` : en production l'extension `unaccent` est installée dans le schéma `public` (pas `extensions`) ; le détail des quatre messages n'a pas été journalisé au premier essai | `unaccent` créée dans `public` dans la préparation ; résultat : `produits` = 15 785 lignes, comme en production | installer `unaccent` dans `public` (ou requalifier `sans_accents`) dans les migrations |
| 1 erreur « autre » : `schema "public" already exists` | l'export crée le schéma `public`, déjà présent dans toute base PostgreSQL | sans effet, attendue | ignorer (ou exporter sans cette instruction) |

## 2. Dépendances à Supabase sans erreur de restauration (corps de fonctions non validés à la création)

| Catégorie | Objet | Constat | Pour DATA-4 |
|---|---|---|---|
| Extension `http` (schéma `http_prive`, 28 fonctions) | `public.declencher_workflow`, `public.verifier_declenchements`, `analytique.envoyer_resume_hebdomadaire` | corps PL/pgSQL qui appellent `http_prive` : la restauration réussit, l'exécution échouerait | supprimer l'extension et les trois appels ; les fonctions de calcul sont gardées et renvoient des données (conception §7) |
| Vault (`supabase_vault`, schéma `vault`) | mêmes trois fonctions (lecture de secrets) | idem | supprimer ; secrets lus par les tâches du serveur |
| pg_net | aucune fonction de `public` ni `analytique` | aucune dépendance | — |
| pg_cron (schéma `cron`) | 10 tâches en production (db-backup, déclenchement du pipeline, indicateurs, 4 vagues de publication, résumé hebdomadaire, rétention des relevés, vérification des déclenchements) | les tâches ne sont pas dans les schémas exportés : la recette n'en a aucune (aucune active) | recréer seulement les tâches internes (`publier_vague`, `analytique.travaux_quotidiens`, `retention_releves`) ; les déclenchements externes passent aux minuteries du serveur |
| Schémas Supabase non exportés | `auth`, `storage`, `realtime`, `graphql`, `graphql_public`, `vault`, `pgbouncer`, `supabase_migrations` | la recette a un schéma `auth` minimal (`auth.uid()` renvoie NULL) | DATA-2 remplace l'authentification ; `storage` remplacé par les images sur disque (conception §8) |
| Rôles Supabase | `anon`, `authenticated`, `service_role`, `lecture_analytique` | créés sans connexion pour que les politiques RLS se chargent | rôles propres selon conception §4 |
| RLS | `fws_web_recette` et `fws_lecture_recette` ont `BYPASSRLS` (comme le rôle de connexion de production) | sans cela, les politiques (rôles Supabase) masqueraient toutes les lignes | décider en DATA-4 : politiques ou droits par table |

## 3. Comptages par table, recette contre production

Mesurés au dernier chargement (production lue juste après l'export) : écarts nuls hors tables vidées volontairement.

| Table | Production | Recette | Statut |
|---|---|---|---|
| public.deals | 6 609 | 6 609 | identique |
| public.produits | 15 785 | 15 785 | identique |
| public.releves_prix | 91 289 | 91 289 | identique |
| public.pipeline_ecartes | 12 663 | 12 663 | identique |
| public.pipeline_runs | 975 | 975 | identique |
| public.memoire_curation | 2 181 | 2 181 | identique |
| public.verifications_liens | 1 897 | 1 897 | identique |
| public.diffusions | 441 | 441 | identique |
| public.users, votes, commentaires | 5, 14, 0 | 5, 14, 0 | identiques (pseudos anonymisés) |
| analytique.stats_prix_produits | 15 785 | 15 785 | identique |
| autres tables (10) | — | — | identiques (liste complète : sortie `COMPTAGE|…` du chargeur) |
| public.admins | 1 | 0 | vidée volontairement |
| public.journal_audit | 9 450 | 0 | vidée volontairement |
| public.rate_limits | 19 | 0 | vidée volontairement |
| public.declenchements | 30 | 0 | vidée volontairement |

## 4. Pages principales, recette contre production

Comparaison du code HTTP et du texte (balises, scripts, styles retirés), `fws-verifier --recette-pages`.

| Page | Production | Recette | Résultat |
|---|---|---|---|
| `/` | 200 | 200 | identique |
| fiche d'un deal publié | 200 (après 308 vers l'adresse canonique) | 200 | identique |
| fiche d'un deal expiré | 200 (après 308) | 200 | identique |
| `/enseigne/marjane` | 200 | 200 | identique |
| `/categorie/maison` | 200 | 200 | identique |
| `/concept` | 200 | 200 | identique |
| `/connexion`, `/inscription` | 200 | 200 | identiques (l'état d'erreur n'apparaît qu'à l'envoi : aucune clé Supabase en recette) |
| `/sitemap.xml`, `/robots.txt` | 200 | 200 | contenu différent, attendu : les adresses du site sont celles de la recette |
| `/img/deals/<id>` | 200 | 404 | écart attendu : le stockage Supabase n'a pas d'URL publique (400), aucune clé en recette |
