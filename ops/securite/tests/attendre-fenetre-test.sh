#!/usr/bin/env bash
# attendre-fenetre-test.sh — démarrage dans une fenêtre interdite (heure et pipeline simulés, aucune vraie attente).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ok() { echo "  ok  - $1"; }
ko() { echo "FAIL  - $1"; exit 1; }
epoch() { date -u -d "$1" +%s; }
lancer() { FWS_SIMULER=1 FWS_SIM_PIPELINE_JUSQUA=0 FWS_MAINTENANT="$(epoch "$1")" bash attendre-fenetre.sh; }

sortie="$(lancer '2026-12-21 09:17:00')"
grep -q 'après 0 s' <<<"$sortie" && ok "09:17 (heure normale) : départ immédiat" || ko "attente à 09:17 : $sortie"

sortie="$(lancer '2026-12-21 05:30:00')"
grep -q 'pipeline' <<<"$sortie" && grep -q 'après 5400 s' <<<"$sortie" && ok "05:30 (pipeline) : attente jusqu'à 07:00, fin de la fenêtre" || ko "05:30 : $sortie"

sortie="$(lancer '2026-12-21 08:10:00')"
grep -q 'vague(8h)' <<<"$sortie" && grep -q 'après 900 s' <<<"$sortie" && ok "08:10 (vague de 8 h) : attente de 15 minutes" || ko "08:10 : $sortie"

sortie="$(lancer '2026-12-21 11:40:00')"
grep -q 'après 4800 s' <<<"$sortie" && ok "11:40 (vague de 12 h puis sauvegarde de 12:35) : attente jusqu'à 13:00" || ko "11:40 : $sortie"

sortie="$(FWS_SIMULER=1 FWS_MAINTENANT="$(epoch '2026-12-21 09:17:00')" FWS_SIM_PIPELINE_JUSQUA=500 bash attendre-fenetre.sh)"
grep -q 'run du pipeline en cours' <<<"$sortie" && grep -q 'après 600 s' <<<"$sortie" && ok "run du pipeline en cours : attente de sa fin (vérifications toutes les 120 s)" || ko "pipeline : $sortie"

if FWS_SIMULER=1 FWS_ATTENTE_MAX=1000 FWS_MAINTENANT="$(epoch '2026-12-21 09:17:00')" FWS_SIM_PIPELINE_JUSQUA=999999 bash attendre-fenetre.sh >/dev/null 2>&1; then ko "attente illimitée"; else ok "pipeline qui n'en finit pas : abandon au-delà du plafond"; fi
echo "attendre-fenetre : tout est passé"
