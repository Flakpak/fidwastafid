#!/usr/bin/env bash
# fenetres-test.sh — SEC-AUTO-2 : fenêtres interdites l'hiver, l'été et les deux jours de changement d'heure.
# Le calcul est comparé à la base des fuseaux du système (tzdata), qui n'est PAS utilisée par fenetres.sh.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
echec=0
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; echec=1; }
e() { date -u -d "$1 UTC" +%s; }
attendu() { # oui|non, instant UTC, libellé, [raison]
  local r code=0
  r="$(bash fenetres.sh interdit "$(e "$2")")" || code=$?
  if [ "$1" = oui ] && [ "$code" -eq 0 ] && [[ "$r" == *"${4:-}"* ]]; then ok "$2 UTC interdit : $3"
  elif [ "$1" = non ] && [ "$code" -eq 1 ]; then ok "$2 UTC autorisé : $3"
  else ko "$2 UTC, attendu interdit=$1 ($3), obtenu code $code « $r »"; fi
}
[ "$(TZ=Europe/Paris date -d @1767225600 +%z)" = "+0100" ] || { echo "base des fuseaux absente : cet essai ne prouverait rien" >&2; exit 2; }

# hiver (Paris = UTC+1)
attendu oui "2027-01-13 05:35" "dump de 06:35 (dans le pipeline aussi)"
attendu oui "2027-01-13 23:35" "dump de 00:35 à Paris, la veille en UTC" "dump(0:35"
attendu oui "2027-01-13 23:10:01" "24 min 59 s avant ce dump" "dump(0:35"
attendu non "2027-01-13 23:10:00" "25 minutes pile avant"
attendu oui "2027-01-13 23:59:59" "encore dans la fenêtre à minuit UTC" "dump(0:35"
attendu non "2027-01-14 00:00:00" "25 minutes pile après"
attendu non "2027-01-14 00:35" "ancienne fenêtre fausse du dump de 00:35"
attendu oui "2027-01-13 11:12" "dump de 12:35 (11:35 UTC)" "dump(12:35"
attendu non "2027-01-13 12:35" "ancienne fenêtre fausse du dump de 12:35"
attendu oui "2027-01-13 17:35" "dump de 18:35" "dump(18:35"
attendu oui "2027-01-13 01:40" "sauvegarde des images" "images"
attendu non "2027-01-13 02:40" "ancienne fenêtre fausse des images"
attendu oui "2027-01-10 03:15" "sauvegarde de base, dimanche" "base(dim"
attendu non "2027-01-11 03:15" "pas de sauvegarde de base le lundi"
# été (Paris = UTC+2)
attendu oui "2027-07-14 22:35" "dump de 00:35 à Paris, la veille en UTC" "dump(0:35"
attendu non "2027-07-14 23:35" "place du même dump l'hiver"
attendu oui "2027-07-14 10:35" "dump de 12:35" "dump(12:35"
attendu oui "2027-07-14 16:15" "dump de 18:35 (16:35 UTC)" "dump(18:35"
attendu oui "2027-07-14 00:40" "sauvegarde des images" "images"
attendu non "2027-07-14 01:40" "place des images l'hiver"
attendu oui "2027-07-11 02:15" "sauvegarde de base, dimanche" "base(dim"
attendu non "2027-07-11 03:15" "place de la base l'hiver"
# passage à l'heure d'été, 28 mars 2027 : 02:40 n'existe pas, 03:00 (été) = 01:00 UTC
attendu oui "2027-03-27 23:35" "dump de 00:35, encore en hiver" "dump(0:35"
attendu oui "2027-03-28 00:40" "images : lecture d'été de 02:40" "images"
attendu oui "2027-03-28 01:00" "images : instant du changement" "images"
attendu oui "2027-03-28 01:40" "images : lecture d'hiver de 02:40" "images"
attendu oui "2027-03-28 02:05" "fin des images, la sauvegarde de base prend la suite" "base(dim"
attendu non "2027-03-28 02:40" "fin de la fenêtre de la base"
attendu oui "2027-03-28 02:15" "sauvegarde de base, déjà en été" "base(dim"
attendu oui "2027-03-28 10:35" "dump de 12:35, déjà en été" "dump(12:35"
attendu non "2027-03-28 11:34" "ancienne place d'hiver"
# retour à l'heure d'hiver, 31 octobre 2027 : 02:40 existe deux fois
attendu oui "2027-10-30 22:35" "dump de 00:35, encore en été" "dump(0:35"
attendu oui "2027-10-31 00:40" "images : premier 02:40" "images"
attendu non "2027-10-31 01:10" "entre les deux 02:40"
attendu oui "2027-10-31 01:40" "images : second 02:40" "images"
attendu oui "2027-10-31 03:15" "sauvegarde de base, déjà en hiver" "base(dim"
attendu oui "2027-10-31 11:35" "dump de 12:35, déjà en hiver" "dump(12:35"

# heure de Paris : égale à tzdata, dont les secondes autour des changements, sur dix ans
n=0
for a in 2026 2027 2028 2029 2030 2031 2032 2033 2034 2035; do
  for t in "$a-01-01 00:00:00" "$a-03-24 12:00:00" "$a-07-01 22:30:00" "$a-12-31 23:30:00"; do
    x="$(e "$t")"; [ "$(bash fenetres.sh paris "$x")" = "$(TZ=Europe/Paris date -d "@$x" '+%Y-%m-%d %H:%M %w')" ] || ko "heure de Paris fausse à $t"; n=$((n + 1))
  done
  for m in 03 10; do for j in 25 26 27 28 29 30 31; do for h in 00:59:59 01:00:00; do
    x="$(e "$a-$m-$j $h")"; [ "$(bash fenetres.sh paris "$x")" = "$(TZ=Europe/Paris date -d "@$x" '+%Y-%m-%d %H:%M %w')" ] || ko "heure de Paris fausse le $a-$m-$j $h"; n=$((n + 1))
  done; done; done
done
[ "$echec" -ne 0 ] || ok "heure de Paris égale à tzdata sur $n instants, de 2026 à 2035"

# attente : la fin rendue est toujours un instant autorisé, et la fenêtre qui passe minuit UTC est suivie jusqu'au bout
x="$(e "2027-01-13 23:20:00")"; a="$(bash fenetres.sh attente "$x")"
[ "$a" = 2400 ] && ok "attente à travers minuit UTC : 2400 s" || ko "attente à travers minuit : $a"
for t in "2027-01-10 03:00" "2027-03-28 00:30" "2027-07-14 16:20" "2027-10-31 00:30" "2027-01-13 11:20" "2027-07-14 04:20"; do
  x="$(e "$t")"; a="$(bash fenetres.sh attente "$x")"
  if [ "$a" -gt 0 ] && ! bash fenetres.sh interdit "$((x + a))" >/dev/null && bash fenetres.sh interdit "$((x + a - 1))" >/dev/null; then ok "attente depuis $t UTC : $a s, fin juste"; else ko "attente depuis $t : $a"; fi
done
bash fenetres.sh interdit "hier" >/dev/null 2>&1 && ko "heure invalide acceptée" || ok "heure invalide refusée"
[ "$echec" -eq 0 ] && echo "fenetres : tout est passé" || exit 1
