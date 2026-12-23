#!/usr/bin/env bash
# Essai de « fws-taches activer » relancé sur un serveur DÉJÀ ACTIF (runner CI, jamais le serveur), avec le VRAI systemd du runner.
# Départ : l'état du serveur au 22/12/2026 (fws-taches et unités du commit 0bf00cd, 8 minuteries et 6 tâches pg_cron actives).
# Prouve : 3 minuteries ajoutées, les 8 autres ni arrêtées ni relancées, mêmes 6 tâches (mêmes numéros), aucun service lancé, donc
# aucun pipeline déclenché. Les commandes des services sont remplacées par « true » : aucun appel possible. Lancé par base-test.sh.
set -euo pipefail
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
[ -d /run/systemd/system ] || { echo "systemd absent : essai impossible" >&2; exit 2; }
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
ORIGINE=0bf00cd63d58d01a571a29b1f39afb3203cf5c24
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UNITES=/etc/systemd/system
tmp="$(mktemp -d)"
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
sql() { psqlb -At -c "$1"; }
minuteries() { sed -n "s/^TIMERS=(\(.*\))$/\1/p" "$1" | tr -d "'" | tr ' ' '\n'; }
nettoyer() {
  local t
  for t in $(minuteries "$ici/../bin/fws-taches"); do systemctl disable --now "$t.timer" >/dev/null 2>&1 || true; rm -f "${UNITES:?}/${t:?}.timer"; done
  rm -f "${UNITES:?}/fws-taches@.service" "${UNITES:?}/fws-images-sauvegarde.service" "${UNITES:?}/fws-sonde-site.service"
  systemctl daemon-reload
}
trap nettoyer EXIT
installer_unites() { # dossier des unités, minuteries...
  local d="$1" s; shift
  local t; for t in "$@"; do install -m 0644 "$d/$t.timer" "$UNITES/$t.timer"; done
  for s in fws-taches@.service fws-images-sauvegarde.service fws-sonde-site.service; do
    [ ! -f "$d/$s" ] || sed -E 's#^ExecStart=.*#ExecStart=/usr/bin/true#' "$d/$s" > "$UNITES/$s"
  done
  systemctl daemon-reload
}
etat_minuteries() { local t; for t in $(cat "$tmp/anciennes"); do echo "$t $(systemctl show -p ActiveState,ActiveEnterTimestampMonotonic,InactiveEnterTimestampMonotonic,LastTriggerUSecMonotonic --value "$t.timer" | tr '\n' ' ')"; done; }
services_lances() { # services des tâches qui ont démarré depuis l'installation des unités
  local s; for s in pipeline controle resume purges espace purge-images purge-lignes securite surveillance; do
    [ "$(systemctl show -p ExecMainStartTimestampMonotonic --value "fws-taches@$s.service")" = "0" ] || echo "$s"; done
}

echo "== état de départ : serveur du 22/12/2026, tâches actives"
mkdir -p "$tmp/avant"
git archive "$ORIGINE" ops/vps/bin/fws-taches ops/vps/systemd | tar -x -C "$tmp/avant"
minuteries "$tmp/avant/ops/vps/bin/fws-taches" > "$tmp/anciennes"
[ "$(wc -l < "$tmp/anciennes")" = "8" ] || ko "8 minuteries attendues dans la version d'origine"
( umask 077; printf 'ghp_essai_ci_0000\n' > "$SECRETS/github-dispatch"; printf 'https://localhost:1/api/webhooks/1/essai\n' > "$SECRETS/discord-alerte" )
export FWS_CA_ESSAI=essai FWS_GITHUB_API=https://localhost:1
# shellcheck disable=SC2046
installer_unites "$tmp/avant/ops/vps/systemd" $(cat "$tmp/anciennes")
bash "$tmp/avant/ops/vps/bin/fws-taches" activer --supabase-desactive > "$tmp/s1" 2>&1 || { cat "$tmp/s1"; ko "activation d'origine en échec"; }
[ "$(sql "select count(*) from cron.job where active")" = "6" ] || ko "6 tâches attendues au départ"
sql "select jobid, jobname, schedule, command, username, active from cron.job order by jobid" > "$tmp/cron-avant"
ok "8 minuteries et 6 tâches pg_cron actives"

echo "== installation de la nouvelle version, puis activer relancé"
# shellcheck disable=SC2046
installer_unites "$ici/../systemd" $(minuteries "$ici/../bin/fws-taches")
sleep 2; etat_minuteries > "$tmp/m-avant"
grep -q active "$tmp/m-avant" || ko "minuteries d'origine inactives après l'installation"
services_lances > "$tmp/services-avant"
bash "$ici/../bin/fws-taches" activer --supabase-desactive > "$tmp/s2" 2>&1 || { cat "$tmp/s2"; ko "activer relancé en échec"; }
etat_minuteries > "$tmp/m-apres"; services_lances > "$tmp/services-apres"
sql "select jobid, jobname, schedule, command, username, active from cron.job order by jobid" > "$tmp/cron-apres"
# une échéance réelle (:00, :17, :30) peut tomber pendant l'essai : seul son dernier passage change, jamais son activation
if ! diff <(cut -d' ' -f1-4 "$tmp/m-avant") <(cut -d' ' -f1-4 "$tmp/m-apres"); then ko "une minuterie d'origine a été arrêtée ou relancée"; fi
ok "les 8 minuteries d'origine n'ont été ni arrêtées ni relancées"
diff "$tmp/cron-avant" "$tmp/cron-apres" || ko "les tâches pg_cron ont changé"
ok "toujours les 6 mêmes tâches pg_cron (mêmes numéros)"
nouvelles=0
for t in $(minuteries "$ici/../bin/fws-taches"); do
  systemctl is-enabled --quiet "$t.timer" && systemctl is-active --quiet "$t.timer" || ko "$t.timer non active après activer"
  grep -qx "$t" "$tmp/anciennes" || { nouvelles=$((nouvelles + 1)); echo "   ajoutée : $t"; }
done
[ "$nouvelles" = "3" ] || ko "$nouvelles minuteries ajoutées au lieu de 3"
ok "3 minuteries ajoutées, 11 actives"
for s in pipeline securite surveillance; do
  if grep -qx "$s" "$tmp/services-apres" && ! grep -qx "$s" "$tmp/services-avant"; then ko "activer a lancé fws-taches@$s"; fi
done
diff "$tmp/services-avant" "$tmp/services-apres" || echo "   (échéance réelle pendant l'essai)"
ok "aucun pipeline ni workflow déclenché par activer"

echo "== desactiver arrête les 11"
bash "$ici/../bin/fws-taches" desactiver > /dev/null
for t in $(minuteries "$ici/../bin/fws-taches"); do if systemctl is-active --quiet "$t.timer"; then ko "$t.timer encore active"; fi; done
[ "$(sql "select count(*) from cron.job")" = "0" ] || ko "tâches pg_cron restantes"
ok "11 minuteries et 6 tâches arrêtées"
sql "delete from cron.job_run_details" >/dev/null
rm -rf /var/lib/fidwastafid/taches "${SECRETS:?}/github-dispatch" "${SECRETS:?}/discord-alerte" "${tmp:?}"
echo "DEJA-ACTIVES|essai complet réussi"
