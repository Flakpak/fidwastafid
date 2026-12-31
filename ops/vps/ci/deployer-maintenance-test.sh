#!/usr/bin/env bash
# deployer-maintenance-test.sh — essai de fws-deployer (site) : aucun déploiement pendant la maintenance ni une bascule en
# cours (mêmes indicateurs que fws-maintenance et fws-bascule), journal seulement, aucune alerte, aucun échec ;
# témoin : sans maintenance ni bascule, le déployeur interroge bien cosign. cosign, docker, flock, logger simulés.
# DEPLOYEUR-1 (amendement 83) : image plus ancienne ou sans date refusée, une seule alerte ; plus récente ou même commit reconstruit
# installés ; téléchargement en échec réessayé, une alerte après 10 minutes puis un message de fin ; santé en échec = retour
# automatique, non réessayée ; --etiquette peut revenir en arrière.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; [ -f "$T/sortie" ] && { echo "--- sortie :"; cat "$T/sortie"; }; [ -f "$T/appels" ] && { echo "--- appels :"; cat "$T/appels"; }; exit 1; }

mkdir -p "$T/bin" "$T/etc" "$T/etat"
for c in cosign docker; do
  printf '#!/usr/bin/env bash\necho "%s $*" >> "$FWS_T/appels"\nexit 1\n' "$c" > "$T/bin/$c"
done
printf '#!/bin/sh\nexit 7\n' > "$T/bin/curl"   # PRIVE-1 : aucun appel réseau pour expliquer l'échec simulé
printf '#!/bin/sh\nexit 0\n' > "$T/bin/flock"
printf '#!/bin/sh\nexit 0\n' > "$T/bin/logger"
printf '#!/bin/sh\nprintf "%%s\\n" "$*" >> "$FWS_T/alertes"\n' > "$T/alerte"
chmod +x "$T"/bin/* "$T/alerte"

lancer() { # renvoie le code du déployeur
  : > "$T/appels"; : > "$T/alertes"
  CI=true FWS_T="$T" FWS_PATH="$T/bin:$PATH" FWS_ETC="$T/etc" FWS_ETAT="$T/etat" FWS_VERROU="$T/verrou" FWS_ALERTE="$T/alerte" \
    bash bin/fws-deployer >"$T/sortie" 2>&1
}
n_appels() { grep -c -- "$1" "$T/appels" || true; }

# témoin : ni maintenance ni bascule : le déployeur va jusqu'à la vérification de la signature (simulée en échec : code 1)
lancer && ko "le témoin devait échouer sur la signature simulée"
[ "$(n_appels 'cosign verify')" -eq 1 ] && ok "témoin : sans maintenance ni bascule, la signature est vérifiée (l'essai prouve quelque chose)" || ko "cosign non appelé : l'essai ne prouve rien"

# maintenance active
mkdir -p "$T/etc/maintenance"; : > "$T/etc/maintenance/actif"
lancer || ko "le report pour maintenance ne doit pas être une erreur"
[ "$(n_appels 'cosign')" -eq 0 ] && [ "$(n_appels 'docker')" -eq 0 ] && grep -q 'maintenance active' "$T/sortie" && [ ! -s "$T/alertes" ] \
  && ok "maintenance active : ni signature, ni téléchargement, ni conteneur ; journal seulement, aucune alerte" || ko "action ou alerte pendant la maintenance"

# bascule en cours (état « serveur-gele », comme fws-bascule)
rm -f "$T/etc/maintenance/actif"
mkdir -p "$T/etat/bascule"; echo serveur-gele > "$T/etat/bascule/etat"
lancer || ko "le report pour bascule ne doit pas être une erreur"
[ "$(n_appels 'cosign')" -eq 0 ] && [ "$(n_appels 'docker')" -eq 0 ] && grep -q 'bascule en cours' "$T/sortie" && [ ! -s "$T/alertes" ] \
  && ok "bascule en cours : ni signature, ni téléchargement, ni conteneur ; journal seulement, aucune alerte" || ko "action ou alerte pendant la bascule"

# bascule terminée : le déployeur reprend au passage suivant
echo reouverte > "$T/etat/bascule/etat"
lancer && ko "le témoin final devait échouer sur la signature simulée"
[ "$(n_appels 'cosign verify')" -eq 1 ] && ok "bascule terminée : le déploiement reprend au passage suivant" || ko "le déploiement ne reprend pas"


# --- DEPLOYEUR-1 : choix de la version ----------------------------------------------------------------------------------
IMG=ghcr.io/flakpak/fidwastafid-web
cond() { printf 'sha256:%s' "$(printf "$1%.0s" $(seq 1 64))"; }
V1="$(cond a)"; V2="$(cond b)"; V2BIS="$(cond c)"; V3="$(cond d)"; SANSDATE="$(cond e)"; ZERO="$(cond f)"
cat > "$T/bin/cosign" <<'SH'
#!/usr/bin/env bash
echo "cosign $*" >> "$FWS_T/appels"
ref="${*: -1}"
printf '[{"critical":{"image":{"docker-manifest-digest":"%s"}}}]\n' "$(cat "$FWS_T/registre-${ref##*:}")"
SH
cat > "$T/bin/docker" <<'SH'
#!/usr/bin/env bash
echo "docker $*" >> "$FWS_T/appels"
ref="${*: -1}"
case "$1" in
  pull) [ ! -e "$FWS_T/introuvable" ] || { echo "failed to resolve reference" >&2; exit 1; } ;;
  image) cat "$FWS_T/date-${ref##*:}" 2>/dev/null || exit 1 ;;
  compose) case "$*" in *no-recreate*) ;; *) echo DEMARRE >> "$FWS_T/appels" ;; esac ;;
esac
SH
# /api/sante : en échec seulement si l'image notée en service est celle de « malade » ; ghcr.io : injoignable
cat > "$T/bin/curl" <<'SH'
#!/usr/bin/env bash
case "$*" in *api/sante*) ;; *) exit 7 ;; esac
[ ! -s "$FWS_T/malade" ] || ! grep -qf "$FWS_T/malade" "$FWS_T/etat/image.env" || exit 22
echo '{"ok":true,"commit":"essai"}'
SH
chmod +x "$T"/bin/*
echo 2026-12-29T13:14:08.637300734Z > "$T/date-${V1#*:}"
echo 2026-12-31T08:46:21.372937322Z > "$T/date-${V2#*:}"
echo 2026-12-31T09:20:00Z > "$T/date-${V2BIS#*:}"        # même commit que V2, reconstruit plus tard
echo 2026-12-31T12:30:52.849312003Z > "$T/date-${V3#*:}"
: > "$T/date-${SANSDATE#*:}"
echo 0001-01-01T00:00:00Z > "$T/date-${ZERO#*:}"
depart() { # condensat en service, condensat de :main
  rm -f "$T"/etat/image* "$T/introuvable" "$T/malade"
  echo "WEB_IMAGE=$IMG@$1" > "$T/etat/image.env"; echo "$2" > "$T/registre-main"
}
passage() { : > "$T/appels"; : > "$T/alertes"; CI=true FWS_T="$T" FWS_PATH="$T/bin:$PATH" FWS_ETC="$T/etc" FWS_ETAT="$T/etat" \
  FWS_VERROU="$T/verrou" FWS_ALERTE="$T/alerte" bash bin/fws-deployer "$@" >"$T/sortie" 2>&1; }
en_service() { [ "$(cat "$T/etat/image.env")" = "WEB_IMAGE=$IMG@$1" ]; }
alertes() { wc -l < "$T/alertes"; }
vieillir() { echo "$(($(date +%s) - $1)) $(cut -d' ' -f2 "$T/etat/image-telechargement")" > "$T/etat/image-telechargement"; }

depart "$V3" "$V1"
passage || ko "ancienne image : le refus doit rendre 0"
en_service "$V3" && [ "$(n_appels DEMARRE)" -eq 0 ] && [ "$(alertes)" -eq 1 ] && grep -q 'plus ancienne' "$T/alertes" \
  && ok "ancien contenu de :main : refusé, rien n'est changé, une alerte" || ko "ancienne image"
passage || ko "ancienne image, second passage : code non nul"
en_service "$V3" && [ "$(n_appels 'docker pull')" -eq 1 ] && [ "$(n_appels DEMARRE)" -eq 0 ] && [ "$(alertes)" -eq 0 ] \
  && ok "second passage : encore refusé, aucune seconde alerte" || ko "ancienne image, second passage"
echo "$V2" > "$T/registre-main"; passage || ko "autre ancienne image : code non nul"
en_service "$V3" && [ "$(alertes)" -eq 1 ] && ok "autre condensat ancien : sa propre alerte" || ko "autre condensat ancien"
for d in "$SANSDATE" "$ZERO"; do
  depart "$V3" "$d"; passage || ko "date illisible : code non nul"
  en_service "$V3" && [ "$(n_appels DEMARRE)" -eq 0 ] && grep -q 'illisible' "$T/alertes" && ok "date illisible : refusée, alerte" || ko "date illisible acceptée"
done
depart "$SANSDATE" "$V3"; passage || ko "date en service illisible : code non nul"
en_service "$SANSDATE" && [ "$(alertes)" -eq 1 ] && ok "date de la version en service illisible : refus, alerte" || ko "date en service illisible"

depart "$V2" "$V3"; passage || ko "image plus récente refusée"
en_service "$V3" && [ "$(n_appels DEMARRE)" -eq 1 ] && grep -q 'Site déployé' "$T/alertes" && ok "image plus récente : installée" || ko "image plus récente"
depart "$V2" "$V2BIS"; passage || ko "même commit reconstruit refusé"
en_service "$V2BIS" && ok "même commit reconstruit plus tard : installé" || ko "même commit reconstruit"
cp "$T/date-${V2#*:}" "$T/date-${V2BIS#*:}"; depart "$V2" "$V2BIS"; passage || ko "date égale refusée"
en_service "$V2BIS" && ok "date égale : installée" || ko "date égale"
depart "$V2" "$V3"; rm "$T/etat/image.env"; passage || ko "premier déploiement refusé"
en_service "$V3" && ok "premier déploiement (rien en service) : installé" || ko "premier déploiement"

depart "$V2" "$V3"; : > "$T/introuvable"
passage || ko "condensat introuvable : code non nul"
en_service "$V2" && [ ! -e "$T/etat/image-echec" ] && [ "$(alertes)" -eq 0 ] && ok "condensat introuvable : version gardée, image-echec non écrit, aucune alerte avant 10 minutes" || ko "condensat introuvable"
vieillir 540; passage; [ "$(n_appels 'docker pull')" -eq 1 ] && [ "$(alertes)" -eq 0 ] && ok "9 minutes : réessayé, toujours aucune alerte" || ko "alerte avant 10 minutes"
vieillir 600; passage; [ "$(alertes)" -eq 1 ] && grep -q 'en échec depuis 10 minutes' "$T/alertes" && ok "10 minutes : une alerte" || ko "pas d'alerte après 10 minutes"
vieillir 1200; passage; [ "$(n_appels 'docker pull')" -eq 1 ] && [ "$(alertes)" -eq 0 ] && ok "20 minutes : réessayé, aucune seconde alerte" || ko "seconde alerte"
rm "$T/introuvable"; passage || ko "condensat de nouveau disponible : non installé"
en_service "$V3" && grep -q 'fonctionne de nouveau' "$T/alertes" && [ ! -e "$T/etat/image-telechargement" ] && ok "condensat disponible : installé seul, message de fin" || ko "reprise du téléchargement"
depart "$V2" "$V3"; echo "$V3" > "$T/etat/image-echec"; passage || ko "ancien image-echec : code non nul"
en_service "$V3" && [ ! -e "$T/etat/image-echec" ] && ok "ancien image-echec (écrit après un téléchargement) : ne bloque pas" || ko "bloqué par un ancien image-echec"

# santé en échec : l'attente de 90 s est raccourcie dans une copie du script, rien d'autre n'y change
mkdir -p "$T/copie"; sed 's/attendre_sante 90/attendre_sante 1/' bin/fws-deployer > "$T/copie/fws-deployer"; cp bin/fws-github-commun "$T/copie/"
[ "$(diff bin/fws-deployer "$T/copie/fws-deployer" | grep -c '^>')" -eq 2 ] || ko "copie du script : deux attentes attendues"
printf '#!/bin/sh\nexec /bin/sleep 0.2\n' > "$T/bin/sleep"; chmod +x "$T/bin/sleep"
passage_court() { : > "$T/appels"; : > "$T/alertes"; CI=true FWS_T="$T" FWS_PATH="$T/bin:$PATH" FWS_ETC="$T/etc" FWS_ETAT="$T/etat" \
  FWS_VERROU="$T/verrou" FWS_ALERTE="$T/alerte" bash "$T/copie/fws-deployer" >"$T/sortie" 2>&1; }
depart "$V2" "$V3"; echo "$V3" > "$T/malade"
passage_court && ko "santé en échec déclarée réussie"
en_service "$V2" && [ "$(n_appels DEMARRE)" -eq 2 ] && grep -q "retour automatique à l'image précédente" "$T/alertes" && ok "santé en échec : retour automatique à l'image précédente, alerte" || ko "retour automatique"
passage_court || ko "santé en échec, passage suivant : code non nul"
en_service "$V2" && [ "$(n_appels 'docker pull')" -eq 0 ] && [ "$(alertes)" -eq 0 ] && ok "santé en échec : condensat non réessayé" || ko "condensat réessayé après un échec de santé"

depart "$V3" "$V3"; echo "$V1" > "$T/registre-ancienne"
passage --etiquette ancienne || ko "--etiquette ancienne refusée"
en_service "$V1" && [ "$(n_appels DEMARRE)" -eq 1 ] && ok "--etiquette : retour en arrière accepté" || ko "--etiquette ancienne"

echo "deployer-maintenance : tout est passé"
