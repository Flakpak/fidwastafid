#!/usr/bin/env bash
# deployer-maintenance-test.sh — essai de fws-deployer (site) : aucun déploiement pendant la maintenance ni une bascule en
# cours (mêmes indicateurs que fws-maintenance et fws-bascule), journal seulement, aucune alerte, aucun échec ;
# témoin : sans maintenance ni bascule, le déployeur interroge bien cosign. cosign, docker, flock, logger simulés.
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

echo "deployer-maintenance : tout est passé"
