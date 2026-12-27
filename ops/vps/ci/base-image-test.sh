#!/usr/bin/env bash
# base-image-test.sh — essai PG-RETOUR sur une machine jetable (vrai systemd, vrai Docker) : changement d'image de la base avec retour
# automatique. Vrais fws-appliquer, provision.sh, fws-base, fws-sauvegarde et fws-fenetres, vrais conteneurs, base remplie.
# Départ : les scripts de main avant PG-RETOUR (a0a94659), l'ancienne image en service, 6 tâches pg_cron actives, comme sur le serveur.
#   passage    première installation, puis rien ; changement mesuré ; tâche pg_cron exécutée après ; même image sous un autre nom ; retour manuel
#   refus      fenêtre interdite, sauvegarde, restauration, collecte, sauvegarde en échec, version majeure, version plus ancienne, pg_cron
#              absent, image qui ne s'exécute pas : la base n'est pas touchée (même conteneur, même heure de démarrage)
#   echecs     image qui ne démarre pas sur les vraies données, contrôle en échec, délai dépassé : retour automatique ; ancienne qui
#              échoue aussi : « intervention nécessaire », le reste de l'installation est fait, et relancer répare
#   auto       passage automatique (SEC-AUTO-2) : arrêté par défaut ; essai sur une copie jetable ; refus, report ; arrêt
#   coupures   script tué à chaque étape, conteneur disparu, terminal fermé : relancer répare
# Simulés : la signature et le nom de l'image publiée (fichier ci-essai), Discord, l'heure, le site (il lit vraiment la base).
# Remplace /etc/fidwastafid et /srv/fidwastafid : réservé à une machine jetable (variable CI exigée).
#   court      passage, et un ou deux cas de chaque autre groupe : joué par base-test.sh (donc GitHub). Les quatre groupes complets se
#              jouent sur le poste, chacun dans sa machine, quand fws-base-image change
#   usage : sudo env CI=true bash ops/vps/ci/base-image-test.sh <ancienne image> <nouvelle image> <groupe>
#   IMAGE_SITE=<image du site> : la coupure est mesurée avec le vrai site au lieu du site simulé
set -euo pipefail
[ "${CI:-}" = "true" ] || { echo "réservé à une machine jetable (CI=true)" >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { echo "à lancer en root" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] && [ ! -e /usr/bin/tailscale ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
ANCIENNE="${1:?ancienne image}"; NOUVELLE="${2:?nouvelle image}"; GROUPE="${3:?groupe}"
complet() { [ "$GROUPE" != court ]; }
RACINE_DEPOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
ICI="$RACINE_DEPOT/ops/vps/ci"
DEPART=a0a94659423edf0a01f7db3bfb623af30ee91b42   # main du 23/12/2026
export FWS_MAINTENANT=1798100700                  # jeudi 24/12/2026 08:25:00 UTC (09:25 à Paris) : premier instant autorisé
[ "$(date -u -d "@$FWS_MAINTENANT" +%FT%T)" = 2026-12-24T08:25:00 ] || { echo "heure d'essai fausse" >&2; exit 2; }
ETC=/etc/fidwastafid; ETAT=/var/lib/fidwastafid; PG=fws-base-postgres-1
T="$(mktemp -d)"; TRAVAIL="$T/travail"; KO=0
ok() { echo "  ok  - $*"; }
ko() { echo "KO    - $*"; KO=$((KO + 1)); echo "--- fin de la dernière sortie"; tail -n 25 "$T/sortie" 2>/dev/null || true; echo "---"; }
verif() { local d="$1"; shift; if "$@"; then ok "$d"; else ko "$d"; fi; }
contient() { grep -qF -- "$1" "$T/sortie"; }
effacer() {
  systemctl disable --now fws-sauvegarde-dump.timer fws-sauvegarde-wal.timer fws-sauvegarde-base.timer >/dev/null 2>&1 || true
  docker rm -f -v "$PG" fws-web-1 fws-base-image-essai fws-restauration >/dev/null 2>&1 || true
  docker network rm fws-data >/dev/null 2>&1 || true
  rm -rf /etc/fidwastafid /var/lib/fidwastafid /srv/fidwastafid /opt/fidwastafid /run/fws-sauvegarde
  rm -f /usr/local/sbin/fws-base-image   # posé par base-test.sh : absent du serveur d'avant PG-RETOUR
}
finir() { local c=$?; trap - EXIT; touch "$T/fin"; [ -z "${SITE:-}" ] || kill "$SITE" 2>/dev/null || true; effacer; rm -rf "${T:?}"; exit "$c"; }
trap finir EXIT

sql() { docker exec -u postgres "$PG" psql -X -q -At -v ON_ERROR_STOP=1 -d fidwastafid -c "$1"; }
en_service() { docker inspect -f '{{.Config.Image}}' "$PG" 2>/dev/null || true; }
demarrage() { docker inspect -f '{{.Id}} {{.State.StartedAt}}' "$PG" 2>/dev/null || true; }
# tous les comptages, l'identifiant de la grappe de données et une empreinte du contenu d'une table
donnees() {
  ( . /usr/local/sbin/fws-base-commun; psqlb -At <<<"$REQUETE_COMPTAGES" )
  sql "select system_identifier from pg_control_system()"
  sql "select md5(string_agg(public_id || titre, '' order by id)) from public.deals"
}
publier() { printf '%s\n' "$1" > "$ETC/ci-essai"; : > "$T/alertes"; }   # l'image « signée et publiée » du moment
base() { local rc=0; "$@" > "$T/sortie" 2>&1 || rc=$?; cat "$T/sortie" >> "$T/tout"; return "$rc"; }
demarrer() { base /usr/local/sbin/fws-base demarrer; }
alertes() { grep -c . "$T/alertes" || true; }
# remet l'ancienne image en service, sans mémoire des essais précédents
remettre() {
  rm -f "$ETAT"/base-image-{refus,precedente,changement} "$T/panne"; publier "$ANCIENNE"
  if [ "$(en_service)" != "$ANCIENNE" ]; then
    printf 'PG_IMAGE=%s\n' "$ANCIENNE" > "$ETAT/base-image.env"
    docker compose -f "$ETC/compose-base.yml" --env-file "$ETAT/base-image.env" up -d --wait postgres >/dev/null 2>&1
  fi
  demarrer || ko "remise à l'état de départ"
}
meme_donnees() { donnees > "$T/apres"; if cmp -s "$T/avant" "$T/apres"; then return 0; fi; diff "$T/avant" "$T/apres" | head -n 5; return 1; }

# ── images d'essai ───────────────────────────────────────────────────────────────────────────────────────────────────────────
deriver() { printf 'FROM %s\n%s\n' "$NOUVELLE" "$2" | docker build -q -t "fws-pg-essai:$1" - >/dev/null; }
# image conforme à vide, en défaut seulement devant les vraies données (le dossier /wal n'est monté que dans la base en service)
pieger() { deriver "$1" "RUN printf '%s\\n' '#!/bin/bash' 'if [ -d /wal ]; then $2; fi' 'exec docker-entrypoint.sh \"\$@\"' > /essai.sh && chmod 755 /essai.sh
ENTRYPOINT [\"/essai.sh\"]"; }
preparer_images() {
  local bin=/usr/lib/postgresql/17/bin/postgres i
  for i in "$ANCIENNE" "$NOUVELLE"; do docker image inspect "$i" >/dev/null 2>&1 || docker pull -q "$i" >/dev/null; done
  case "$GROUPE" in auto|court) deriver sans-restauration "RUN printf '#!/bin/sh\\nexit 1\\n' > /usr/lib/postgresql/17/bin/pg_restore" ;; esac
  case "$GROUPE" in refus|court)
    docker pull -q postgres:16-alpine >/dev/null
    deriver sans-cron 'RUN rm -f /usr/lib/postgresql/17/lib/pg_cron.so /usr/share/postgresql/17/extension/pg_cron*'
    deriver vide "RUN rm $bin"
    deriver vieille "RUN mv $bin $bin.vrai && printf '%s\\n' '#!/bin/sh' 'echo \"postgres (PostgreSQL) 17.1 (essai)\"' > $bin && chmod 755 $bin" ;;
  esac
  case "$GROUPE" in echecs|coupures|court)
    pieger arret 'exit 1'
    pieger porte 'printf "local all all peer\n" > /tmp/hba; set -- "$@" -c hba_file=/tmp/hba'
    pieger archive 'set -- "$@" -c archive_command=/bin/false' ;;
  esac
}

# ── serveur d'avant PG-RETOUR ────────────────────────────────────────────────────────────────────────────────────────────────
reduire() { # provision.sh limité à ses scripts et à la base ; « suite » tient lieu de socle_ssh ; Discord écrit dans un fichier
  awk '/^tout\(\) \{/ {print "tout() { socle_scripts; base; journal \"SUITE atteinte (socle_ssh)\"; }"; saut=1; next} saut && /^}/ {saut=0; next} !saut' \
    "$TRAVAIL/ops/vps/provision.sh" > "$T/provision" && cat "$T/provision" > "$TRAVAIL/ops/vps/provision.sh"
  printf '#!/bin/sh\nprintf "%%s\\n" "$*" >> %s\n' "$T/alertes" > "$TRAVAIL/ops/vps/bin/fws-alerte"
}
appliquer() { # le contenu de $TRAVAIL devient main, puis fws-appliquer
  git -C "$TRAVAIL" add -A; git -C "$TRAVAIL" commit -q --allow-empty -m essai; git -C "$TRAVAIL" push -q "$T/github.git" main
  base /usr/local/sbin/fws-appliquer "$(git -C "$TRAVAIL" rev-parse HEAD)"
}
preparer_serveur() {
  effacer
  mkdir -p "$ETC/secrets" "$ETAT/deployer-home" "$ETAT/taches" /srv/fidwastafid/audience /usr/local/lib
  chmod 0700 "$ETC/secrets"
  export GIT_AUTHOR_NAME=essai GIT_AUTHOR_EMAIL=essai@example.test GIT_COMMITTER_NAME=essai GIT_COMMITTER_EMAIL=essai@example.test
  git config --global --add safe.directory '*'
  git init -q --bare "$T/github.git"; git init -q -b main "$TRAVAIL"; git init -q --bare "$ETAT/depot.git"
  git -C "$ETAT/depot.git" config "url.file://$T/github.git.insteadOf" https://github.com/Flakpak/fidwastafid.git
  git -C "$RACINE_DEPOT" archive "$DEPART" ops packages/db | tar -x -C "$TRAVAIL"; reduire
  # Scripts d'avant PG-RETOUR, mais migrations de la version ESSAYÉE, dès le départ : ses droits (base-droits.sql) citent les tables
  # de ses migrations, et le serveur applique toujours les deux au même commit. Dès le départ, et non avec version_essayee : une
  # table créée pendant l'essai fausserait la comparaison des données avant et après le changement d'image.
  rm -rf "${TRAVAIL:?}"/packages/db/migrations*; cp -R "$RACINE_DEPOT"/packages/db/migrations* "$TRAVAIL/packages/db/"
  install -m 0755 "$TRAVAIL/ops/vps/bin/fws-appliquer" /usr/local/sbin/
  install -m 0755 "$TRAVAIL/ops/securite/fenetres.sh" /usr/local/lib/fws-fenetres
  publier "$ANCIENNE"
  appliquer || { ko "installation de l'état de départ"; exit 1; }
  # clé de chiffrement d'essai (age est installé par provision.sh ; age-keygen vient de la même archive)
  local v; v="$(sed -n 's/^AGE_VERSION=//p' "$RACINE_DEPOT/ops/vps/provision.sh")"
  curl -fsSL --max-time 120 "https://github.com/FiloSottile/age/releases/download/$v/age-$v-linux-amd64.tar.gz" | tar -xz -C "$T"
  "$T/age/age-keygen" -pq -o "$T/cle-essai" 2>/dev/null; "$T/age/age-keygen" -y "$T/cle-essai" > "$ETC/sauvegardes-age.pub"
  # base remplie : taille voisine de celle du serveur (74 Mo le 23/12/2026)
  sql "insert into public.enseignes (slug, nom) values ('essai-image', 'Essai image')
       ; insert into public.deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut)
         select 'essa' || translate(lpad(n::text, 6, '0'), '0123456789', 'abcdefghij'), 'Essai image ' || n || ' ' || repeat(md5(n::text), 4), e.id, 'Autre', 'physique', 10, 'rejete'
           from generate_series(1, 60000) n, public.enseignes e where e.slug = 'essai-image'" >/dev/null
  sql "select public.activer_taches_internes()" >/dev/null; : > "$ETAT/taches/active"
  if [ -n "${IMAGE_SITE:-}" ]; then
    docker run -d --name fws-web-1 -p 127.0.0.1:3000:3000 \
      -e DATABASE_URL="postgres://fws_web:$(cat "$ETC/secrets/base-pg-web")@172.30.21.10:5432/fidwastafid" "$IMAGE_SITE" >/dev/null
    docker network connect fws-data fws-web-1
  else
    docker run -d --name fws-web-1 --network fws-data --entrypoint sleep "$ANCIENNE" infinity >/dev/null
    python3 "$ICI/base-image-sonde.py" site "$T/panne" & SITE=$!
  fi
  for _ in $(seq 1 60); do curl -fsS --max-time 5 http://127.0.0.1:3000/api/sante >/dev/null 2>&1 && break; sleep 1; done
  verif "départ : ancienne image, 6 tâches, site en service, base de $(sql "select pg_size_pretty(pg_database_size('fidwastafid'))")" \
    curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:3000/api/sante
  [ ! -e /usr/local/sbin/fws-base-image ] || ko "le point de départ contient déjà PG-RETOUR"
  donnees > "$T/avant"
}
version_essayee() { rm -rf "${TRAVAIL:?}/ops"; cp -R "$RACINE_DEPOT/ops" "$TRAVAIL/ops"; reduire; }
migrations_a_jour() { # après l'installation de la version essayée : sa dernière migration est inscrite dans la base
  local f derniere=""
  for f in "$RACINE_DEPOT"/packages/db/migrations/*.sql; do derniere="${f##*/}"; done
  verif "dernière migration de la version essayée inscrite dans schema_migrations ($derniere)" \
    test "$(sql "select count(*) from public.schema_migrations where id = '$derniere'")" = 1
}

mesurer() { rm -f "$T/fin"; python3 "$ICI/base-image-sonde.py" mesurer "$T/mesure" "$T/fin" & MESURE=$!; sleep 1; }
fin_mesure() { sleep 2; touch "$T/fin"; wait "$MESURE"; read -r REQUETES ECHECS SILENCE < "$T/mesure"; }

# ── passage ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
groupe_passage() {
  echo "== première installation : la nouvelle image attend, l'état du serveur n'a aucune trace de PG-RETOUR"
  version_essayee; publier "$NOUVELLE"; mesurer
  if appliquer; then ok "un seul fws-appliquer"; else ko "fws-appliquer en erreur"; fi
  fin_mesure
  migrations_a_jour
  verif "nouvelle image en service" test "$(en_service)" = "$NOUVELLE"
  verif "données identiques (comptages de toutes les tables, contenu, même grappe)" meme_donnees
  verif "précédente notée, rien en suspens, aucun refus" test "$(cat "$ETAT/base-image-precedente")" = "$ANCIENNE" -a ! -e "$ETAT/base-image-changement" -a ! -e "$ETAT/base-image-refus"
  verif "ancienne image toujours sur la machine" docker image inspect -f ok "$ANCIENNE"
  verif "sauvegarde complète faite avant le changement" test "$(find /srv/fidwastafid/sauvegardes/dump -name '*.age' | wc -l)" = 1
  verif "un message Discord de réussite" grep -q '✅ Base : nouvelle image' "$T/alertes"
  echo "MESURE|changement|site : $REQUETES requêtes, $ECHECS en échec, plus long silence $SILENCE s|$(grep -o 'contrôlée en [0-9]* s' "$T/sortie")"

  echo "== tâche pg_cron exécutée par la nouvelle image"
  local job vu=""; job="$(sql "select jobid from cron.job where jobname = 'fws-retention-releves'")"
  sql "select cron.alter_job($job, schedule := '* * * * *')" >/dev/null
  for _ in $(seq 1 90); do
    vu="$(sql "select status from cron.job_run_details where jobid = $job and start_time > (select pg_postmaster_start_time()) and status in ('succeeded', 'failed') limit 1")"
    [ -z "$vu" ] || break; sleep 1
  done
  sql "select cron.alter_job($job, schedule := '17 2 1 * *')" >/dev/null
  verif "vraie fonction planifiée exécutée après le changement ($vu)" test "$vu" = succeeded

  echo "== même condensat : rien ne redémarre"
  local avant; avant="$(demarrage)"; publier "$NOUVELLE"
  if appliquer; then ok "fws-appliquer rejoué"; else ko "fws-appliquer rejoué"; fi
  verif "même conteneur, même heure de démarrage" test "$(demarrage)" = "$avant"
  demarrer || ko "fws-base demarrer rejoué"
  verif "encore une fois : même conteneur, aucun message Discord" test "$(demarrage)" = "$avant" -a "$(alertes)" = 0
  docker tag "$NOUVELLE" fws-pg-essai:autre-nom; ( . /usr/local/sbin/fws-base-commun; . /usr/local/sbin/fws-base-image
    [ "$(img_cle "ghcr.io/a/x@sha256:$(printf 'a%.0s' {1..64})")" = "$(img_cle "ghcr.io/b/y@sha256:$(printf 'a%.0s' {1..64})")" ] ) || ko "condensat reconnu sous un autre nom"
  verif "fws-base etat : image, précédente, refus" bash -c '/usr/local/sbin/fws-base etat > "$1" 2>&1; grep -qxF "BASE|image|$2" "$1" && grep -qxF "BASE|image précédente|$3" "$1" && grep -q "condensat refusé|aucun" "$1"' _ "$T/sortie" "$NOUVELLE" "$ANCIENNE"

  echo "== retour manuel par fws-appliquer"
  mesurer
  if base /usr/local/sbin/fws-appliquer --base image-precedente; then ok "une seule commande"; else ko "retour manuel en échec"; fi
  fin_mesure
  verif "ancienne image en service, données identiques" test "$(en_service)" = "$ANCIENNE" -a "$(meme_donnees; echo $?)" = 0
  echo "MESURE|retour manuel|site : $REQUETES requêtes, $ECHECS en échec, plus long silence $SILENCE s|$(grep -o 'contrôlée en [0-9]* s' "$T/sortie")"
  avant="$(demarrage)"; demarrer || ko "passage suivant"
  verif "le passage suivant ne réinstalle pas l'image quittée" test "$(demarrage)" = "$avant"
  if base /usr/local/sbin/fws-appliquer --base image-precedente; then ko "second retour accepté sans image précédente"; else ok "sans image précédente : refus, rien n'est changé"; fi
}

# ── passage automatique (SEC-AUTO-2) ─────────────────────────────────────────────────────────────────────────────────────────
passage_auto() { base /usr/local/sbin/fws-base auto-passage; }
groupe_auto() {
  echo "== passage automatique : livré arrêté, essai sur une copie jetable"
  version_essayee; publier "$ANCIENNE"; appliquer || ko "installation de la version essayée"
  verif "livré ARRÊTÉ : minuterie installée mais inactive" bash -c '[ -f /etc/systemd/system/fws-base-auto.timer ] && ! systemctl is-enabled -q fws-base-auto.timer 2>/dev/null && ! systemctl is-active -q fws-base-auto.timer'
  refus "arrêté : une nouvelle image signée attend" "$NOUVELLE" "ARRÊTÉE" 0 non passage_auto
  base /usr/local/sbin/fws-appliquer --base auto-activer || ko "activation"
  verif "activé par une commande : minuterie en marche" systemctl is-active -q fws-base-auto.timer
  refus "fenêtre interdite" "$NOUVELLE" "reportée : fenêtre interdite : vague(8h)" 0 non a_l_heure 2026-12-24T08:24:59Z passage_auto
  refus "base trop grande pour une copie en mémoire" "$NOUVELLE" "trop grande" 1 non env FWS_IMG_COPIE_MAX=1000 bash -c '/usr/local/sbin/fws-base auto-passage > "$1" 2>&1' _ "$T/sortie"
  refus "données non restaurables dans la nouvelle image" fws-pg-essai:sans-restauration "ne se restaure pas" 1 oui passage_auto
  rm -f "$ETAT/base-image-refus"; publier "$NOUVELLE"
  passage_auto || ko "passage automatique en erreur"
  verif "copie jetable comptée et contrôlée avant l'installation" contient "copie jetable conforme"
  verif "nouvelle image en service, données identiques, un message" test "$(en_service)" = "$NOUVELLE" -a "$(meme_donnees; echo $?)" = 0 -a "$(alertes)" = 1
  verif "aucune copie laissée sur la machine" bash -c '! docker inspect fws-base-image-essai >/dev/null 2>&1'
  local avant; avant="$(demarrage)"; passage_auto || ko "second passage"
  verif "passage suivant : rien ne redémarre" test "$(demarrage)" = "$avant"
  base /usr/local/sbin/fws-appliquer --base auto-arreter || ko "arrêt"
  verif "arrêté par une commande : minuterie inactive" bash -c '! systemctl is-enabled -q fws-base-auto.timer 2>/dev/null && ! systemctl is-active -q fws-base-auto.timer'
}

# ── refus avant de toucher à la base ─────────────────────────────────────────────────────────────────────────────────────────
refus() { # description, image, texte attendu, alertes attendues, condensat noté (oui|non), commande...
  local d="$1" image="$2" texte="$3" n="$4" note="$5" avant rc=0; shift 5
  avant="$(demarrage)"; publier "$image"
  "$@" || rc=$?
  if [ "$rc" != 0 ] || [ "$(demarrage)" != "$avant" ] || ! contient "$texte" || [ "$(alertes)" != "$n" ] || [ -e "$ETAT/base-image-changement" ] \
    || { [ "$note" = oui ] && [ ! -s "$ETAT/base-image-refus" ]; } || { [ "$note" = non ] && [ -e "$ETAT/base-image-refus" ]; }; then
    ko "$d (code $rc, $(alertes) alerte(s), conteneur $([ "$(demarrage)" = "$avant" ] && echo inchangé || echo CHANGÉ))"
  else ok "$d : $(grep -oE '(NON changée|REFUSÉE) : [^.]*' "$T/sortie" | head -n 1)"; fi
}
tenir() { # verrou commande... : pendant qu'une autre opération tient ce verrou
  local v="$1" p rc=0; shift
  flock "/run/$v.lock" sleep 600 & p=$!; sleep 0.5
  "$@" || rc=$?
  pkill -P "$p" 2>/dev/null || true; wait "$p" 2>/dev/null || true
  return "$rc"
}
a_l_heure() { local h="$1"; shift; FWS_MAINTENANT="$(date -u -d "$h" +%s)" "$@"; }
groupe_refus() {
  echo "== refus : la base en service n'est pas touchée"
  version_essayee; publier "$ANCIENNE"; appliquer || ko "installation de la version essayée"
  migrations_a_jour
  # fenêtre interdite : par fws-appliquer, dont la suite doit être faite
  refus "fenêtre interdite (24/12 08:24:59 UTC)" "$NOUVELLE" "vague(8h)" 0 non a_l_heure 2026-12-24T08:24:59Z appliquer
  verif "le reste de l'installation continue" contient "SUITE atteinte"
  refus "restauration en cours" "$NOUVELLE" "restauration en cours" 0 non tenir fws-restaurer demarrer
  if complet; then   # chacun attend 60 s le verrou, ou répète le mécanisme précédent
    refus "sauvegarde en cours" "$NOUVELLE" "sauvegarde en cours" 0 non tenir fws-sauvegarde demarrer
    refus "sauvegarde des images en cours" "$NOUVELLE" "sauvegarde des images en cours" 0 non tenir fws-images demarrer
  fi
  sql "insert into public.ingestion_depots (public_id, run, source, empreinte_corps, etat, debut) values ('essaidepot12', 1, 'essai', repeat('a', 64), 'en_cours', now())"
  refus "collecte en cours" "$NOUVELLE" "collecte en cours" 0 non demarrer
  sql "delete from public.ingestion_depots where public_id = 'essaidepot12'"
  mv "$ETC/sauvegardes-age.pub" "$T/cle.pub"
  refus "sauvegarde préalable en échec" "$NOUVELLE" "la sauvegarde préalable a échoué" 1 non demarrer
  mv "$T/cle.pub" "$ETC/sauvegardes-age.pub"
  if complet; then   # attend tout le délai des contrôles
    touch "$T/panne"
    refus "site déjà en panne avant le changement" "$NOUVELLE" "ne passe pas ses contrôles" 0 non demarrer
    rm -f "$T/panne"
  fi
  local i
  for i in "postgres:16-alpine|mauvaise version majeure|version majeure 16, données en version 17" "fws-pg-essai:vieille|version mineure plus ancienne|plus ancienne que celle en service" \
    "fws-pg-essai:sans-cron|pg_cron absent|pg_cron absent de l'image" "fws-pg-essai:vide|image qui ne s'exécute pas|l'image ne s'exécute pas"; do
    rm -f "$ETAT/base-image-refus"
    refus "$(cut -d'|' -f2 <<<"$i")" "${i%%|*}" "${i##*|}" 1 oui demarrer
  done
  refus "condensat déjà refusé : pas de second essai ni de seconde alerte" fws-pg-essai:vide "déjà refusée" 0 oui demarrer
  verif "fws-base etat montre le condensat refusé" bash -c '/usr/local/sbin/fws-base image-etat | grep -q "condensat refusé|sha256:.*ne s.exécute pas"'
  verif "aucun conteneur d'essai resté" test -z "$(docker ps -aq --filter name=fws-base-image-essai --filter name=fws-restauration)"
  verif "données identiques" meme_donnees
  publier "$NOUVELLE"; demarrer || ko "nouvelle image après un condensat refusé"
  verif "une autre image, conforme, est acceptée ensuite" test "$(en_service)" = "$NOUVELLE"
}

# ── échecs après le changement ───────────────────────────────────────────────────────────────────────────────────────────────
echec() { # description, image, raison attendue
  remettre; publier "$2"; mesurer
  local rc=0; demarrer || rc=$?
  fin_mesure
  if [ "$rc" = 0 ] && [ "$(en_service)" = "$ANCIENNE" ] && meme_donnees && [ ! -e "$ETAT/base-image-changement" ] && contient "retour réussi" \
    && grep -q "$3" "$ETAT/base-image-refus" && [ "$(alertes)" = 1 ] && grep -q '⚠️ Base : .*Retour automatique' "$T/alertes"; then
    ok "$1 : ancienne image remise et contrôlée, mêmes données, une alerte, condensat refusé ($3)"
  else ko "$1 (code $rc)"; cat "$T/alertes"; fi
  echo "MESURE|$1|site : $REQUETES requêtes, $ECHECS en échec, plus long silence $SILENCE s"
  local avant; avant="$(demarrage)"; : > "$T/alertes"; demarrer || ko "passage suivant"
  verif "passage suivant : pas de nouvel essai" test "$(demarrage)" = "$avant" -a "$(alertes)" = 0
}
groupe_echecs() {
  echo "== échec après le changement : retour automatique"
  version_essayee; publier "$ANCIENNE"; appliquer || ko "installation de la version essayée"
  migrations_a_jour
  echec "image qui ne démarre pas sur les données" fws-pg-essai:arret "s'arrête au démarrage"
  if complet; then
    echec "image qui démarre mais refuse le site" fws-pg-essai:porte "fws_web"
    echec "archivage arrêté, délai dépassé" fws-pg-essai:archive "l'archivage WAL n'avance pas"
  fi

  echo "== l'ancienne image échoue aussi"
  remettre; publier fws-pg-essai:porte
  systemctl disable --now fws-sauvegarde-dump.timer fws-sauvegarde-wal.timer fws-sauvegarde-base.timer >/dev/null 2>&1
  rm -f /etc/systemd/system/fws-sauvegarde*; systemctl daemon-reload
  # le site tombe pendant le retour : l'ancienne image ne peut plus passer ses contrôles
  ( for _ in $(seq 1 3000); do if grep -q '^ETAPE=retour' "$ETAT/base-image-changement" 2>/dev/null; then touch "$T/panne"; break; fi; sleep 0.1; done ) & local guet=$!
  local rc=0; appliquer || rc=$?; wait "$guet"
  verif "fws-appliquer finit en erreur" test "$rc" != 0
  verif "alerte « intervention nécessaire », une seule" test "$(alertes)" = 1 -a "$(grep -c '🚨.*INTERVENTION NÉCESSAIRE' "$T/alertes")" = 1
  verif "ancienne image, données identiques, rien d'effacé" test "$(en_service)" = "$ANCIENNE" -a "$(meme_donnees; echo $?)" = 0
  verif "le reste est installé : minuteries des sauvegardes actives, étape SSH atteinte" bash -c 'systemctl is-active -q fws-sauvegarde-dump.timer fws-sauvegarde-wal.timer fws-sauvegarde-base.timer && grep -q "SUITE atteinte" "$1"' _ "$T/sortie"
  rm -f "$T/panne"; : > "$T/alertes"
  if demarrer; then ok "cause corrigée, commande relancée : réparé"; else ko "relance après réparation"; fi
  verif "plus rien en suspens, condensat toujours refusé" test ! -e "$ETAT/base-image-changement" -a -s "$ETAT/base-image-refus" -a "$(en_service)" = "$ANCIENNE"
}

# ── arrêt brutal ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
tuer_quand() { # condition (commande bash) : lance fws-base demarrer, le tue avec tous ses enfants dès que la condition est vraie
  setsid /usr/local/sbin/fws-base demarrer > "$T/sortie" 2>&1 & local p=$!
  for _ in $(seq 1 4000); do bash -c "$1" 2>/dev/null && break; sleep 0.03; done
  kill -9 -- "-$p" 2>/dev/null || { ko "le script avait déjà fini : $1"; return; }
  wait "$p" 2>/dev/null || true
}
reparer() { # description, image attendue ensuite
  local rc=0; demarrer || rc=$?
  if [ "$rc" = 0 ] && [ "$(en_service)" = "$2" ] && [ ! -e "$ETAT/base-image-changement" ] && meme_donnees \
    && curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:3000/api/sante; then ok "$1 : relancer suffit ($(grep -E 'interrompu|en service, contrôlée|retour réussi' "$T/sortie" | head -n 1 | cut -c1-90))"
  else ko "$1 (code $rc, image $(en_service))"; fi
}
groupe_coupures() {
  echo "== script tué au milieu, puis relancé"
  version_essayee; publier "$ANCIENNE"; appliquer || ko "installation de la version essayée"
  migrations_a_jour
  local m="$ETAT/base-image-changement" e="$ETAT/base-image.env"
  if complet; then
    remettre; publier "$NOUVELLE"; tuer_quand "docker inspect fws-restauration >/dev/null"
    verif "tué pendant la sauvegarde : ancienne image en service" test "$(en_service)" = "$ANCIENNE" -a ! -e "$m"
    reparer "tué pendant la sauvegarde" "$NOUVELLE"
    # instant trop court pour être visé : l'état exact est écrit à la main
    remettre; publier "$NOUVELLE"; printf 'ANCIENNE=%s\nNOUVELLE=%s\nETAPE=installation\n' "$ANCIENNE" "$NOUVELLE" > "$m"
    reparer "arrêt juste avant de toucher à la base" "$NOUVELLE"
  fi
  # la base est arrêtée ou absente à cet instant : le pire moment
  remettre; publier "$NOUVELLE"; tuer_quand "[ -s $m ] && [ \"\$(docker inspect -f '{{.State.Running}}' $PG 2>/dev/null)\" != true ]"
  echo "  (état trouvé : $(docker ps -a --filter name=$PG --format '{{.Names}} {{.Status}}' | tr '\n' ' '))"
  reparer "tué pendant le remplacement du conteneur" "$NOUVELLE"
  complet || return 0
  remettre; publier "$NOUVELLE"; tuer_quand "[ -s $m ] && grep -qF '$NOUVELLE' $e"; docker rm -f "$PG" >/dev/null 2>&1 || true
  reparer "conteneur disparu" "$NOUVELLE"
  remettre; publier fws-pg-essai:porte; tuer_quand "grep -q '^ETAPE=retour' $m"
  reparer "tué pendant le retour" "$ANCIENNE"
  verif "le condensat en échec reste refusé" test -s "$ETAT/base-image-refus"

  echo "== terminal fermé pendant le changement"
  remettre; publier "$NOUVELLE"
  local lecteur operation
  mkfifo "$T/terminal"; cat "$T/terminal" > /dev/null & lecteur=$!
  setsid /usr/local/sbin/fws-base demarrer > "$T/terminal" 2>&1 & operation=$!
  for _ in $(seq 1 2000); do [ -s "$m" ] && break; sleep 0.03; done
  # plus personne ne lit la sortie, et le signal de fermeture arrive
  kill "$lecteur"; kill -HUP -- "-$operation" || ko "l'opération avait déjà fini"
  for _ in $(seq 1 120); do [ "$(en_service)" = "$NOUVELLE" ] && [ ! -e "$m" ] && break; sleep 1; done
  verif "l'opération va jusqu'au bout : nouvelle image, rien en suspens, données identiques" test "$(en_service)" = "$NOUVELLE" -a ! -e "$m" -a "$(meme_donnees; echo $?)" = 0
}

preparer_images
preparer_serveur
case "$GROUPE" in
  passage|auto|refus|echecs|coupures) "groupe_$GROUPE" ;;
  court) groupe_passage; remettre; groupe_auto; remettre; groupe_refus; remettre; groupe_echecs; remettre; groupe_coupures ;;
  *) echo "groupe inconnu : $GROUPE" >&2; exit 2 ;;
esac
echo "BASE|image $GROUPE|$([ "$KO" -eq 0 ] && echo "essai réussi" || echo "$KO écart(s)")"
[ "$KO" -eq 0 ]
