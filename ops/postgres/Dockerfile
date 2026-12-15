# Image PostgreSQL 17 + pg_cron (REC-1) : recette, puis base de production au lot DATA-4.
# Bases épinglées par condensat. Mise à jour : changer les condensats ici (PR) ; la CI reconstruit,
# analyse (Trivy bloquant) et signe.

# gosu (lanceur de l'entrée de l'image officielle) recompilé avec un Go à jour : le binaire fourni
# par l'image officielle embarque une bibliothèque standard Go ancienne (alertes Trivy HIGH/CRITICAL).
FROM golang:1.27-trixie@sha256:0927a69e8e51ee2a7c8a9eebd81faf0dc9b363f3192a7e84f8c9b41635565f3c AS gosu
RUN CGO_ENABLED=0 GOBIN=/out go install -trimpath -ldflags="-s -w" github.com/tianon/gosu@1.19

FROM postgres:17-trixie@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9

# correctifs Debian publiés depuis la construction de l'image officielle (libc, OpenSSL) + pg_cron
RUN apt-get update \
 && apt-get -y --no-install-recommends upgrade \
 && apt-get install -y --no-install-recommends postgresql-17-cron \
 && rm -rf /var/lib/apt/lists/*
COPY --from=gosu /out/gosu /usr/local/bin/gosu

# pg_cron doit être préchargée ; la base qui porte les tâches est fixée à l'exécution (cron.database_name).
CMD ["postgres", "-c", "shared_preload_libraries=pg_cron"]
