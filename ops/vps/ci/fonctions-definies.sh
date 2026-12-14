#!/usr/bin/env bash
# fonctions-definies.sh — échoue si une fonction appelée dans ops/vps n'est définie nulle part.
# Heuristique : un mot en position de commande qui n'est ni une fonction définie dans ops/vps,
# ni un mot-clé ou une commande interne de bash, ni une commande de ci/commandes-externes.txt.
# Toute commande nouvelle doit donc être ajoutée à la liste, ou définie.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
liste_externes="ci/commandes-externes.txt"
fichiers=$(find . -type f \( -name '*.sh' -o -path './bin/*' \) -not -path './ci/*' | sort)

definies=$(for f in $fichiers; do
  grep -hoE '^[[:space:]]*(function[[:space:]]+)?[a-zA-Z_][a-zA-Z0-9_-]*[[:space:]]*\(\)' "$f" \
    | sed -E 's/^[[:space:]]*(function[[:space:]]+)?//; s/[[:space:]]*\(\)$//'
done | sort -u)

appelees=$(for f in $fichiers; do
  awk '
    heredoc != "" { if ($0 ~ "^[[:space:]]*" heredoc "$") heredoc = ""; next }
    suite == 1 { suite = ($0 ~ /\\[[:space:]]*$/) ? 1 : 0; next }
    /^[[:space:]]*#/ { next }
    {
      ligne = $0; suite = (ligne ~ /\\[[:space:]]*$/) ? 1 : 0
      if (match(ligne, /<<-?[[:space:]]*["\047]?[A-Za-z_]+["\047]?/)) {
        mot = substr(ligne, RSTART, RLENGTH); gsub(/<<-?[[:space:]]*["\047]?|["\047]/, "", mot); heredoc = mot
      }
      gsub(/\$\(\([^)]*\)\)/, "", ligne); gsub(/"[^"]*"/, "", ligne); gsub(/\047[^\047]*\047/, "", ligne)
      sub(/[[:space:]]#.*$/, "", ligne)
      gsub(/\$\(|`|&&|\|\||;|\||\{|\}|\(|\)/, "\n", ligne)
      n = split(ligne, morceaux, "\n")
      for (i = 1; i <= n; i++) {
        m = morceaux[i]; sub(/^[[:space:]!]+/, "", m)
        sub(/^(then|do|else|elif|if|while|until|time)[[:space:]]+/, "", m)
        split(m, mots, /[[:space:]]+/)
        if (mots[1] ~ /^[a-zA-Z_][a-zA-Z0-9_.-]*$/) print mots[1]
      }
    }' "$f"
done | sort -u)

internes=" if then else elif fi for while until do done case esac in function select time local return exit break continue shift set unset export readonly declare trap eval exec source cd echo printf read test true false : wait command type hash umask getopts let alias unalias "
manquantes=""
for nom in $appelees; do
  case "$internes" in *" $nom "*) continue ;; esac
  grep -qx -- "$nom" <<<"$definies" && continue
  grep -vE '^\s*(#|$)' "$liste_externes" | grep -qx -- "$nom" && continue
  manquantes="$manquantes $nom"
done
if [ -n "$manquantes" ]; then
  echo "Fonctions ou commandes appelées mais définies nulle part (ajouter la définition, ou la commande à ci/commandes-externes.txt) :" >&2
  printf '  %s\n' $manquantes >&2
  exit 1
fi
echo "OK : toutes les fonctions appelées sont définies ($(wc -l <<<"$definies") fonctions)"
