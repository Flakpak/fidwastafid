#!/bin/sh
# choisir-versions.sh — pour chaque bibliothèque de modules-a-relever.txt, la dernière version publiée depuis au moins
# SEUIL_HEURES heures (48 par défaut ; date de publication lue par `go list -m -json`). Une version plus récente n'est pas prise.
# Aucune version assez ancienne : la bibliothèque n'est pas listée, Caddy garde celle qu'il fixe.
# Sortie, une ligne par bibliothèque retenue : « module version date-de-publication ».
# Usage : choisir-versions.sh modules-a-relever.txt     (essais : FWS_MAINTENANT = secondes epoch)
set -eu
liste="$1"
seuil="${SEUIL_HEURES:-48}"
maintenant="${FWS_MAINTENANT:-$(date -u +%s)}"
limite="$(date -u -d "@$((maintenant - seuil * 3600))" +%Y-%m-%dT%H:%M:%SZ)"
limite19="$(printf '%s' "$limite" | cut -c1-19)"
grep -vE '^[[:space:]]*(#|$)' "$liste" | while read -r module; do
  retenue=""
  essais=0
  # versions publiées (sans préversion), de la plus récente à la plus ancienne
  for v in $(go list -m -versions "$module" | cut -d' ' -f2- | tr ' ' '\n' | grep -v -- '-' | sed '1!G;h;$!d'); do
    essais=$((essais + 1))
    [ "$essais" -le 20 ] || break
    date_pub="$(go list -m -json "$module@$v" | sed -n 's/^[[:space:]]*"Time":[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
    [ -n "$date_pub" ] || { echo "date de publication introuvable : $module@$v" >&2; exit 1; }
    # les dates sont en UTC, de forme fixe : la comparaison de textes est une comparaison de dates
    jour="$(printf '%s' "$date_pub" | cut -c1-19)"
    if [ "$(printf '%s\n%s\n' "$jour" "$limite19" | sort | head -n1)" = "$jour" ]; then
      retenue="$module $v $date_pub"
      break
    fi
  done
  if [ -n "$retenue" ]; then echo "$retenue"; else echo "aucune version de $module publiée depuis au moins ${seuil} h : version fixée par Caddy conservée" >&2; fi
done
