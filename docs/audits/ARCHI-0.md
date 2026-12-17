# ARCHI-0 — Audit de la structure du dépôt, structure cible, plans du DAT et du DEX

- Date : 07/12/2026. Lecture seule. Aucun fichier déplacé, renommé ni supprimé ; aucune écriture en base.
- Base de l'audit : `origin/main` au commit `684e10e` (fusion de #272, BOT-1a). Les PR #268 (SEUIL-1) et #271 (BOT-1b) ne sont pas incluses.
- Base Supabase lue en lecture seule (projet `fidwastafid-prod`, Postgres 17.6.1.141) : `cron.job`, `pg_tables`, `pg_proc`, `vault.secrets` (noms seulement), `public.schema_migrations`, conseils de sécurité Supabase.
- Aucun secret n'est recopié ici : seuls des **noms** de variables et de secrets apparaissent.
- Gravité : **B** = bloquant pour une reprise par un tiers ; **I** = important ; **C** = confort.

---

## Phase 1 — Inventaire (faits)

### 1.1 Arborescence (profondeur 3) et rôle

Commande : `find . -maxdepth 3 -type d` (sans `.git`, `node_modules`, `.next`) ; `git ls-files | wc -l` → 458 fichiers suivis.

| Dossier | Rôle constaté | Preuve |
|---|---|---|
| `.claude/` | Réglages Claude Code (`settings.json`, `launch.json`) et skill de projet `fidwastafid-regles` | `git ls-files .claude` |
| `.github/workflows/` | 9 workflows (CI, pipeline, sauvegarde, purges, réexamen, inventaire Bringo, essai SRC-HT, suivi périmé) | `ls .github/workflows` |
| `.github/actions/alerte-issue/` | Action composite : issue GitHub + message Discord en cas d'échec | `action.yml`, `alerte-discord.mjs` |
| `.github/scripts/` | `verrou-quotidien.mjs` (un seul run par jour) | `db-backup.yml:82` |
| `apps/web/` | Site Next.js 15 (App Router) : pages publiques, admin, API `/api/v1`, sitemaps, `/robot`, répertoire de clés Web Bot Auth | `apps/web/src/app/*`, 183 fichiers dans `src/` |
| `apps/web/content/` | Contenus statiques (`hubs.ts`) | `git ls-files` |
| `apps/web/scripts/` | Génération du favicon et d'`openapi.json` | `generate-*.ts` |
| `apps/web/tests/` | Tests unitaires, composants, intégration | `apps/web/package.json` (`test`, `test:integration`) |
| `apps/pipeline/` | Pipeline de collecte en `.mjs` : 11 scrapers, insertion, images, expiration, publication, purges, signalements | `apps/pipeline/package.json` |
| `apps/pipeline/_lib/` | Règles partagées du pipeline (plafond, exclusion, vagues, prix barré gonflé…) | 27 fichiers |
| `apps/pipeline/tests/` | Tests `.mjs` + fixtures Biougnach | 35 fichiers |
| `packages/auth/` | Résolution d'utilisateur, gardes, client Supabase, jetons | `packages/auth/src/*` |
| `packages/db/` | Client Postgres, migrations SQL (46 fichiers), `migrate`, `seed`, contrôles `check-migrations-rls` et `check-migrations-sync` | `packages/db/package.json` |
| `packages/schemas/` | Schémas zod partagés (deal, enseigne, vote, contenu exclu…) | `packages/schemas/src/*` |
| `docs/` | Contrat, suivi, incidents, runbooks, idées, plan, spikes, maquettes | 13 `.md` à la racine de `docs/`, `docs/audits/` (1 rapport fusionné : `SRC-HT-0.md`), `docs/runbooks/` (1 fichier), `docs/maquettes/` (4 HTML) |
| `scripts/audit/` | Scripts d'audits ponctuels (`client.ts`, `croisement.ts`, `robots-sites.ts`, `src-ht-0.ts`, `turbo-stream.ts`, `biou-1/`) | `git ls-files scripts` |
| `public/` (racine) | `favicon.svg`, `icons.svg` : référencés nulle part | `git grep 'icons.svg\|favicon.svg'` → aucun résultat |

### 1.2 Outils et versions

| Élément | Valeur | Preuve |
|---|---|---|
| Gestionnaire de paquets | pnpm 11.11.0, espace de travail `apps/*`, `packages/*` | `package.json` (`packageManager`), `pnpm-workspace.yaml` |
| Orchestrateur monorepo | Aucun (ni Turborepo ni Nx) : `pnpm -r --if-present` | `package.json` (`test`, `typecheck`) |
| Node | 22 dans tous les workflows ; aucune version fixée localement | `node-version: 22` (9 occurrences), `.nvmrc` absent, pas de champ `engines` |
| Python | Aucun dans `main` ; présent uniquement dans des audits non fusionnés (`scripts/audit/p0/banc.py`, PR #262 ; `p0b.py`, PR #269) | `gh pr view 262/269 --json files` |
| Postgres | 17.6.1.141 en production, même image en CI et en local ; `postgres:17` pour le test de restauration | `list_projects`, `ci.yml:151`, `docker-compose.yml:5`, `db-backup.yml:100` |
| Next / React / zod | `next ^15.5.22`, `react ^19.2.8`, `zod ^3.23.8` | `apps/web/package.json` |
| Pipeline | `cheerio`, `playwright`, `sharp`, `robots-parser 3.1.2`, `pg`, exécuté par `tsx` | `apps/pipeline/package.json` |

Dépendances entre paquets (champ `workspace:*`) :

```
apps/web       → @fidwastafid/auth, @fidwastafid/db, @fidwastafid/schemas
apps/pipeline  → @fidwastafid/schemas
packages/auth  → @fidwastafid/db, @fidwastafid/schemas
packages/db    → @fidwastafid/schemas
packages/schemas → (aucun)
```

Aucune dépendance circulaire entre paquets. Le pipeline n'utilise pas `@fidwastafid/db` : il ouvre ses propres connexions `pg` (`import pg from "pg"` dans les scripts, ex. `corriger-liens-carrefour.mjs`).

### 1.3 Code mort ou orphelin

| Élément | Constat | Preuve | Avenir proposé |
|---|---|---|---|
| `README.md` racine | Gabarit « React + Vite », sans rapport avec le projet | `README.md` lignes 1-16 | Réécrire (STRUCT-1) |
| `public/favicon.svg`, `public/icons.svg` (racine) | Vestiges Vite, référencés nulle part | `git grep` sans résultat | Supprimer (STRUCT-1) |
| `apps/pipeline/corriger-liens-carrefour.mjs` | Correctif ponctuel du 01/12/2026, ni script npm ni workflow | en-tête du fichier ; recherche des noms de base | Archiver dans `scripts/ponctuels/` |
| `apps/pipeline/recategoriser-aswakassalam.mjs` | Ni script npm ni workflow | idem | Archiver |
| `apps/pipeline/verifier-purge-storage.mjs` | Ni script npm ni workflow | idem | Archiver ou supprimer après lecture |
| `apps/pipeline/extract-catalogue.mjs` | Appel payant à l'API Anthropic ; non automatisé | `extract-catalogue.mjs:21,80` ; `pipeline-quotidien.yml:20` | Archiver ; contraire à la règle zéro frais s'il était lancé |
| `apps/pipeline/reprise-produits.mjs`, `rattrapage-descriptions.mjs`, `recategoriser-autre.mjs`, `discover-site.mjs` | Scripts npm présents, appelés par aucun workflow | `grep` dans `.github/workflows` | Classer en « outils ponctuels » |
| `.github/workflows/src-ht-essai.yml` | Essai, uniquement `workflow_dispatch` | `src-ht-essai.yml:13-14` | Supprimer une fois SRC-HT clos |
| Migration `0025` | Numéro manquant dans la suite | `ls packages/db/migrations` (0024 → 0026) | Documenter le trou dans le DAT ; ne pas renuméroter |
| Branches distantes | 118 branches ; toutes ont une PR ; 47 déjà fusionnées et non supprimées | `git branch -r` comparé à `gh pr list --state all` ; `git branch -r --merged origin/main` | Activer « supprimer la branche après fusion » ; purger les 47 |
| Dependabot #159, #168, #170, #172, #175, #177-#181, #185 | Ouvertes depuis le 16/08 au 03/11/2026 ; #170 et #185 se recouvrent (next) | `gh pr list` | Fermer #170 (remplacée par #185) ; lot DEPS-1 pour regrouper les autres |
| #155 (scraper lemobilier.ma, 15/08/2026) | CI verte, jamais fusionnée, touche `pipeline-quotidien.yml` | `gh pr checks 155` | Fermer ; repasser par la skill fidwastafid-nouvelle-source si la source reste voulue |
| Audits #260, #262, #267, #269, #270, #274 | Marqués « ne pas fusionner » ; `quality` rouge sur #260, #262, #269, #270, #274 | `gh pr checks` | Rapatrier seulement les rapports `.md` dans `docs/audits/<date>-<code>/`, scripts en annexe hors lint ; fermer les PR |

### 1.4 Configuration et secrets (noms seulement)

**Fichier d'exemple** : aucun `.env.example` (`git ls-files | grep -i env` → rien).

Variables lues par le code (`git grep process.env`), par fréquence :
`DATABASE_URL` (61), `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `TELEGRAM_CHAT_ID`, `TELEGRAM_CHAT_ID_TEST`, `TELEGRAM_BOT_TOKEN`, `DISCORD_WEBHOOK_URL`, `DISCORD_WEBHOOK_URL_TEST`, `DISCORD_ALERTE_WEBHOOK`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_SITE_URL`, `REVALIDATE_TOKEN`, `VERCEL_ENV`, `SOURCES_ATTENDUES`, `INVENTAIRE_JSON`, `PURGE_IMAGES_DELAI_JOURS`, `PURGE_LIGNES_DELAI_JOURS`, `PURGE_IMAGES_ACTIF`, `PURGE_LIGNES_ACTIF`, `RECATEGORISER_AUTRE_ACTIF`, `RECATEGORISER_ASWAKASSALAM_ACTIF`, `AUTO_PUBLICATION`, `SEED_ADMIN_USER_ID`, `SEED_ADMIN_PUBLIC_ID`, `SEED_ADMIN_PSEUDO`, `CI_MIGRATIONS_CHECK_URL`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `AUDIT_ETAT`, `FORCER`, plus les variables GitHub (`GITHUB_*`, `RUNNER_TEMP`, `CI`, `NODE_ENV`).

Secrets GitHub référencés (`grep -o 'secrets\.[A-Z_]*' .github`) :
`DISCORD_ALERTE_WEBHOOK` (18 usages), `SUPABASE_DB_URL` (4), `SUPABASE_URL` (3), `SUPABASE_SECRET_KEY` (3), `SUPABASE_PUBLISHABLE_KEY`, `REVALIDATE_TOKEN`, `ANTHROPIC_API_KEY`, `CI_MIGRATIONS_CHECK_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `TEST_USER_EMAIL`, `TEST_USER_PASSWORD`. Variable de dépôt : `vars.AUTO_PUBLICATION`.

Secrets Vault (base) : `github_dispatch_token`, `discord_alerte_webhook` (`select name from vault.secrets`).

Variables Vercel : non lisibles depuis le dépôt ; celles du site (Telegram, Turnstile, Discord, `REVALIDATE_TOKEN`, Supabase) ne sont décrites nulle part en un seul endroit.

Échéances connues :

| Échéance | Date | Preuve |
|---|---|---|
| Jeton `github_dispatch_token` (fine-grained, Actions RW) | expire le 30/11/2027, à renouveler avant le 01/11/2027 | `docs/SUIVI.md:305` |
| Signature du répertoire de clés Web Bot Auth | `"expires": "2027-12-06T13:38:24.000Z"` | `apps/web/src/app/.well-known/http-message-signatures-directory/repertoire.json:13` |
| Artefacts de sauvegarde GitHub | rétention 30 jours | `db-backup.yml` (en-tête, point 4) |

### 1.5 Exploitation existante

**Tâches pg_cron** (`select jobname, schedule, command from cron.job`, heures UTC, toutes actives ; 0 échec sur 7 jours) :

| Nom | Horaire | Cible |
|---|---|---|
| `fws-retention-releves` | `17 2 1 * *` | `public.retention_releves()` |
| `fws-declencher-db-backup` | `7 3 * * *` | `public.declencher_workflow('db-backup.yml')` |
| `fws-declencher-pipeline` | `7 5 * * *` | `public.declencher_workflow('pipeline-quotidien.yml')` |
| `fws-verifier-declenchements` | `0 6 * * *` | `public.verifier_declenchements()` |
| `fws-indicateurs` | `30 6 * * *` | `analytique.travaux_quotidiens()` |
| `fws-resume-hebdo` | `17 7 * * 1` | `analytique.envoyer_resume_hebdomadaire()` |
| `fws-publier-vague-08/12/17/21` | `0 8`, `0 12`, `0 17`, `0 21` chaque jour | `public.publier_vague()` |

**Workflows et déclencheurs** :

| Workflow | Déclencheurs | Rôle |
|---|---|---|
| `ci.yml` | push, pull_request, cron `20 4 * * *`, manuel | lint, typecheck, tests, RLS des migrations, openapi, docker, intégration, synchro migrations |
| `pipeline-quotidien.yml` | `workflow_dispatch` seul (lancé par pg_cron) | verrou, scrapers, insertion, publication, alertes |
| `db-backup.yml` | cron `7 10 * * *` (secours) + `workflow_dispatch` (pg_cron 03:07) | pg_dump, restauration d'essai, artefact + R2 |
| `purge-images.yml` | cron `0 4 * * 0` (à blanc) + manuel (actif) | purge Storage |
| `purge-lignes.yml` | cron `30 4 * * 0` (à blanc) + manuel (actif) | suppression douce |
| `sources-retirees-reexamen.yml` | cron `0 6 * * 0` | réexamen des sources retirées |
| `bringo-inventaire.yml` | cron `0 9 * * 0` | inventaire des rayons Bringo |
| `suivi-perime.yml` | cron `0 8 * * 1` | alerte si `docs/SUIVI.md` n'a pas suivi les fusions |
| `src-ht-essai.yml` | manuel | essai |

**Alertes** : action `.github/actions/alerte-issue` (issue + Discord `DISCORD_ALERTE_WEBHOOK`) ; `verifier_declenchements()` en base ; résumé hebdomadaire Discord par `analytique.envoyer_resume_hebdomadaire()`.

**Sauvegarde et restauration** : `db-backup.yml` dumpe, vérifie le marqueur de fin, **restaure dans un Postgres jetable et échoue si les données ne reviennent pas**, stocke en artefact (30 j) et sur R2 si les secrets R2 existent. Procédure manuelle : `docs/RUNBOOK-restauration.md` (scénarios A et B). Aucune trace dans le dépôt d'un exercice de restauration complète vers un nouveau projet Supabase (scénario A).

**Verrous de run** : `.github/scripts/verrou-quotidien.mjs`, `apps/pipeline/verrou-pipeline.mjs` ; `concurrency:` dans les workflows ; table `public.declenchements`. Incident lié : `docs/INCIDENTS.md:13` (03/12/2026, pipeline exécuté deux fois).

**Indicateurs** : schéma `analytique` (`indicateurs_quotidiens`, `reperes`, `runs_doublons`, `calendrier_evenements`) ; `public.pipeline_runs`, `public.runs_qualite`.

**Rétention** : `retention_releves()` mensuel ; purges hebdomadaires images et lignes (`PURGE_*_DELAI_JOURS`) ; artefacts 30 j ; `cron.job_run_details` : 49 lignes.

**État d'exploitation stocké dans le cache Actions** : `bringo-rayons.txt` restauré/sauvé par `actions/cache` (`bringo-inventaire.yml:42-60`), repli sur `bringo-categories.txt`.

**Procédures écrites** : `docs/INCIDENTS.md` (16 incidents, 19/07 → 03/12/2026), `docs/RUNBOOK-securite.md` (contrôle mensuel, RLS, rotation du mot de passe), `docs/RUNBOOK-restauration.md`, `docs/RUNBOOK-donnees.md`, `docs/MIGRATION-CLES-SUPABASE.md`, `docs/runbooks/emails-tadelakt.md`, `apps/pipeline/README.md`.

### 1.6 Qualité

| Sujet | Constat | Preuve |
|---|---|---|
| Lanceur de tests | Pas de lanceur commun : chaînes `tsx a && tsx b && …` (30 fichiers dans le pipeline, 9 dans le site) | `apps/pipeline/package.json` (`test`), `apps/web/package.json` (`test`) |
| Tests base | `test:db` du pipeline et `test:integration` du site, joués en CI contre `supabase/postgres` | `ci.yml:191-196` |
| Couverture | Aucune mesure | aucun outil de couverture dans les `package.json` |
| Typecheck | `tsc --noEmit` dans `web`, `auth`, `db`, `schemas` ; **aucun** typecheck du pipeline (`.mjs`) | `apps/pipeline/package.json` sans `typecheck` |
| Lint | ESLint 9 à plat, un bloc pour `apps/pipeline/**/*.mjs` ; `scripts/audit/**` lintés comme du TypeScript de production | `eslint.config.js` |
| Échec connu « quality » | `@typescript-eslint/no-explicit-any` dans `scripts/audit/p0/mesurer.ts` et `telecharger.ts` (PR #262, #274 et autres audits) | `gh run view --log-failed` sur `audit/p-gen-1` |
| Échec connu « schema-guard » sous Windows | `core.autocrlf=true`, aucun `.gitattributes` : les migrations sont extraites en CRLF sous Windows (`file 0001_init.sql` → « CRLF line terminators ») ; le test lit le texte SQL brut (`schema-guard.test.mjs:43`). Cause probable, non reproduite ici (aucune installation faite) | `git config core.autocrlf`, `file` |
| Contrôles CI | `quality`, `openapi-check`, `docker`, `integration`, `migrations-check` ; `main` vert le 07/12/2026 | `gh run list --branch main` |
| Nommage | Mélange : fichiers du pipeline en français kebab-case (`purger-images.mjs`), `_lib` en camelCase français (`lienCarrefour.mjs`), paquets en anglais (`client.ts`, `guards.ts`, `verify.ts`), routes du site en français | `git ls-files` |
| Commits | Conventional Commits, types anglais et sujets français : depuis le 01/11/2026, 55 `docs`, 34 `feat`, 26 `fix`, 10 `ci`, 6 `test`, 2 `chore`, 1 `perf` | `git log --since=2026-11-01` |
| Branches | Préfixes `feat/` (38), `docs/` (33), `fix/` (15), `audit/` (7), `ops/` (6), `chore/`, `ci/` ; exception `seuil-1` sans préfixe | `git branch -r` |
| Modèle de PR | Présent ; rappelle SUIVI, INCIDENTS et CONTRAT | `.github/pull_request_template.md` |

---

## Phase 2 — Écarts aux bonnes pratiques, par métier

Référentiel : conventions habituelles d'un monorepo (`apps/`, `packages/`, `scripts/`, `docs/`, `.github/`), README racine, CONTRIBUTING, CHANGELOG ou équivalent (ici `docs/SUIVI.md`), LICENSE ou mention de propriété, CODEOWNERS, modèles de PR et d'issues, `.env.example`, décisions d'architecture (ADR) ou équivalent.

### 2.1 Architecte logiciel

| # | Écart | Gravité | Preuve | Correction proposée |
|---|---|---|---|---|
| A1 | Aucun document d'architecture : le contrat décrit le domaine et l'API, pas les composants ni les flux | B | `docs/` ; sommaire de `CONTRAT-V1.md` (§1-§9) | DAT (phase 4) |
| A2 | Décisions non indexées : 131 mentions d'« amendement » dispersées dans les sections du contrat, sans table | B | `grep -ci amendement docs/CONTRAT-V1.md` → 131 ; aucun titre de niveau 2 « Amendements » | Index des décisions (phase 3.2) |
| A3 | Règle d'exclusion en double : `packages/schemas/src/contenuExclu.ts` se déclare « jumelle » de `public.contenu_exclu` (migrations 0040-0043, 0046) | I | `contenuExclu.ts:6` | Un seul côté fait foi (SQL), test de parité en CI |
| A4 | Le pipeline contourne `@fidwastafid/db` (connexions `pg` directes dans chaque script) | I | `apps/pipeline/package.json` (pas de dépendance db) ; `import pg` | Exposer un client commun dans `packages/db` (lot de comportement séparé) |
| A5 | Scripts ponctuels mêlés aux étapes du run dans `apps/pipeline/` (61 fichiers à plat) | I | `git ls-files apps/pipeline` | Séparer `etapes/`, `scrapers/`, `ponctuels/` (STRUCT-4) |
| A6 | Pipeline en `.mjs` non typé alors que le reste est TypeScript | C | absence de `typecheck` | `// @ts-check` + `checkJs` progressif |
| A7 | Règle SEUIL (exemple cité) | — | corrigée par SEUIL-1 (#268), hors de ce `main` | Vérifier après fusion que `remise.mjs` reste la seule source |

### 2.2 Développeur senior

| # | Écart | Gravité | Preuve | Correction proposée |
|---|---|---|---|---|
| D1 | README racine = gabarit Vite | B | `README.md` | README : but, schéma, démarrage, liens DAT/DEX/contrat |
| D2 | Aucun `.env.example` alors que ~35 variables sont lues | B | § 1.4 | `.env.example` par application, noms et rôle, sans valeur |
| D3 | Pas de README pour `apps/web`, `packages/*` | I | `git ls-files | grep -i readme` → 2 fichiers | Un README court par paquet |
| D4 | Version de Node non fixée localement | I | `.nvmrc` absent, pas d'`engines` | `.nvmrc` = 22 et `engines` |
| D5 | Pas de `.gitattributes` : fins de ligne CRLF sous Windows, schema-guard rouge | I | § 1.6 | `.gitattributes` (`* text=auto eol=lf`) |
| D6 | Lint appliqué aux scripts d'audit → CI rouge sur toutes les PR d'audit | I | § 1.6 | Ignorer `docs/audits/**/scripts` ou règle allégée |
| D7 | Tests chaînés à la main : un test ajouté peut être oublié | C | `package.json` | `node --test` ou motif glob unique |
| D8 | Nommage français/anglais non écrit | C | § 1.6 | Règle écrite dans CONTRIBUTING (domaine en français, technique Next/Supabase conservée) |
| D9 | Démarrage local : `docker-compose.yml` et `seed` existent mais ne sont documentés nulle part à la racine | C | `docker-compose.yml`, `packages/db/src/seed.ts` | Section « Démarrer en local » du README |

### 2.3 Ingénieur d'exploitation (SRE)

| # | Écart | Gravité | Preuve | Correction proposée |
|---|---|---|---|---|
| S1 | Pas de dossier d'exploitation : planification répartie entre pg_cron (base) et 9 workflows, sans tableau unique | B | § 1.5 | DEX (phase 4) |
| S2 | Points uniques de défaillance : compte GitHub personnel (toutes les PR par un seul auteur), jeton personnel fine-grained en Vault, comptes Vercel/Supabase/Cloudflare/Discord non inventoriés | B | `gh pr list` (auteur unique hors Dependabot) ; `SUIVI.md:305` | Inventaire des comptes + procédure de continuité (DEX §11) |
| S3 | Échéances notées en un seul endroit (une ligne de SUIVI, un champ JSON) sans rappel automatique | I | § 1.4 | Calendrier DEX + alerte automatique 30 jours avant (lot de comportement séparé) |
| S4 | Restauration complète (scénario A, nouveau projet Supabase) jamais rejouée selon le dépôt ; la restauration automatique du workflow ne couvre que les données dans Postgres nu | I | `RUNBOOK-restauration.md` ; `db-backup.yml` | Exercice annuel tracé dans le DEX |
| S5 | État d'exploitation dans le cache Actions (`bringo-rayons.txt`), effaçable par GitHub | I | `bringo-inventaire.yml:42-60` | Documenter ; envisager une table |
| S6 | Stockage R2 conditionnel (« si secrets R2 configurés ») : rien dans le dépôt n'atteste qu'il est actif | I | `db-backup.yml` en-tête | Vérifier dans le run et l'écrire au DEX |
| S7 | 47 branches fusionnées non supprimées, 19 PR ouvertes dont 10 Dependabot | C | § 1.3 | Nettoyage (STRUCT-0) |

### 2.4 Sécurité

| # | Écart | Gravité | Preuve | Correction proposée |
|---|---|---|---|---|
| X1 | `ANTHROPIC_API_KEY` injectée dans l'environnement de **tout** le workflow du pipeline alors qu'aucune étape ne l'utilise ; script payant présent | I | `pipeline-quotidien.yml:113-116` ; `extract-catalogue.mjs` | Retirer la variable du workflow et archiver le script (lot de comportement) ; supprimer le secret |
| X2 | `ci.yml` sans bloc `permissions:` : le jeton prend les droits par défaut du dépôt | I | `grep permissions ci.yml` → rien | `permissions: contents: read` au niveau du fichier |
| X3 | Protection contre les mots de passe compromis désactivée (Supabase Auth) | I | conseil `auth_leaked_password_protection` | Activer (réglage, hors dépôt) |
| X4 | `public.empreinte_curation` avec `search_path` modifiable ; extension `unaccent` dans `public` | C | conseils `function_search_path_mutable`, `extension_in_public` | Migration dédiée |
| X5 | RLS activée sur les 24 tables `public` et `analytique`, sans politique (accès serveur uniquement) | — (conforme) | `pg_tables.rowsecurity` ; conseil `rls_enabled_no_policy` (INFO, 20 tables) | Écrire ce choix dans le DAT |
| X6 | 10 PR Dependabot ouvertes depuis 1 à 4 mois, dont `next` (#185) | I | `gh pr list` | Lot DEPS-1 |
| X7 | Clés Web Bot Auth : répertoire signé, expiration 06/12/2027, aucune procédure de rotation écrite | I | `repertoire.json:13` | Procédure DEX |
| X8 | Pas de `SECURITY.md` ni CODEOWNERS | C | § 2.5 | Ajouter (STRUCT-1) |

### 2.5 Données

| # | Écart | Gravité | Preuve | Correction proposée |
|---|---|---|---|---|
| G1 | Modèle de données dispersé entre le contrat (§3), 46 migrations et `docs/DONNEES.md` ; pas de schéma d'ensemble | I | `docs/DONNEES.md` (157 lignes) | Section « Modèle de données » du DAT (diagramme Mermaid généré) |
| G2 | Numérotation : trou `0025` ; suivi par `public.schema_migrations` (colonnes `id`, `applied_at`, 46 lignes = 46 fichiers) et contrôle `check-migrations-sync` | C | `ls migrations`, requête | Noter le trou dans le DAT |
| G3 | Données personnelles : `auth.users` (6 comptes), `public.users.pseudo`, `public.deals.adresse`, `commentaires`, `votes` ; aucune durée de conservation écrite pour les comptes membres | I | requête `information_schema.columns` | Tableau des traitements au DAT (constat, sans conclusion juridique) |
| G4 | Loi 09-08 / CNDP : mention retirée du site faute de déclaration attestée (constat, sans conclusion juridique) | I | `docs/INCIDENTS.md:369` | Ouvrir une décision Kamel ; tracer au DAT |
| G5 | Rétention : relevés de prix (mensuel), images et lignes (hebdo) ; pas de rétention pour `journal_audit`, `pipeline_runs`, `declenchements` | C | § 1.5 | Décision à prendre ; tableau au DEX |

---

## Phase 3 — Structure cible et plan de migration

### 3.1 Arborescence cible

Principe : **les chemins utilisés par pg_cron, Vercel et les workflows ne bougent pas** (`apps/web`, `apps/pipeline/package.json` et ses scripts npm, `.github/workflows/*.yml` dont les noms sont passés à `declencher_workflow`, `packages/db/migrations`). Les documents cités par `CLAUDE.md`, la skill, le modèle de PR et `suivi-perime.yml` (`docs/CONTRAT-V1.md`, `docs/SUIVI.md`, `docs/INCIDENTS.md`) restent à leur place.

```
/
├── README.md                 réécrit : but, schéma, démarrage local, liens
├── CONTRIBUTING.md           NOUVEAU : branches, commits, nommage, PR, règles de la skill
├── SECURITY.md               NOUVEAU : signaler une faille, contact
├── LICENSE                   NOUVEAU : mention de propriété (tous droits réservés)
├── .env.example              NOUVEAU (ou un par app) : noms des variables, sans valeur
├── .gitattributes            NOUVEAU : eol=lf
├── .nvmrc                    NOUVEAU : 22
├── .github/
│   ├── CODEOWNERS            NOUVEAU
│   ├── ISSUE_TEMPLATE/       NOUVEAU : incident, nouvelle source
│   ├── actions/ scripts/ workflows/   inchangés (noms de fichiers figés : pg_cron)
├── apps/
│   ├── web/                  inchangé + README.md
│   └── pipeline/             + README existant mis à jour
│       ├── *.mjs             étapes du run et scrapers : INCHANGÉS (chemins des scripts npm)
│       └── _lib/ tests/      inchangés
├── packages/{auth,db,schemas}/   inchangés + README.md chacun
├── scripts/
│   ├── ponctuels/            NOUVEAU : correctifs one-shot sortis de apps/pipeline (déplacés)
│   └── audit/_commun/        client.ts, turbo-stream.ts partagés par les audits
├── docs/
│   ├── CONTRAT-V1.md         souverain, inchangé
│   ├── SUIVI.md  INCIDENTS.md    inchangés (chemins cités par CLAUDE.md et les workflows)
│   ├── decisions/INDEX.md    NOUVEAU : index des amendements (renvois vers le contrat)
│   ├── architecture/         NOUVEAU : DAT
│   ├── exploitation/         NOUVEAU : DEX ; runbooks déplacés ici
│   │   └── runbooks/         RUNBOOK-securite, -restauration, -donnees, emails-tadelakt
│   ├── audits/AAAA-MM-JJ-<CODE>/   rapport.md + scripts/ (audits regroupés et datés)
│   ├── produit/              IDEES.md, maquettes/
│   └── historique/           AUDIT-V1, fidwastafid-plan-v2, SPIKE-SOURCES, MIGRATION-CLES-SUPABASE
└── public/ (racine)          SUPPRIMÉ (vestiges Vite)
```

| Catégorie | Éléments |
|---|---|
| Reste | `apps/*`, `packages/*`, `.github/workflows/*`, `docs/CONTRAT-V1.md`, `docs/SUIVI.md`, `docs/INCIDENTS.md`, `docs/DONNEES.md` |
| Bouge | runbooks → `docs/exploitation/runbooks/` ; IDEES et maquettes → `docs/produit/` ; documents historiques → `docs/historique/` ; `scripts/audit/*` et `docs/audits/*` → `docs/audits/<date>-<code>/` ; scripts ponctuels du pipeline → `scripts/ponctuels/` |
| Archivé | `extract-catalogue.mjs`, `corriger-liens-carrefour.mjs`, `recategoriser-aswakassalam.mjs`, `verifier-purge-storage.mjs` |
| Supprimé | `public/` racine, contenu Vite du README, `src-ht-essai.yml` (après clôture SRC-HT), 47 branches fusionnées |

### 3.2 Place du contrat

Proposition : **garder `docs/CONTRAT-V1.md` souverain et intact, et ajouter `docs/decisions/INDEX.md`**, un tableau d'une ligne par amendement (numéro, date, section du contrat, résumé d'une ligne, PR, lien vers l'ancre). Pas d'ADR au format complet.

Justification : les amendements portent déjà le contexte, la décision et la conséquence (format ADR de fait, ex. `CONTRAT-V1.md:29-37`) ; les recopier en fichiers ADR créerait une seconde source de vérité, exactement le défaut corrigé par SEUIL-1. Un index ne fait que rendre les 45 amendements trouvables. Règle : tout nouvel amendement ajoute sa ligne dans la même PR.

### 3.3 Plan de migration en lots

Aucun lot ne mélange déplacement et changement de comportement. Aucun lot la veille d'un contrôle de premier run.

| Lot | Contenu | Fichiers touchés | Risque | Preuve attendue | Contrôle de run le lendemain |
|---|---|---|---|---|---|
| STRUCT-0 | Ménage GitHub : fermer #155, #170, les PR d'audit après rapatriement ; supprimer les 47 branches fusionnées ; activer la suppression auto après fusion | aucun fichier | Nul (réversible par restauration de branche) | `gh pr list`, `git branch -r` | Non |
| STRUCT-1 | Fichiers de dépôt : README réécrit, CONTRIBUTING, SECURITY, LICENSE, CODEOWNERS, modèles d'issues, `.env.example`, `.nvmrc`, suppression de `public/` racine | racine, `.github/` | Faible ; `.gitattributes` **exclu** (il renormalise les fins de ligne) | CI verte ; `git grep` sans référence à `public/` | Non |
| STRUCT-2 | `.gitattributes` + renormalisation | tout le dépôt (fins de ligne) | Moyen : gros diff ; aucune modification de contenu | `git diff --ignore-all-space` vide ; schema-guard vert sous Windows | Oui (le pipeline lit des `.txt` et du SQL) |
| STRUCT-3 | Docs : `decisions/INDEX.md`, déplacement des runbooks, IDEES, maquettes, historiques ; mise à jour des liens dans les commentaires des workflows (`db-backup.yml:296,312`, `pipeline-quotidien.yml:14,18,25,307,369`, `ci.yml:165`, `dependabot.yml:45,55`) | `docs/`, commentaires `.github/` | Faible : seuls des commentaires changent dans les workflows | Script de vérification des liens ; CI verte | Non |
| STRUCT-4 | Audits : `docs/audits/<date>-<code>/` + `scripts/audit/_commun/` ; règle ESLint pour ces dossiers | `docs/audits`, `scripts/audit`, `eslint.config.js` | Faible | `pnpm lint` vert, y compris rapports rapatriés | Non |
| STRUCT-5 | Sortie des scripts ponctuels de `apps/pipeline/` vers `scripts/ponctuels/` (imports relatifs ajustés) | 4 à 8 fichiers `.mjs` non appelés par un workflow | Moyen : imports `./_lib/...` à recalculer | `git grep` des noms dans `.github` → aucun ; `pnpm test` vert | Oui (par prudence) |
| STRUCT-6 | README par paquet | `apps/web`, `packages/*` | Nul | relecture | Non |
| DAT-1 / DEX-1 | Rédaction du DAT puis du DEX (plans phase 4) | `docs/architecture/`, `docs/exploitation/` | Nul | relecture Kamel | Non |
| Hors STRUCT (comportement) | X1 (retrait `ANTHROPIC_API_KEY`), X2 (`permissions` CI), A3 (test de parité contenu exclu), DEPS-1, rappel automatique des échéances | workflows, tests | Moyen (workflows du pipeline) | CI + run du lendemain | Oui pour X1 |

### 3.4 Règles à inscrire ensuite dans la skill `fidwastafid-regles`

1. Toute PR qui change un comportement met à jour le DAT ou le DEX dans la même PR.
2. Tout nouvel amendement ajoute sa ligne dans `docs/decisions/INDEX.md`.
3. Toute nouvelle variable d'environnement est ajoutée à `.env.example` (nom et rôle, jamais de valeur) et au DEX.
4. Toute nouvelle tâche planifiée (pg_cron ou workflow) est ajoutée au tableau de planification du DEX.
5. Toute échéance (jeton, clé, certificat) est inscrite au calendrier du DEX avec sa date de renouvellement.
6. Un lot de structure ne change aucun comportement ; un lot de comportement ne déplace aucun fichier.
7. Les noms des fichiers de workflow appelés par `declencher_workflow` ne changent jamais sans migration et contrôle de run.
8. Un audit vit dans `docs/audits/<AAAA-MM-JJ>-<CODE>/` et n'entre pas dans le code de production.

---

## Phase 4 — Plans du DAT et du DEX (sommaires, non rédigés)

### 4.1 DAT — `docs/architecture/`

| § | Section | Sources de faits |
|---|---|---|
| 1 | Contexte et périmètre | `docs/CONTRAT-V1.md` (intro, « Ce que ce contrat NE couvre PAS »), `docs/fidwastafid-plan-v2.md` |
| 2 | Exigences non fonctionnelles : disponibilité, coût zéro, performance mobile, conformité | skill `fidwastafid-regles` (zéro frais), CONTRAT §8-§9, `INCIDENTS.md:369` (CNDP) |
| 3 | Vue d'ensemble (Mermaid des composants : Vercel, Supabase, GitHub Actions, Cloudflare R2, Discord, Telegram/WhatsApp) | `pnpm-workspace.yaml`, `.github/workflows/`, `cron.job` |
| 4 | Architecture applicative : site (`apps/web/src/app`), pipeline (`apps/pipeline`), paquets, fonctions SQL (22 fonctions `public`/`analytique`, dont 12 SECURITY DEFINER) | arborescence, `pg_proc` |
| 5 | Flux de données, collecte → publication (Mermaid) : pg_cron 05:07 → `pipeline-quotidien.yml` → scrapers (robots.txt, FidwastafidBot) → `insert-deals` (remise, exclusion, plafond, prix gonflé) → `publier_vague` 08/12/17/21 → revalidation du site | `pipeline-quotidien.yml`, `_lib/*.mjs`, migrations 0036-0039 |
| 6 | Modèle de données (24 tables, schémas `public` et `analytique`, Mermaid ER) ; trou 0025 | migrations, `docs/DONNEES.md`, CONTRAT §3 et §7 |
| 7 | Sécurité : RLS sans politique (accès serveur), clés Supabase, Turnstile, Web Bot Auth, droits des workflows, secrets | `RUNBOOK-securite.md`, `0008_rls_public_tables.sql`, `repertoire.json`, conseils Supabase |
| 8 | Intégrations externes : Vercel, Supabase, GitHub, Cloudflare (R2, Web Bot Auth), Discord, WhatsApp/Telegram | `api/v1/_lib/telegram.ts`, `db-backup.yml`, `alerte-issue/` |
| 9 | Capacité et limites : disjoncteur 3 000 (SEUIL-1), plafond par enseigne, quotas des offres gratuites (taille base 51 Mo, minutes Actions, Vercel) | 44e amendement, `plafondInsertion.mjs`, `pg_database_size` |
| 10 | Décisions d'architecture | `docs/decisions/INDEX.md` → CONTRAT |
| 11 | Évolutions prévues | `docs/IDEES.md`, PR ouvertes, `SUIVI.md` |

### 4.2 DEX — `docs/exploitation/`

| § | Section | Sources de faits |
|---|---|---|
| 1 | Inventaire des services et comptes (propriétaire, offre, accès, second accès) : GitHub, Vercel, Supabase, Cloudflare, Discord, Telegram, registrar du domaine | à compléter par Kamel ; noms des secrets § 1.4 |
| 2 | Planification : tableau unique pg_cron + workflows (heures UTC et Maroc) | `cron.job`, `.github/workflows/*` |
| 3 | Supervision et alertes : issue + Discord, `verifier_declenchements`, résumé hebdo, `suivi-perime` | `alerte-issue/`, fonctions `analytique.*` |
| 4 | Procédures pas à pas | |
| 4.1 | Run manquant ou interrompu | `verifier_declenchements()`, `verrou-pipeline.mjs`, `INCIDENTS.md:13` |
| 4.2 | Source bloquée (robots.txt, 403) | `signaler-robots.mjs`, `reexaminer-sources.mjs` |
| 4.3 | Disjoncteur déclenché | SEUIL-1 (#268), journal des écartés |
| 4.4 | Restauration de sauvegarde | `RUNBOOK-restauration.md` |
| 4.5 | Rotation des clés Web Bot Auth | `repertoire.json`, BOT-1a/1b |
| 4.6 | Renouvellement du jeton GitHub (Vault `github_dispatch_token`) | `SUIVI.md:305`, migration 0036 |
| 4.7 | Ajout d'une source | skill `fidwastafid-nouvelle-source`, `SOURCES_ATTENDUES` |
| 4.8 | Retrait d'un contenu sur demande | `purger-lignes.mjs`, `deals.supprime_le` (0013), `journal_audit` |
| 4.9 | Rotation du mot de passe de la base | `RUNBOOK-securite.md:212` |
| 5 | Calendrier des échéances : jeton 30/11/2027 (renouveler avant le 01/11/2027), clés 06/12/2027, contrôle sécurité mensuel, artefacts 30 j | § 1.4 |
| 6 | Gestion des incidents : format, gravité, lien vers `docs/INCIDENTS.md` | `INCIDENTS.md` |
| 7 | Sauvegardes et rétention : quoi, où, combien de temps | `db-backup.yml`, `retention_releves`, purges |
| 8 | Continuité en cas d'indisponibilité de Kamel : qui a quel accès, où sont les secrets, ce qui tourne seul, ce qui casse sans intervention (échéances) | § 2.3 S2 |

---

## Annexe — Commandes utilisées

`git worktree add ../fidwastafid-archi0 -b audit/archi-0 origin/main` ; `git ls-files` ; `find -maxdepth 3` ; `git grep process.env` ; `grep secrets\.` ; `gh pr list` ; `gh pr checks` ; `gh run list` ; `gh run view --log-failed` ; `git branch -r --merged` ; `git log --since` ; `git config core.autocrlf` ; `file` ; requêtes SQL en lecture seule sur `cron.job`, `cron.job_run_details`, `pg_tables`, `pg_proc`, `pg_extension`, `vault.secrets` (noms), `information_schema.columns`, `public.schema_migrations`, `auth.users` (compte) ; conseils de sécurité Supabase.
