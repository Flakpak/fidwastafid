# Build depuis la racine du repo (contexte pnpm workspace) :
#   docker build -f apps/web/Dockerfile -t fidwastafid-web .
# docker-compose.yml (racine) le fait déjà. SITE-1 : image de production du serveur
# (Node LTS, utilisateur non root, aucun secret : seules les NEXT_PUBLIC_* sont fixées à la construction).

FROM node:24-alpine AS base
RUN corepack enable

# ---- deps : installe tout le workspace (le lockfile couvre tous les packages) ----
FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/schemas/package.json packages/schemas/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/auth/package.json packages/auth/package.json
COPY packages/robot/package.json packages/robot/package.json
COPY packages/ingestion/package.json packages/ingestion/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile

# ---- builder : build Next.js standalone ----
FROM base AS builder
WORKDIR /app
COPY --from=deps /app ./
COPY . .
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY
ARG NEXT_PUBLIC_CF_ANALYTICS_TOKEN
ENV NEXT_PUBLIC_CF_ANALYTICS_TOKEN=$NEXT_PUBLIC_CF_ANALYTICS_TOKEN
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @fidwastafid/web build

# ---- runner : image finale minimale, non-root ----
FROM node:24-alpine AS runner
WORKDIR /app
# IMAGE-1 : correctifs de sécurité Alpine (busybox, ssl_client...) avant tout le reste. CORRECTIFS_DU est la date du jour
# passée par la CI (une seule fois par exécution) : elle change chaque jour, donc le cache de construction ne garde jamais
# cette étape plus d'un jour. Sans l'argument (docker-compose, construction locale) la construction fonctionne telle quelle.
ARG CORRECTIFS_DU=sans-date
RUN echo "correctifs Alpine du ${CORRECTIFS_DU}" && apk upgrade --no-cache
ARG APP_VERSION=dev
ARG APP_COMMIT=inconnu
ENV NODE_ENV=production \
    APP_ENV=production \
    APP_VERSION=$APP_VERSION \
    APP_COMMIT=$APP_COMMIT \
    NEXT_TELEMETRY_DISABLED=1
# npm, npx et corepack ne servent pas à l'exécution : retirés (surface d'attaque, alertes Trivy sur leurs dépendances)
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn* \
 && addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public
# cache de données Next (volume du serveur) : propriété de l'utilisateur non root
RUN mkdir -p /app/apps/web/.next/cache && chown -R nextjs:nodejs /app/apps/web/.next/cache

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

CMD ["node", "apps/web/server.js"]
