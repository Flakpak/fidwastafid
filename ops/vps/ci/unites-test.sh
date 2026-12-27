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
  [fws-base-auto.timer]='*-*-* 13:10:00 UTC'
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
  [fws-taches-securite.timer]='*-*-* 09:17:00 UTC'
  [fws-taches-surveillance.timer]='*-*-* 03,09,15,21:45:00 UTC'
  [fws-sonde-site.timer]='*-*-* *:02/5:00 UTC'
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
# chaque minuterie que « fws-taches activer » active est installée par provision.sh (sinon l'activation échoue sur « not found »),
# et provision.sh ne les active jamais lui-même. La fonction socle_supervision est exécutée avec des commandes simulées.
ops="$(cd .. && pwd)"
liste="$(sed -n "s/^TIMERS=(\(.*\))$/\1/p" "$ops/bin/fws-taches" | tr -d "'")"
[ -n "$liste" ] || { echo "KO   liste TIMERS introuvable dans fws-taches"; echec=1; }
tmpu="$(mktemp -d)"; : > "$tmpu/installes"; : > "$tmpu/actives"
(
  OPS="$ops"
  installer() { [ -f "$OPS/$2" ] || { echo "fichier source absent : $2" >&2; exit 1; }; echo "$3" >> "$tmpu/installes"; }
  journal() { :; }; nettoyer_unites_orphelines() { :; }; eval 'install() { :; }'   # eval : la fonction simulée ne concerne pas « sudo install » plus haut
  systemctl() { echo "$*" >> "$tmpu/actives"; }
  # shellcheck disable=SC1090
  source <(awk '/^socle_supervision\(\)/,/^}/' "$ops/provision.sh")
  socle_supervision
) || { echo "KO   socle_supervision a échoué (fichier source absent ?)"; echec=1; }
for m in $liste; do
  if grep -qx "/etc/systemd/system/$m.timer" "$tmpu/installes"; then echo "ok   $m.timer installée par provision.sh"
  else echo "KO   $m.timer listée par fws-taches activer mais jamais installée par provision.sh"; echec=1; fi
  if grep -q "$m" "$tmpu/actives"; then echo "KO   $m.timer activée par provision.sh (doit rester inactive)"; echec=1; fi
done
rm -rf "${tmpu:?}"
# APRES-BASCULE-1 : la liste de fws-sante est celle de fws-taches ; les deux déclenchements GitHub ne tombent jamais dans une fenêtre
# interdite, dimanche compris (seconde du déclenchement et 5 minutes après)
sante="$(sed -n "s/^TACHES_MINUTERIES=(\(.*\))$/\1/p" "$ops/bin/fws-sante-images" | tr -d "'")"
if [ "$sante" = "$liste" ]; then echo "ok   mêmes minuteries dans fws-taches et fws-sante-images"; else echo "KO   listes différentes : « $liste » et « $sante »"; echec=1; fi
# SEC-AUTO-2 : l'hiver, l'été et les semaines des deux changements d'heure
for depart in 2026-12-20 2027-03-27 2027-07-11 2027-10-30; do
for jour in $(seq 0 6); do
  for h in 03:45 09:17 09:45 15:45 21:45; do
    e="$(date -u -d "$depart $h UTC +$jour days" +%s)"
    for d in 0 300; do
      if r="$(bash "$ops/../securite/fenetres.sh" interdit "$((e + d))")"; then echo "KO   déclenchement de $h ($depart, jour +$jour) : $r"; echec=1; fi
    done
  done
done
done
[ "$echec" -ne 0 ] || echo "ok   déclenchements GitHub hors des fenêtres interdites, les 7 jours, hiver, été et changements d'heure"
[ "$echec" -eq 0 ] && echo "UNITES|essai réussi" || { echo "UNITES|échec" >&2; exit 1; }
