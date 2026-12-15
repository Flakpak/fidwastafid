# Image PostgreSQL 17 + pg_cron (REC-1) : recette, puis base de production au lot DATA-4.
# Base officielle épinglée par condensat (index multi-architectures, Debian 13 « trixie »).
# Mise à jour : changer le condensat ici (PR), la CI reconstruit, analyse (Trivy) et signe.
FROM postgres:17-trixie@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9

RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-17-cron \
 && rm -rf /var/lib/apt/lists/*

# pg_cron doit être préchargée ; la base qui porte les tâches est fixée à l'exécution (cron.database_name).
CMD ["postgres", "-c", "shared_preload_libraries=pg_cron"]
