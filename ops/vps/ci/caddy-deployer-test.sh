#!/usr/bin/env bash
# caddy-deployer-test.sh — essais de fws-caddy-deployer (SEC-AUTO-1) avec cosign, docker, openssl simulés :
#   signature invalide refusée ; configuration invalide refusée SANS arrêter l'ancien conteneur ; santé du 443 en échec =
#   retour arrière automatique ; installation réussie ; fenêtre interdite = report ; autre série refusée ;
#   digest déjà échoué = aucune nouvelle tentative. Aucun réseau, aucun vrai conteneur, aucun message Discord réel.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; [ -f "$T/sortie" ] && { echo "--- sortie du déployeur :"; cat "$T/sortie"; }; [ -f "$T/appels" ] && { echo "--- appels :"; cat "$T/appels"; }; [ -f "$T/alertes" ] && { echo "--- alertes :"; cat "$T/alertes"; }; exit 1; }

mkdir -p "$T/bin" "$T/etc" "$T/etat"
printf 'CADDY_SERIE=2.11\n' > "$T/etc/caddy-version.env"
NOUVEAU_DIGEST="sha256:$(printf 'b%.0s' $(seq 1 64))"
ANCIEN_ID="sha256:$(printf '1%.0s' $(seq 1 64))"

# --- simulations ---------------------------------------------------------------------------------------
cat > "$T/bin/cosign" <<'SH'
#!/usr/bin/env bash
echo "cosign $*" >> "$FWS_T/appels"
[ "${SIGNATURE_RC:-0}" -eq 0 ] || { echo "Error: no matching signatures" >&2; exit 1; }
printf '[{"critical":{"image":{"docker-manifest-digest":"%s"}}}]\n' "$NOUVEAU_DIGEST"
SH
cat > "$T/bin/docker" <<'SH'
#!/usr/bin/env bash
echo "docker $*" >> "$FWS_T/appels"
etat() { cat "$FWS_T/image-$1" 2>/dev/null || true; }
case "$1" in
  pull) exit "${PULL_RC:-0}" ;;
  run)
    case "$*" in
      *"caddy version") [ "${VERSION_RC:-0}" -eq 0 ] || echo "exec /usr/bin/caddy: operation not permitted" >&2; exit "${VERSION_RC:-0}" ;;
      *) [ ! -e "$FWS_T/validate" ] || cat "$FWS_T/validate" >&2; exit "${VALIDATE_RC:-0}" ;;
    esac ;;
  logs) exit 0 ;;
  tag)
    src="$2"; case "$src" in fws-caddy:*) src="$(etat "${src#fws-caddy:}")" ;; esac
    dst="$3"; printf '%s' "$src" > "$FWS_T/image-${dst#fws-caddy:}"; echo "TAG ${dst} <- ${src}" >> "$FWS_T/appels"; exit 0 ;;
  image)
    # docker image inspect [-f {{.Id}}] fws-caddy:actuel|precedent
    ref="${*: -1}"; v="$(etat "${ref#fws-caddy:}")"
    [ -n "$v" ] || exit 1
    case "$*" in *"-f"*) echo "$v" ;; esac; exit 0 ;;
  inspect)
    case "$*" in
      *Labels*) echo "${LABEL_VERSION:-v2.11.10}" ;;
      *State.Running*) echo true ;;
      *RestartCount*)
        # identifiant, heure de démarrage, nombre de redémarrages. FUGACE : la valeur qui change chaque seconde, sur la nouvelle image
        # seulement, ou sur les deux avec FUGACE_PARTOUT=1 ; le 443, lui, répond toujours
        id=abc; heure=h0; nombre=0; s="$(date +%s)"
        if [ "${FUGACE_PARTOUT:-0}" = 1 ] || grep -q "$NOUVEAU_DIGEST" "$FWS_T/image-actuel" 2>/dev/null; then
          case "${FUGACE:-}" in identifiant) id="$s" ;; heure) heure="$s" ;; nombre) nombre="$s" ;; esac
        fi
        echo "$id $heure $nombre" ;;
    esac; exit 0 ;;
  compose) echo "COMPOSE-UP actuel=$(etat actuel)" >> "$FWS_T/appels"; exit 0 ;;
esac
SH
cat > "$T/bin/openssl" <<'SH'
#!/usr/bin/env bash
# s_client : présente un certificat sauf si l'image en service est l'image « mauvaise » ; x509 : affiche le sujet. Code 1 dans les deux
# cas, comme le vrai quand Caddy exige un certificat client (journal GitHub du 24/12/2026 : « alert certificate required »)
case "$1" in
  s_client) if [ "${SANTE_KO_SUR_NOUVELLE:-0}" = 1 ] && grep -q "$NOUVEAU_DIGEST" "$FWS_T/image-actuel" 2>/dev/null; then :; else echo CERT; fi; exit 1 ;;
  x509) read -r _ && echo "subject=CN = fidwastafid.com" ;;
esac
SH
printf '#!/bin/sh\nexit 7\n' > "$T/bin/curl"   # PRIVE-1 : aucun appel réseau pour expliquer l'échec simulé
printf '#!/bin/sh\nexit 0\n' > "$T/bin/flock"
printf '#!/bin/sh\nexit 0\n' > "$T/bin/logger"
printf '#!/bin/sh\nexit 0\n' > "$T/bin/sleep"
printf '#!/bin/sh\nprintf "%%s\\n" "$*" >> "$FWS_T/alertes"\n' > "$T/alerte"
cat > "$T/fenetres" <<'SH'
#!/bin/sh
[ "${FENETRE_INTERDITE:-0}" = 1 ] && { echo "fenêtre interdite : pipeline(04:30-06:45)"; exit 0; }
exit 1
SH
chmod +x "$T"/bin/* "$T/alerte" "$T/fenetres"

lancer() { # variables d'environnement données par l'appelant ; renvoie le code de sortie du déployeur
  : > "$T/appels"; : > "$T/alertes"
  FWS_T="$T" NOUVEAU_DIGEST="$NOUVEAU_DIGEST" FWS_PATH="$T/bin:$PATH" FWS_ETC="$T/etc" FWS_ETAT="$T/etat" FWS_FENETRES="$T/fenetres" \
    FWS_ALERTE="$T/alerte" FWS_VERROU="$T/verrou" FWS_SANTE_SECONDES=5 FWS_STABLE_SECONDES=1 FWS_PAUSE=0 bash bin/fws-caddy-deployer >"$T/sortie" 2>&1
}
etat_initial() { rm -f "$T/etat/caddy-image.env" "$T/etat/caddy-image-echec" "$T"/image-*; printf '%s' "$ANCIEN_ID" > "$T/image-actuel"; }
n_appels() { grep -c -- "$1" "$T/appels" || true; }

# 1. signature invalide : rien n'est téléchargé ni installé
etat_initial
SIGNATURE_RC=1 lancer && ko "signature invalide acceptée"
[ "$(n_appels 'cosign verify')" -eq 1 ] && ok "signature invalide : cosign a bien été interrogé" || ko "cosign non appelé : l'essai ne prouve rien"
[ "$(n_appels 'docker pull')" -eq 0 ] && [ "$(n_appels COMPOSE-UP)" -eq 0 ] && [ "$(n_appels 'TAG ')" -eq 0 ] && ok "signature invalide : refusée, rien téléchargé, rien installé" || ko "signature invalide : des actions ont eu lieu"
[ "$(cat "$T/image-actuel")" = "$ANCIEN_ID" ] && ok "signature invalide : l'image en service n'a pas bougé" || ko "image en service modifiée"

# 2. configuration invalide : refusée avant l'arrêt de l'ancien conteneur
etat_initial
VALIDATE_RC=1 lancer && ko "configuration invalide acceptée"
[ "$(n_appels COMPOSE-UP)" -eq 0 ] && [ "$(n_appels 'TAG ')" -eq 0 ] && ok "configuration invalide : refusée sans arrêter ni recréer le conteneur (aucune coupure)" || ko "configuration invalide : conteneur touché"
grep -q 'la CONFIGURATION est invalide' "$T/alertes" && ok "configuration invalide : alerte envoyée, elle met la configuration en cause" || ko "pas d'alerte"
[ "$(head -n 1 "$T/etat/caddy-image-echec")" = "$NOUVEAU_DIGEST" ] && ok "configuration invalide : digest noté, pas de nouvelle tentative en boucle" || ko "digest non noté"
lancer || true
[ "$(n_appels 'docker pull')" -eq 0 ] && ok "digest déjà échoué : aucune nouvelle tentative" || ko "nouvelle tentative sur un digest échoué"

# 3. santé du 443 en échec : retour arrière automatique
etat_initial
SANTE_KO_SUR_NOUVELLE=1 lancer && ko "installation déclarée réussie alors que la santé est KO"
[ "$(n_appels COMPOSE-UP)" -eq 2 ] && ok "santé KO : le conteneur est recréé deux fois (nouvelle image, puis retour arrière)" || ko "recréations inattendues ($(n_appels COMPOSE-UP))"
[ "$(cat "$T/image-actuel")" = "$ANCIEN_ID" ] && ok "santé KO : l'étiquette en service est revenue à l'image précédente" || ko "pas de retour à l'image précédente"
grep -q 'retour automatique à la version précédente' "$T/alertes" && ok "santé KO : message Discord de retour arrière" || ko "pas de message de retour arrière"
[ ! -f "$T/etat/caddy-image.env" ] && ok "santé KO : la nouvelle image n'est pas notée comme en service" || ko "image notée en service"

# 4. installation réussie
etat_initial
lancer || ko "installation réussie refusée ($(cat "$T/sortie"))"
[ "$(cat "$T/image-actuel")" = "ghcr.io/flakpak/fidwastafid-caddy@$NOUVEAU_DIGEST" ] && ok "installation : l'étiquette en service pointe sur le nouveau condensat" || ko "étiquette inchangée"
grep -q "CADDY_IMAGE=ghcr.io/flakpak/fidwastafid-caddy@$NOUVEAU_DIGEST" "$T/etat/caddy-image.env" && grep -q 'Caddy v2.11.10 installé' "$T/alertes" && ok "installation : noté en service, message Discord" || ko "état ou message manquant"
[ "$(n_appels 'caddy validate')" -eq 1 ] && ok "installation : configuration validée avec la nouvelle image avant l'arrêt de l'ancienne" || ko "pas de validation"
lancer || true
[ "$(n_appels 'docker pull')" -eq 0 ] && ok "digest déjà en service : rien à faire" || ko "réinstallation inutile"

# 5. fenêtre interdite
etat_initial
FENETRE_INTERDITE=1 lancer || ko "le report d'une installation ne doit pas être une erreur"
[ "$(n_appels 'docker pull')" -eq 0 ] && [ "$(n_appels COMPOSE-UP)" -eq 0 ] && grep -q 'reportée' "$T/sortie" && ok "fenêtre interdite : installation reportée, rien n'est tiré ni recréé" || ko "action pendant une fenêtre interdite"

# 6. autre série
etat_initial
LABEL_VERSION=v2.12.0 lancer && ko "autre série acceptée"
[ "$(n_appels COMPOSE-UP)" -eq 0 ] && grep -q 'hors de la série 2.11' "$T/alertes" && ok "autre série : refusée, message seulement" || ko "autre série installée"

# 7. maintenance active ou bascule en cours : aucune installation, journal seulement, aucune alerte, aucun échec
etat_initial
mkdir -p "$T/etc/maintenance"; : > "$T/etc/maintenance/actif"
lancer || ko "le report pour maintenance ne doit pas être une erreur"
[ "$(n_appels 'cosign verify')" -eq 0 ] && [ "$(n_appels 'docker pull')" -eq 0 ] && [ "$(n_appels COMPOSE-UP)" -eq 0 ] && [ "$(n_appels 'TAG ')" -eq 0 ] \
  && grep -q 'maintenance active' "$T/sortie" && [ ! -s "$T/alertes" ] && ok "maintenance active : rien n'est vérifié, tiré ni recréé, journal seulement, aucune alerte" || ko "action ou alerte pendant la maintenance"
rm -f "$T/etc/maintenance/actif"
mkdir -p "$T/etat/bascule"; echo serveur-gele > "$T/etat/bascule/etat"
lancer || ko "le report pour bascule ne doit pas être une erreur"
[ "$(n_appels 'cosign verify')" -eq 0 ] && [ "$(n_appels 'docker pull')" -eq 0 ] && [ "$(n_appels COMPOSE-UP)" -eq 0 ] \
  && grep -q 'bascule en cours' "$T/sortie" && [ ! -s "$T/alertes" ] && ok "bascule en cours : rien n'est vérifié, tiré ni recréé, journal seulement, aucune alerte" || ko "action ou alerte pendant la bascule"
echo reouverte > "$T/etat/bascule/etat"
lancer || ko "installation refusée après la bascule ($(cat "$T/sortie"))"
[ "$(n_appels 'cosign verify')" -eq 1 ] && [ "$(n_appels COMPOSE-UP)" -eq 1 ] && ok "témoin : maintenance levée et bascule terminée, l'installation reprend au passage suivant" || ko "l'installation ne reprend pas"

# 8. options du conteneur de validation : NET_BIND_SERVICE obligatoire (binaire avec setcap, vu en production le 21/12/2026)
etat_initial
lancer || ko "installation refusée ($(cat "$T/sortie"))"
grep -E '^docker run ' "$T/appels" | grep -q -- '--cap-drop ALL --cap-add NET_BIND_SERVICE' && ok "validation : conteneur jetable lancé avec --cap-add NET_BIND_SERVICE" || ko "validation sans NET_BIND_SERVICE"

# 9. CADDY-4 : la raison d'un refus est au journal, sans secret ; le message Discord dit ce qui est en cause
etat_initial
VERSION_RC=255 lancer && ko "image qui ne s'exécute pas acceptée"
grep -q "l'IMAGE ne s'exécute pas" "$T/alertes" && ! grep -q 'CONFIGURATION' "$T/alertes" && grep -q '| exec /usr/bin/caddy: operation not permitted' "$T/sortie" \
  && [ "$(n_appels 'caddy validate')" -eq 0 ] && ok "image qui ne s'exécute pas : dit sur Discord, raison au journal" || ko "image en cause non dite"
SENTINELLE="$(printf 'QUJD%.0s' $(seq 1 16))"
{ echo '{"level":"info","msg":"using config from file"}'
  printf -- '-----BEGIN PRIVATE KEY-----\n%s\nQUJDcourte=\n-----END PRIVATE KEY-----\n' "$SENTINELLE"
  echo "{\"level\":\"error\",\"msg\":\"cle $SENTINELLE refusee\"}"
  echo '{"level":"error","msg":"adapting config using caddyfile: /etc/caddy/Caddyfile:9: unrecognized directive: xyz"}'; } > "$T/validate"
etat_initial
VALIDATE_RC=1 lancer && ko "configuration invalide acceptée"
grep -q '| .*unrecognized directive: xyz' "$T/sortie" && ok "configuration invalide : raison donnée par Caddy au journal" || ko "raison absente"
! grep -qE 'QUJD|PRIVATE KEY|"level":"info"' "$T/sortie" "$T/alertes" && grep -q 'cle \[masqué\] refusee' "$T/sortie" && ok "aucune clé dans le journal ni dans le message" || ko "fuite dans le journal"
etat_initial
VALIDATE_RC=125 lancer && ko "conteneur d'essai non lancé accepté"
grep -q "l'IMAGE ne s'exécute pas" "$T/alertes" && ok "conteneur de validation non lancé (code 125) : la configuration n'est pas accusée" || ko "configuration accusée à tort"

# 10. CADDY-4 : un refus à la validation est réessayé quand sa cause a pu changer, et seulement alors
mkdir -p "$T/etc/secrets"
for f in compose.yml Caddyfile cloudflare-aop-ca.pem secrets/origine-cert secrets/origine-cle; do echo v1 > "$T/etc/$f"; done
etat_initial
VALIDATE_RC=1 lancer && ko "configuration invalide acceptée"
lancer || ko "passage suivant en erreur"
[ "$(n_appels 'docker pull')" -eq 0 ] && [ ! -s "$T/alertes" ] && ok "refus noté, rien de changé : ni nouvelle tentative ni nouvelle alerte" || ko "nouvelle tentative sans changement"
echo v2 > "$T/etc/Caddyfile"
lancer || ko "installation refusée après correction"
[ "$(n_appels COMPOSE-UP)" -eq 1 ] && ok "Caddyfile corrigé : la même image est réessayée et installée" || ko "image jamais réessayée"
etat_initial; printf '%s\n' "$NOUVEAU_DIGEST" > "$T/etat/caddy-image-echec"
lancer || ko "installation refusée"
[ "$(n_appels COMPOSE-UP)" -eq 1 ] && ok "refus noté avant CADDY-4 (état du serveur le 23/12/2026) : réessayé" || ko "l'image refusée resterait bloquée"
etat_initial
SANTE_KO_SUR_NOUVELLE=1 lancer && ko "installation déclarée réussie"
echo v3 > "$T/etc/Caddyfile"; lancer || ko "passage suivant en erreur"
[ "$(n_appels 'docker pull')" -eq 0 ] && ok "échec après installation (443 hors service) : jamais réessayé, même si la configuration change" || ko "nouvelle coupure possible"

# 11. Caddy répond, puis redémarre en boucle : jamais « installé », quel que soit l'élément qui le montre
for f in identifiant heure nombre; do
  etat_initial
  FUGACE=$f lancer && ko "Caddy qui redémarre en boucle ($f) déclaré installé"
  [ "$(n_appels COMPOSE-UP)" -eq 2 ] && [ "$(cat "$T/image-actuel")" = "$ANCIEN_ID" ] && [ ! -f "$T/etat/caddy-image.env" ] \
    && grep -q 'retour automatique à la version précédente' "$T/alertes" && ok "443 correct mais conteneur instable ($f) : refusé, retour automatique annoncé" || ko "pas de retour automatique ($f)"
done
etat_initial
FUGACE=nombre FUGACE_PARTOUT=1 lancer && ko "installation déclarée réussie"
grep -q 'intervention nécessaire' "$T/alertes" && ! grep -q 'site en service' "$T/alertes" && ok "ancienne version instable elle aussi après le retour : intervention demandée" || ko "retour annoncé à tort"
grep -q '^STABLE_SECONDES="${FWS_STABLE_SECONDES:-20}"$' bin/fws-caddy-deployer && ok "durée de stabilité : 20 s par défaut" || ko "durée par défaut changée"

echo "caddy-deployer : tout est passé"
