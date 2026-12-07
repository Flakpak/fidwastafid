# Fidwastafid

Fidwastafid (fidwastafid.com) rassemble les promotions des enseignes marocaines sur un seul site. Un pipeline quotidien collecte les offres, les filtre selon des règles fixées par contrat, puis les publie ; les membres peuvent aussi en soumettre.

## Arborescence

```
apps/
  web/            Site Next.js (pages, admin, API /api/v1), déployé sur Vercel
  pipeline/       Collecte quotidienne (.mjs) : scrapers, insertion, publication, expiration
packages/
  auth/           Résolution de l'utilisateur, gardes d'accès
  db/             Client Postgres, migrations SQL (packages/db/migrations), migrate, seed
  schemas/        Schémas zod partagés (deal, enseigne, contenu exclu...)
scripts/
  audit/          Scripts d'audits ponctuels (hors production)
docs/             Contrat, index des décisions, suivi, incidents, runbooks
.github/          Workflows (CI, pipeline, sauvegarde, purges), action d'alerte, scripts
.claude/          Réglages et skill de projet pour Claude Code
```

Il n'y a pas de dossier `supabase/` : les migrations vivent dans `packages/db/migrations`, et les tâches planifiées de la base (pg_cron) y sont créées.

## Prérequis

| Outil | Version |
|---|---|
| Node.js | 22 (version des workflows) |
| pnpm | 11.11.0 (champ `packageManager`) |
| Docker | pour la base locale |
| Postgres | image `supabase/postgres:17.6.1.141` (même image en CI et en local) |

## Démarrage local

1. Installer les dépendances :
   ```sh
   pnpm install
   ```
2. Variables : copier `.env.example` en `apps/web/.env.local` pour le site, et en `.env` à la racine pour docker-compose. Ne remplir que les variables utiles ; ne jamais commiter ces fichiers.
3. Lancer la base locale :
   ```sh
   docker compose up -d db
   ```
4. Appliquer les migrations puis les données de développement :
   ```sh
   DATABASE_URL=postgres://postgres:fidwastafid@localhost:5432/postgres pnpm --filter @fidwastafid/db migrate
   DATABASE_URL=postgres://postgres:fidwastafid@localhost:5432/postgres pnpm --filter @fidwastafid/db seed
   ```
5. Lancer le site :
   ```sh
   pnpm --filter @fidwastafid/web dev
   ```
6. Lancer les contrôles :
   ```sh
   pnpm lint
   pnpm typecheck
   pnpm test
   ```

## Commandes utiles

| Commande | Effet |
|---|---|
| `pnpm --filter @fidwastafid/web build` | Build de production du site |
| `pnpm --filter @fidwastafid/web test:integration` | Tests d'intégration (base et Supabase de développement) |
| `pnpm --filter pipeline run test:db` | Tests du pipeline contre une base |
| `pnpm --filter @fidwastafid/db check-migrations-rls` | Vérifie que chaque table créée active RLS |
| `pnpm --filter @fidwastafid/web openapi:generate` | Régénère `apps/web/public/openapi.json` |
| `docker compose up` | Base et site en conteneurs |

Le pipeline ne se lance pas à la main : il est déclenché chaque jour par la base (pg_cron) via GitHub Actions.

## Documents de référence

| Document | Rôle |
|---|---|
| `docs/CONTRAT-V1.md` | Contrat souverain : toute règle y est amendée avant le code |
| `docs/decisions/INDEX.md` | Index des amendements du contrat |
| `docs/SUIVI.md` | Suivi des livraisons |
| `docs/INCIDENTS.md` | Registre des incidents |
| `CONTRIBUTING.md` | Règles de contribution |

La documentation d'architecture et d'exploitation est tenue hors du dépôt par le propriétaire.

## Licence

Tous droits réservés : voir `LICENSE`.
