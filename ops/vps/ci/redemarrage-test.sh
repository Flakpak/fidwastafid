#!/usr/bin/env bash
# redemarrage-test.sh — essais de REDEM-1, sans réseau ni secret :
#   fws-sante-memoire : apparition, répétition, rappel à 24 h, nouvelle anomalie, pourcentage qui varie, fin, envoi en échec ;
#   fws-redemarrer : refus pendant une sauvegarde (et un déploiement, une restauration, une recette), rien si
#   reboot-required est absent, planification sinon, aucun double redémarrage planifié.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
T="$(mktemp -d)"
trap 'kill "${PID:-0}" 2>/dev/null || true; rm -rf "$T"' EXIT
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; exit 1; }
nb_alertes() { if [ -f "$T/alertes" ]; then wc -l < "$T/alertes"; else echo 0; fi; }

# --- fausse alerte : journalise le message ; en échec si $T/alerte-ko existe
cat > "$T/alerte" <<SH
#!/bin/sh
[ ! -e "$T/alerte-ko" ] || exit 1
printf '%s\n' "\$(printf '%s' "\$*" | tr '\n' '|')" >> "$T/alertes"
SH
chmod +x "$T/alerte"

# === 1. mémoire des anomalies
sed -e "s#^MEMOIRE_DIR=.*#MEMOIRE_DIR=$T/etat#" -e "s#^ALERTE_CMD=.*#ALERTE_CMD=$T/alerte#" bin/fws-sante-memoire > "$T/memoire.sh"
# shellcheck source=/dev/null
. "$T/memoire.sh"
H0=1800000000
# shellcheck disable=SC2034  # ANOM est lue par memoire_anomalies
passage() { # passage <heure> <clé=texte>... ; renvoie le code de memoire_anomalies
  local h="$1"; shift; ANOM=()
  local c; for c in "$@"; do ANOM["${c%%=*}"]="${c#*=}"; done
  memoire_anomalies "$h"
}
passage "$H0" || ko "premier passage sans anomalie"
[ "$(nb_alertes)" -eq 0 ] && ok "aucune anomalie : aucun message" || ko "message sans anomalie"

passage "$H0" "disque:/=disque / à 85 %" || ko "apparition"
[ "$(nb_alertes)" -eq 1 ] && grep -q '⚠️ Santé : disque / à 85 %' "$T/alertes" && ok "apparition : signalée tout de suite" || ko "apparition non signalée"

passage $((H0 + 900)) "disque:/=disque / à 85 %" || ko "répétition"
passage $((H0 + 1800)) "disque:/=disque / à 91 %" || ko "pourcentage"
[ "$(nb_alertes)" -eq 1 ] && ok "répétition et pourcentage qui varie : aucun nouveau message" || ko "message en double ($(nb_alertes))"

passage $((H0 + 3600)) "disque:/=disque / à 91 %" "tailscale=Tailscale non connecté" || ko "nouvelle anomalie"
[ "$(nb_alertes)" -eq 2 ] && tail -n1 "$T/alertes" | grep -q 'Tailscale non connecté' && ! tail -n1 "$T/alertes" | grep -q 'disque' && ok "nouvelle anomalie : signalée tout de suite, sans répéter l'autre" || ko "nouvelle anomalie"

passage $((H0 + 86399)) "disque:/=disque / à 91 %" "tailscale=Tailscale non connecté" || ko "avant 24 h"
[ "$(nb_alertes)" -eq 2 ] && ok "avant 24 h : pas de rappel" || ko "rappel trop tôt"
passage $((H0 + 86400)) "disque:/=disque / à 91 %" "tailscale=Tailscale non connecté" || ko "rappel"
[ "$(nb_alertes)" -eq 3 ] && tail -n1 "$T/alertes" | grep -q '🔁 Rappel' && tail -n1 "$T/alertes" | grep -q 'disque' && ! tail -n1 "$T/alertes" | grep -q 'Tailscale' && ok "rappel à 24 h pour l'anomalie la plus ancienne seulement" || ko "rappel"

passage $((H0 + 86500)) "tailscale=Tailscale non connecté" || ko "fin"
[ "$(nb_alertes)" -eq 4 ] && tail -n1 "$T/alertes" | grep -q "✅ Fin d'anomalie : disque / à 91 %" && ok "fin d'anomalie annoncée" || ko "fin non annoncée"
passage $((H0 + 86600)) "tailscale=Tailscale non connecté" || ko "après la fin"
[ "$(nb_alertes)" -eq 4 ] && ok "la fin n'est annoncée qu'une fois" || ko "fin répétée"

touch "$T/alerte-ko"
if passage $((H0 + 90000)) "tailscale=Tailscale non connecté" "nft=table nftables inet fws absente"; then ko "l'échec d'envoi doit sortir en erreur"; else ok "envoi en échec : code d'erreur"; fi
[ "$(nb_alertes)" -eq 4 ] && [ ! -f "$T/etat/nft.etat" ] && ok "envoi en échec : l'anomalie n'est pas marquée signalée" || ko "marquée à tort"
rm -f "$T/alerte-ko"
passage $((H0 + 90900)) "tailscale=Tailscale non connecté" "nft=table nftables inet fws absente" || ko "reprise"
[ "$(nb_alertes)" -eq 5 ] && tail -n1 "$T/alertes" | grep -q 'nftables' && ok "après l'échec : signalée au passage suivant" || ko "reprise de l'envoi"
touch "$T/alerte-ko"
passage $((H0 + 91000)) "tailscale=Tailscale non connecté" && ko "fin avec envoi en échec" || true
[ -f "$T/etat/nft.etat" ] && ok "fin avec envoi en échec : la mémoire est conservée, la fin sera annoncée ensuite" || ko "mémoire perdue"
rm -f "$T/alerte-ko"

# === 2. fws-redemarrer
mkdir -p "$T/verrous" "$T/bin" "$T/run"
printf '#!/bin/sh\necho "SHUTDOWN $*" >> %s/shutdown.log\nprintf "USEC=1\\nMODE=reboot\\n" > %s/run/scheduled\n' "$T" "$T" > "$T/bin/shutdown"
chmod +x "$T/bin/shutdown"
sed -e "s#^VERROUS=.*#VERROUS=$T/verrous#" -e "s#^REBOOT=.*#REBOOT=$T/reboot-required#" -e "s#^PLANIFIE=.*#PLANIFIE=$T/run/scheduled#" \
    -e "s#^ALERTE=.*#ALERTE=$T/alerte#" -e "s#^export PATH=.*#export PATH=$T/bin:/usr/sbin:/usr/bin:/sbin:/bin#" \
    -e 's#logger -t fws-redemarrer -- "\$\*"; ##' bin/fws-redemarrer > "$T/redemarrer"
: > "$T/alertes"; rm -f "$T/shutdown.log" "$T/run/scheduled"
av() { bash "$T/redemarrer" "$@"; }

av si-necessaire >/dev/null && [ ! -f "$T/shutdown.log" ] && ok "si-necessaire sans reboot-required : rien" || ko "si-necessaire sans fichier"
if av bidon >/dev/null 2>&1; then ko "argument hors liste accepté"; else ok "argument hors liste refusé"; fi

for v in fws-sauvegarde fws-deployer fws-restaurer fws-recette; do
  ( exec 9>"$T/verrous/$v.lock"; flock -n 9; sleep 4 ) & PID=$!
  sleep 0.5
  code=0; av maintenant >/dev/null 2>&1 || code=$?
  [ "$code" -eq 3 ] && [ ! -f "$T/shutdown.log" ] && [ "$(nb_alertes)" -eq 0 ] && ok "refus pendant $v (code 3, rien planifié, aucun message)" || ko "pas de refus pendant $v (code $code)"
  wait "$PID" 2>/dev/null || true
done

touch "$T/reboot-required"
av si-necessaire >/dev/null && grep -q 'SHUTDOWN -r +1' "$T/shutdown.log" && ok "si-necessaire avec reboot-required : redémarrage dans 1 minute" || ko "planification"
[ "$(nb_alertes)" -eq 1 ] && grep -q 'Redémarrage du serveur dans 1 minute' "$T/alertes" && ok "message Discord envoyé avant le redémarrage" || ko "message Discord"
av maintenant >/dev/null && [ "$(wc -l < "$T/shutdown.log")" -eq 1 ] && ok "redémarrage déjà planifié : pas de second ordre" || ko "double planification"
echo "Tous les tests passent"
