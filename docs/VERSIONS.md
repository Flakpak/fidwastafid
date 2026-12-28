# Registre des versions et des échéances

Règle : amendement 72 de [CONTRAT-V1.md](CONTRAT-V1.md). À lire avant de commencer une nouvelle fonction. Relevé du 27/12/2026.

Ce fichier est la SEULE source des échéances : il est lu par `ops/securite/registre.mjs` (essai de complétude, alertes, blocage). Ne pas changer
l'ordre des colonnes. Dates en JJ/MM/AAAA.

- **Repères** : ce que l'élément couvre dans le dépôt (`npm:`, `image:`, `action:`, `outil:`, `transitif:`, `service:`), avec sa série après `@` : la majeure, ou `0.x`. Un paquet, une image de base ou une
  action utilisés sans repère ici font échouer l'essai.
- **En service / Dernière version** : relevées à la date ci-dessus ; les versions du jour sont dans le contrôle quotidien. L'essai compare la série.
- **Échéance** : fin du remplacement, au moins 30 jours avant la fin de support. Sans fin de support publiée et sans majeure en attente : date
  du prochain réexamen, dans les 90 jours.
- « date proposée » : retard trouvé pendant SEC-AUTO-2, qui attend l'accord de Kamel.

## Éléments

| Élément | Repères | Exposé | En service | Dernière version | Fin de support | Source | Échéance | État |
|---|---|---|---|---|---|---|---|---|
| Next.js | `npm:next@15` | oui | 15.5.31 | 16.5.3 | 31/01/2027 | https://nextjs.org/support-policy | 20/01/2027 | en retard : passage à la 16, en ligne visé le 09/01/2027 |
| React | `npm:react@19` `npm:react-dom@19` `npm:@types/react@19` `npm:@types/react-dom@19` | oui | 19.2.8 | 19.3.1 | non publiée | https://react.dev/versions | 26/03/2027 | à jour (majeure) ; corrective 19.2.9 à prendre, amendement 71 |
| zod et zod-to-openapi | `npm:zod@3` `npm:@asteasolutions/zod-to-openapi@7` | oui | 3.25.76 et 7.3.4 | 4.6.7 et 9.3.0 | non publiée : correctifs dans la dernière majeure | https://github.com/colinhacks/zod/blob/main/SECURITY.md | 26/01/2027 | en retard : faille grave GHSA-mrhx-c7xc-m3w5 corrigée seulement en 4.6.6 |
| Better Auth | `npm:better-auth@1` | oui | 1.7.30 | 1.7.32 | seule la dernière version est maintenue | https://github.com/better-auth/better-auth/blob/main/SECURITY.md | 10/01/2027 | en retard (date proposée) : version épinglée, deux correctives à prendre |
| sharp | `npm:sharp@0.35` | oui | 0.35.6 (site) et 0.35.3 (collecte) | 0.35.6 | seule la dernière version est maintenue | https://github.com/lovell/sharp/blob/main/SECURITY.md | 10/01/2027 | en retard côté collecte : branche deps/collecte-securite |
| Pilote PostgreSQL et petits paquets du site | `npm:pg@8` `npm:nanoid@6` `npm:qrcode@1` `npm:@types/pg@8` `npm:@types/qrcode@1` | oui | pg 8.22.0, nanoid 6.0.1, qrcode 1.5.4 | pg 8.23.1, nanoid 6.0.2, qrcode 1.5.4 | non publiée | https://www.npmjs.com/package/pg | 26/03/2027 | à jour (majeure) |
| Node | `outil:node` `image:node:24-alpine` `image:node:24-trixie` `npm:@types/node@22` | oui | 24.24.0 (types 22.20.1) | 26.15.1 | 30/04/2028 | https://github.com/nodejs/Release | 31/03/2027 | en retard (date proposée) : Node 26 est sorti le 05/05/2026, plus de 90 jours ; types à aligner |
| Alpine (Caddy) | `image:alpine:3.24` | oui | 3.24 | 3.25.1 | 01/06/2028 | https://alpinelinux.org/releases/ | 02/05/2028 | à jour ; celle du site (3.25.1, maintenue jusqu'au 01/11/2028) vient avec l'image de Node |
| Caddy | `outil:caddy@2` | oui | 2.11.9 | 2.11.9 | seule la dernière 2.x est maintenue | https://github.com/caddyserver/caddy/blob/master/.github/SECURITY.md | 26/03/2027 | à jour |
| Go et outils de construction de Caddy | `image:golang:1.27-alpine` `image:golang:1.27-trixie` `outil:xcaddy@0.4` | non | 1.27, xcaddy 0.4.7 | 1.27.5, xcaddy 0.4.7 | à la sortie de la 1.29 | https://go.dev/doc/devel/release | 26/03/2027 | à jour |
| Debian et noyau du serveur | `outil:debian` `image:debian:trixie` | oui | 13.8, noyau 6.12.122 | 13.8, noyau 6.12.122 | 09/08/2028 | https://www.debian.org/releases/trixie/ | 10/07/2028 | à jour ; trois ans de correctifs après la sortie du 09/08/2025 |
| Docker | `outil:docker` | non | 29.10.2 | 29.10.2 | à la sortie de la 30 | https://github.com/moby/moby/blob/master/project/BRANCHES-AND-TAGS.md | 26/03/2027 | à jour |
| Tailscale | `outil:tailscale` | oui | 1.106.6 | 1.106.7 (1.106.6 dans le dépôt Debian) | seule la dernière version stable est maintenue | https://tailscale.com/docs/reference/tailscale-client-versions | 26/03/2027 | à jour ; la 1.106.7 n'est pas encore publiée pour Debian |
| PostgreSQL | `image:postgres:17-trixie` `image:postgres:17-alpine` `image:postgres:17` | non | 17.12 | 19.0 | 08/11/2029 | https://www.postgresql.org/support/versioning/ | 17/02/2027 | en retard d'étude (date proposée) : la 18 a plus de 90 jours, la 19 est sortie le 19/11/2026 |
| pg_cron | `outil:pg_cron` | non | 1.6.8 | 1.6.8 | non publiée | https://github.com/citusdata/pg_cron/releases | 26/03/2027 | à jour |
| gosu | `outil:gosu@1` | non | 1.19 | 1.20 | non publiée | https://github.com/tianon/gosu/blob/master/SECURITY.md | 31/01/2027 | en retard (date proposée) : version sortie le 25/10/2026 |
| age (chiffrement des sauvegardes) | `outil:age@1` | non | 1.4.0 | 1.4.0 | non publiée | https://github.com/FiloSottile/age/releases | 26/03/2027 | à jour |
| cosign | `outil:cosign@3` | non | 3.1.7 | 3.1.7 | non publiée | https://github.com/sigstore/cosign/releases | 26/03/2027 | à jour dans le dépôt ; le serveur passe de 3.1.6 à 3.1.7 au prochain fws-appliquer |
| Dépendances de la collecte | `npm:cheerio@1` `npm:entities@6` `npm:robots-parser@3` `npm:web-bot-auth@0.2` `npm:playwright@1` | non | cheerio 1.2.0, undici 7.28.0, entities 6.0.1, playwright 1.62.1, web-bot-auth 0.2.0 | cheerio 1.2.0, undici 8.14.1, entities 9.0.0, playwright 1.66.1, web-bot-auth 0.3.0 | cheerio 1.x : maintenue, sans date | https://github.com/cheeriojs/cheerio/blob/main/SECURITY.md | 10/01/2027 | en retard : correctifs dans la branche deps/collecte-securite |
| Paquets imposés par cheerio | `transitif:css-what@6` `transitif:domutils@3` `transitif:parse5@7` `transitif:undici@7` | non | css-what 6.2.2, domutils 3.2.2, parse5 7.3.0, undici 7 | css-what 8.1.0, domutils 4.1.2, parse5 8.1.1, undici 8.14.1 | seule la dernière version de parse5 est maintenue | https://github.com/inikulin/parse5/blob/master/SECURITY.md | 28/02/2027 | en retard (date proposée) : dépend d'une nouvelle version de cheerio, sinon remplacement à étudier |
| TypeScript | `npm:typescript@5` `npm:tsx@4` | non | 5.9.3 | 7.1.2 | non publiée | https://github.com/microsoft/TypeScript/releases | 28/02/2027 | en retard : la 7 est sortie le 08/07/2026 |
| eslint | `npm:eslint@9` `npm:@eslint/js@9` `npm:eslint-plugin-react-hooks@7` `npm:globals@17` `npm:typescript-eslint@8` | non | 9.39.5 | 10.17.0 | 06/08/2026 | https://eslint.org/version-support/ | 28/02/2027 | en retard : la 9 n'est PLUS MAINTENUE depuis le 06/08/2026 |
| pnpm | `outil:pnpm@11` | non | 11.11.0 | 12.31.0 | 30/04/2027 | https://github.com/pnpm/pnpm/blob/main/SECURITY.md | 28/02/2027 | en retard : la 12 est sortie le 26/08/2026 |
| Tailwind CSS | `npm:tailwindcss@4` `npm:@tailwindcss/postcss@4` | non | 4.3.3 | 4.3.5 | non publiée | https://github.com/tailwindlabs/tailwindcss/releases | 26/03/2027 | à jour (majeure) |
| jsdom (essais) | `npm:jsdom@30` `npm:@types/jsdom@30` | non | 30.0.1 | 31.3.0 | non publiée | https://github.com/jsdom/jsdom/releases | 03/02/2027 | à étudier : la 31 est sortie le 05/11/2026 (90 jours) |
| Actions GitHub | `action:actions/checkout@7` `action:actions/setup-node@7` `action:actions/upload-artifact@7` `action:actions/download-artifact@8` `action:pnpm/action-setup@6` `action:docker/login-action@4` `action:docker/build-push-action@7` `action:docker/setup-buildx-action@4` `action:aquasecurity/trivy-action@0.36` `action:sigstore/cosign-installer@4` | non | majeures en cours | checkout 7.0.1, setup-node 7.2.0, upload-artifact 7.0.2 | non publiée | https://github.com/actions/checkout/releases | 26/03/2027 | à jour (majeures) |
| Image du NAS (Alpine) | `image:alpine:3.21` | non | 3.21 | 3.25.1 | 01/11/2026 | https://alpinelinux.org/releases/ | 10/01/2027 | en retard : PLUS MAINTENUE ; branche ops/nas-alpine |
| Supabase | `npm:@supabase/supabase-js@2` `image:supabase/postgres:17.6.1.141` `service:supabase` | non | 2.112.2 (projet figé) | 2.121.0 | sans objet : à supprimer | https://github.com/supabase/supabase-js/releases | 04/01/2027 | à supprimer, après contrôle de l'historique et avec l'accord de Kamel |
| Vercel | `service:vercel` | non | projet arrêté | sans objet | sans objet : à supprimer | https://vercel.com/docs | 11/01/2027 | à supprimer, après contrôle de l'historique et avec l'accord de Kamel |

## Versions ignorées

Chaque règle `ignore` de `.github/dependabot.yml` doit figurer ici ; l'échéance est celle de l'élément.

| Paquet | Versions ignorées | Élément | Raison |
|---|---|---|---|
| `next` | majeures et mineures | Next.js | chantier à part : la 16 change l'outil de construction ; mineures : amendement 71 |
| `react` | majeures et mineures | React | mineures : amendement 71, seules les correctives de la série s'installent |
| `react-dom` | majeures et mineures | React | comme `react` |
| `better-auth` | majeures et mineures | Better Auth | amendement 71 |
| `postgres` | majeures | PostgreSQL | une majeure demande une migration de la base |
| `zod` | majeures | zod et zod-to-openapi | casse mesurée des schémas |
| `@asteasolutions/zod-to-openapi` | majeures | zod et zod-to-openapi | exige zod 4 depuis la version 8 |
| `typescript` | majeures | TypeScript | casse mesurée des types |
| `eslint` | majeures | eslint | à monter avec `@eslint/js` |
| `@eslint/js` | majeures | eslint | à monter avec `eslint` |
| `@types/node` | majeures | Node | doit suivre la version de Node en service |

## Reports

Un seul report par élément, avec l'accord de Kamel. Un second fait échouer l'essai. La date limite remplace l'échéance de l'élément.

| Élément | Inscrit le | Raison | Date limite | Accord de Kamel le |
|---|---|---|---|---|
