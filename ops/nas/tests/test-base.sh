#!/usr/bin/env bash
# Essai de recuperer-base.sh contre un serveur factice local (aucun réseau extérieur).
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
mkdir -p "$tmp/serveur/dump" "$tmp/serveur/wal" "$tmp/serveur/base" "$tmp/nas"
h="$(date -u +%Y%m%dT%H%M%SZ)"
for t in dump wal base; do printf 'age-encryption.org/v1\nessai %s\n' "$t" > "$tmp/serveur/$t/$t-$h.tar.age"; done
(cd "$tmp/serveur" && sha256sum dump/*.age wal/*.age base/*.age > MANIFESTE)
python3 -m http.server 8977 --bind 127.0.0.1 --directory "$tmp/serveur" > "$tmp/http.log" 2>&1 &
serveur=$!
trap 'kill "$serveur" 2>/dev/null || true' EXIT
sleep 1
lancer() { CONFIG=/dev/null FWS_SOURCE=http://127.0.0.1:8977 DOSSIER="$tmp/nas" PORTS_INTERDITS="$1" bash "$ICI/../recuperer-base.sh"; }

lancer "1 2"
[ "$(cd "$tmp/nas/base-serveur" && find . -name '*.tar.age' | wc -l)" = "3" ]
for t in dump wal base; do cmp "$tmp/serveur/$t/$t-$h.tar.age" "$tmp/nas/base-serveur/$t/$t-$h.tar.age"; done
[ "$(find "$tmp/nas/base-serveur-mensuel" -name '*.tar.age' | wc -l)" = "1" ]
grep -q 'GET /recu?fichier=dump/' "$tmp/http.log"
grep -q 'GET /controle?p1=ferme&p2=ferme' "$tmp/http.log"
# second passage : rien de neuf
sortie="$(lancer "1")"; grep -q 'OK : 0 nouvelle' <<<"$sortie"
# un port interdit joignable fait échouer
if lancer "8977"; then echo "KO : port ouvert non détecté"; exit 1; fi
# empreinte fausse : refusée
rm -f "$tmp/nas/base-serveur/wal/wal-$h.tar.age"
echo altere >> "$tmp/serveur/wal/wal-$h.tar.age"
if lancer "1"; then echo "KO : empreinte différente acceptée"; exit 1; fi
[ ! -e "$tmp/nas/base-serveur/wal/wal-$h.tar.age" ]
echo "NAS|récupération : essais réussis"
