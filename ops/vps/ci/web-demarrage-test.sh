#!/usr/bin/env bash
# Démarrage réel du site (image construite en CI) : STOCKAGE_IMAGES inconnu → le conteneur s'arrête en erreur, avec le motif ;
# valeur admise → le site répond, et /api/sante décrit base, authentification et stockage sans adresse ni secret.
#   usage : web-demarrage-test.sh <image>
set -euo pipefail
image="${1:?image}"
ko() { echo "KO : $*" >&2; docker logs essai-web 2>&1 | tail -n 20 >&2 || true; docker rm -f essai-web >/dev/null 2>&1 || true; exit 1; }
docker rm -f essai-web >/dev/null 2>&1 || true

echo "== STOCKAGE_IMAGES inconnu : le site refuse de démarrer"
docker run -d --name essai-web -e STOCKAGE_IMAGES=s3 -e DATABASE_URL=postgres://u:secret@127.0.0.1:1/x "$image" >/dev/null
for _ in $(seq 1 60); do
  [ "$(docker inspect -f '{{.State.Running}}' essai-web)" = "false" ] && break
  sleep 1
done
[ "$(docker inspect -f '{{.State.Running}}' essai-web)" = "false" ] || ko "le conteneur tourne encore avec STOCKAGE_IMAGES=s3"
[ "$(docker inspect -f '{{.State.ExitCode}}' essai-web)" != "0" ] || ko "arrêt en code 0"
docker logs essai-web 2>&1 | grep -q 'DÉMARRAGE REFUSÉ : STOCKAGE_IMAGES inconnu' || ko "motif du refus absent des journaux"
docker rm -f essai-web >/dev/null
echo "ok : refus de démarrer (code $(docker inspect -f '{{.State.ExitCode}}' essai-web 2>/dev/null || echo non-nul))"

echo "== valeur admise : le site démarre et décrit sa configuration"
docker run -d --name essai-web -p 3999:3000 -e STOCKAGE_IMAGES=disque -e DATABASE_URL=postgres://u:secret@172.30.21.10:1/x "$image" >/dev/null
for _ in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:3999/api/sante && break; sleep 1; done
corps="$(curl -s http://127.0.0.1:3999/api/sante)"
echo "$corps"
jq -e '.stockage_images == "disque" and .base_utilisee == "serveur" and (.auth_mode | type == "string")' <<<"$corps" >/dev/null || ko "/api/sante ne décrit pas la configuration"
grep -q '172\.30' <<<"$corps" && ko "adresse exposée"
grep -q 'secret' <<<"$corps" && ko "secret exposé"
docker rm -f essai-web >/dev/null
echo "WEB|démarrage|essai réussi"
