#!/usr/bin/env bash
# Unités systemd de ops/vps/systemd : syntaxe (systemd-analyze verify) et calendriers (systemd-analyze calendar),
# chaque « OnCalendar » étant comparé à la forme normalisée attendue de la liste ci-dessous. CI seulement.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../systemd"
command -v systemd-analyze >/dev/null || { echo "systemd-analyze absent" >&2; exit 2; }

# liste des horaires attendus (forme normalisée par systemd) ; toute minuterie à calendrier doit y figurer
declare -A ATTENDU=(
  [fws-audience.timer]='*-*-* 03:20:00 UTC'
  [fws-cloudflare.timer]='Sun *-*-* 04:20:00 Europe/Paris'
  [fws-derive.timer]='Mon *-*-* 07:10:00 Europe/Paris'
  [fws-images-sauvegarde.timer]='*-*-* 02:40:00'
  [fws-redemarrage.timer]='*-*-* 03:30:00 Europe/Paris'
  [fws-sauvegarde-base.timer]='Sun *-*-* 04:15:00'
  [fws-sauvegarde-dump.timer]='*-*-* 00,06,12,18:35:00'
  [fws-sauvegarde-wal.timer]='*-*-* *:03/15:00'
  [fws-taches-pipeline.timer]='*-*-* 05:07:00 UTC'
  [fws-taches-controle.timer]='*-*-* 06:00:00 UTC'
  [fws-taches-resume.timer]='Mon *-*-* 07:17:00 UTC'
  [fws-taches-purges.timer]='*-*-* *:17:00 UTC'
  [fws-taches-espace.timer]='*-*-* *:00,30:00 UTC'
  [fws-purges-images.timer]='Sun *-*-* 04:00:00 UTC'
  [fws-purges-lignes.timer]='Sun *-*-* 04:30:00 UTC'
)
echec=0
for t in *.timer; do
  cal="$(grep -E '^OnCalendar=' "$t" | cut -d= -f2- || true)"
  if [ -z "$cal" ]; then echo "ok   $t : pas de calendrier (délais relatifs)"; continue; fi
  [ -n "${ATTENDU[$t]:-}" ] || { echo "KO   $t : absente de la liste des horaires attendus"; echec=1; continue; }
  if ! sortie="$(systemd-analyze calendar "$cal" 2>&1)"; then echo "KO   $t : calendrier invalide « $cal » : $(head -n1 <<<"$sortie")"; echec=1; continue; fi
  norm="$(sed -n 's/^ *Normalized form: //p' <<<"$sortie")"
  if [ "$norm" = "${ATTENDU[$t]}" ]; then echo "ok   $t : $norm"; else echo "KO   $t : « $norm » au lieu de « ${ATTENDU[$t]} »"; echec=1; fi
done
for k in "${!ATTENDU[@]}"; do [ -f "$k" ] || { echo "KO   $k : dans la liste mais absente du dépôt"; echec=1; }; done

# syntaxe : les exécutables cités par ExecStart sont créés vides le temps de l'essai (ils n'existent pas sur le runner)
for exe in $(grep -h '^ExecStart=' ./*.service | sed 's/^ExecStart=-\{0,1\}//' | cut -d' ' -f1 | sort -u); do
  [ -e "$exe" ] || { sudo install -D -m 0755 /dev/null "$exe"; }
done
# les remarques sur les unités du système du runner (xfs_scrub, walinuxagent…) ne nous concernent pas : seules celles des fws-* comptent
code=0; sortie="$(systemd-analyze verify ./*.service ./*.timer 2>&1)" || code=$?
propres="$(grep -E 'fws-' <<<"$sortie" || true)"
if [ -n "$propres" ]; then echo "$propres"; echo "KO   systemd-analyze verify : remarques sur nos unités"; echec=1
else echo "ok   systemd-analyze verify : aucune remarque sur les unités fws-* (code $code, remarques du système du runner ignorées)"; fi
[ "$echec" -eq 0 ] && echo "UNITES|essai réussi" || { echo "UNITES|échec" >&2; exit 1; }
