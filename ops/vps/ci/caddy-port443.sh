# shellcheck shell=bash
# caddy-port443.sh — lu (source) par caddy-coupure.sh et caddy-validation-test.sh : Caddy sur le réseau de la machine GitHub (CI-443).
# Sur certaines machines, le programme « outbound-proxy » de GitHub écoute sur 127.0.0.2:443 (actions/runner-images, demande 15496).
# Linux refuse alors 443 sur TOUTES les adresses, ce que demande le Caddyfile de production. L'essai écoute donc sur 127.0.0.1
# seulement, par une ligne ajoutée à SA COPIE de la configuration. La production n'est pas concernée et ne change pas.

ecoute_locale() { # Caddyfile (copie d'essai) : ajoute « default_bind 127.0.0.1 » aux options globales, et rien d'autre
  local avant ecart
  avant="$(mktemp)"; cat "$1" > "$avant"
  awk '{ print } !fait && $0 == "{" { print "\tdefault_bind 127.0.0.1"; fait = 1 }' "$avant" > "$1"
  ecart="$(diff "$avant" "$1" | grep '^[<>]' || true)"
  rm -f "${avant:?}"
  [ "$ecart" = $'> \tdefault_bind 127.0.0.1' ] || { echo "ECHEC : écoute locale non posée dans la copie du Caddyfile" >&2; return 1; }
}

ecoutes_443() { sudo ss -Hltnp 'sport = :443'; }   # lecture seule, n'arrête aucun programme

port_443_libre() { # échoue, avec le nom du programme, si 127.0.0.1:443 est pris, seul ou avec toutes les adresses ; le reste est affiché
  local lignes l adresse genants="" voisins=""
  lignes="$(ecoutes_443)" || { echo "ECHEC : port 443 non contrôlé (ss en erreur)" >&2; return 1; }
  while read -r l; do
    [ -n "$l" ] || continue
    adresse="$(awk '{ print $4 }' <<<"$l")"; adresse="${adresse%:443}"; adresse="${adresse%%%*}"   # « 127.0.0.1%lo » : sans l'interface
    case "$adresse" in
      0.0.0.0 | '*' | '[::]' | 127.0.0.1 | '[::ffff:127.0.0.1]') genants+="$l"$'\n' ;;
      *) voisins+="$l"$'\n' ;;
    esac
  done <<<"$lignes"
  [ -z "$voisins" ] || printf 'Port 443 occupé sur une autre adresse, sans gêne pour cet essai :\n%s' "$voisins"
  [ -z "$genants" ] || { printf 'ECHEC : le port 443 est déjà occupé, Caddy ne peut pas démarrer. Occupé par :\n%s' "$genants" >&2; return 1; }
}

occuper_443() { # adresse : un programme d'essai y écoute sur 443, comme outbound-proxy ; numéro dans OCCUPANT, vide si l'adresse était déjà prise
  local f; f="$(mktemp)"
  OCCUPANT=""
  if awk '{ print $4 }' <<<"$(ecoutes_443)" | grep -xF "$1:443" >/dev/null; then rm -f "${f:?}"; return 0; fi
  # shellcheck disable=SC2024  # le fichier de sortie est à nous, sudo n'a pas à l'ouvrir
  sudo python3 -c 'import os, signal, socket, sys
s = socket.socket(socket.AF_INET6 if ":" in sys.argv[1] else socket.AF_INET); s.bind((sys.argv[1], 443)); s.listen()
print(os.getpid(), flush=True); signal.pause()' "$1" >"$f" 2>&1 </dev/null &
  for _ in $(seq 1 50); do [ -s "$f" ] && break; sleep 0.1; done
  OCCUPANT="$(head -n 1 "$f")"; rm -f "${f:?}"
  [[ "$OCCUPANT" =~ ^[0-9]+$ ]] || { OCCUPANT=""; echo "ECHEC : programme d'essai non démarré sur $1:443" >&2; return 1; }
}
liberer_443() { # numéro rendu par occuper_443 (vide : rien à arrêter, ce programme n'est pas le nôtre)
  [ -n "${1:-}" ] || return 0
  sudo kill "$1" 2>/dev/null || true
  for _ in $(seq 1 50); do sudo kill -0 "$1" 2>/dev/null || return 0; sleep 0.1; done
  echo "ECHEC : programme d'essai $1 toujours présent" >&2; return 1
}
