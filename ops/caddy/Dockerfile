# Image de Caddy à nous (SEC-AUTO-1, amendement 62) : Caddy officiel construit avec la dernière chaîne Go
# de la série et la dernière Alpine corrigée, mêmes réglages de fonctionnement que l'image officielle.
# Construite et reconstruite chaque fois qu'un correctif existe (workflow caddy-image.yml) : analysée par Trivy
# (bloquant), essayée avec les essais de CADDY-1, publiée sur ghcr.io et signée (cosign sans clé).
#
# Arguments : CADDY_VERSION (x.y.z, résolue par le workflow : dernière de la série) ; modules à relever
# (bibliothèques Go sans lien avec l'API de Caddy) : ops/caddy/modules-a-relever.txt, pris à leur dernière version.

ARG GO_IMAGE=golang:1.27-alpine
ARG ALPINE_IMAGE=alpine:3.24

FROM ${GO_IMAGE} AS construire
ARG CADDY_VERSION
ARG XCADDY_VERSION=v0.4.7
RUN test -n "${CADDY_VERSION}" && apk add --no-cache git
RUN go install github.com/caddyserver/xcaddy/cmd/xcaddy@${XCADDY_VERSION}
COPY modules-a-relever.txt /modules-a-relever.txt
RUN set -eu; \
    remplacements=""; \
    for m in $(grep -vE '^\s*(#|$)' /modules-a-relever.txt); do remplacements="$remplacements --replace $m=$m@latest"; done; \
    # shellcheck disable=SC2086
    xcaddy build "v${CADDY_VERSION}" --output /caddy $remplacements; \
    /caddy version; \
    go version -m /caddy | head -3

FROM ${ALPINE_IMAGE}
ARG CADDY_VERSION
ARG REVISION=inconnue
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates libcap mailcap \
 && mkdir -p /config/caddy /data/caddy /etc/caddy /usr/share/caddy \
 && chmod 1777 /config/caddy /data/caddy
COPY --from=construire /caddy /usr/bin/caddy
RUN setcap cap_net_bind_service=+ep /usr/bin/caddy && chmod 0755 /usr/bin/caddy && caddy version
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
LABEL org.opencontainers.image.title="fidwastafid-caddy" \
      org.opencontainers.image.version="v${CADDY_VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.source="https://github.com/Flakpak/fidwastafid" \
      org.opencontainers.image.licenses="Apache-2.0"
EXPOSE 80 443 443/udp
WORKDIR /srv
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
