#!/usr/bin/env bash
# ESSAI DE LA RÉPÉTITION SUR LA RECETTE (REPET-1) — machine jetable (runner CI), jamais le serveur. Lancé par base-test.sh après
# l'essai complet de la bascule, qui reste le garant du comportement de la cible « production » (inchangé).
# Monte une recette jetable (PostgreSQL de recette de compose-recette.yml, mêmes scripts, mêmes noms de conteneur et de réseau),
# puis prouve :
#   1. la répétition complète avec la cible recette : étapes A1 à 14, retour arrière, remise en état, rapport chronométré ;
#   2. les estimations du script sont celles de docs/migration/bascule-ordre.md ;
#   3. le GARDE-FOU : toute désignation de la production avec la cible recette est refusée AVANT toute action (code 4, aucun
#      appel docker, rien d'écrit) — pour fws-bascule et pour fws-repetition ;
#   4. l'arrêt au PREMIER échec (site en panne à l'étape 9 : retour automatique, étapes suivantes NON JOUÉES, exit 1) ;
#   5. la production de l'essai n'a pas bougé ;
#   6. toute connexion à Supabase passe par supabase_client, session en lecture seule : une écriture est refusée.
# Simulés (dit dans le rapport) : le site de la recette (simulateur de /api/sante), Supabase (aucune connexion), l'export et le
# stockage d'images Supabase, l'appel HTTP signé (écriture du rôle d'ingestion à la place).
#   usage (root, depuis la racine du dépôt) : repetition-essai.sh <clé privée age de l'essai>
set -euo pipefail
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
cle_age="${1:?clé privée age}"
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ -s /etc/fidwastafid/ci-essai ] || { echo "environnement d'essai absent" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
depot_git="$(cd "$ici/../../.." && pwd)"
t="$(mktemp -d)"
image_pg="$(cat /etc/fidwastafid/ci-essai)"
SEC=/etc/fidwastafid/secrets
sim_pid=""
nettoyer() {
  [ -z "$sim_pid" ] || kill "$sim_pid" 2>/dev/null || true
  if [ -e /usr/local/bin/docker ] && grep -q 'REPETITION-ESSAI-SHIM' /usr/local/bin/docker 2>/dev/null; then rm -f /usr/local/bin/docker; fi
  docker compose -f /etc/fidwastafid/compose-recette.yml --env-file /var/lib/fidwastafid/recette-images.env down >/dev/null 2>&1 || true
  rm -f "$SEC"/recette-* "$SEC/github-dispatch" "$SEC/discord-alerte" "$SEC/resend-api-key"
}
trap nettoyer EXIT
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
sql() { psqlb -At -c "$1"; }
sha() { sha256sum "$1" | cut -d' ' -f1; }
psqlr() { docker exec -i fws-recette-postgres-1 sh -c 'export PGPASSWORD="$(cat /run/secrets/pg_super)"; exec psql -X -q -At -v ON_ERROR_STOP=1 -U postgres "$@"' sh "$@"; }

install -m 0755 "$ici/../bin/fws-bascule" "$ici/../bin/fws-images" "$ici/../bin/fws-appliquer" "$ici/../bin/fws-base-restaurer" \
  "$ici/../bin/fws-repetition" "$ici/../bin/fws-recette-commun" "$ici/../bin/fws-donnees-commun" /usr/local/sbin/

# ── 0. La production de l'essai : données, empreinte avant ──────────────────────────────────────────────────────────────────
E="$(sql "insert into public.enseignes (slug, nom) values ('essai-repetition', 'Essai répétition') on conflict (slug) do update set nom = excluded.nom returning id")"
sql "insert into public.deals (public_id, titre, enseigne_id, categorie, type, prix_promo, prix_normal, statut, image_key) values ('cccccccccc', 'Deal essai répétition', $E, 'maison', 'en_ligne', 50, 100, 'publie', 'deals/cccccccccc.webp')" >/dev/null
prod_avant="$(sql "select count(*) from public.deals") $(sql "select count(*) from public.pipeline_runs")"
[ ! -e /etc/fidwastafid/maintenance/actif ] || ko "maintenance de production présente avant l'essai"

# ── 1. Recette jetable : mêmes fichiers que le serveur ────────────────────────────────────────────────────────────────────
rm -rf /srv/fidwastafid-recette /var/lib/fidwastafid/recette
install -d /srv/fidwastafid-recette/postgres /srv/fidwastafid-recette/cache/web /srv/fidwastafid-recette/sauvegardes /var/lib/fidwastafid/recette
install -m 0644 "$depot_git/ops/vps/etc/compose-recette.yml" /etc/fidwastafid/
for s in recette-pg-postgres recette-pg-web recette-pg-lecture recette-pg-migration recette-pg-ingestion recette-revalidate; do
  head -c 96 /dev/urandom | base64 -w0 | tr -dc 'A-Za-z0-9' | head -c 32 > "$SEC/$s"; chmod 0600 "$SEC/$s"
done
head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$SEC/recette-ingestion-cle"
head -c 32 /dev/urandom | base64 -w0 | tr '+/' '-_' | tr -d '=' > "$SEC/recette-ingestion-jeton"
for s in github-dispatch discord-alerte resend-api-key; do printf 'valeur-essai' > "$SEC/$s"; done
chmod 0600 "$SEC"/recette-* "$SEC/github-dispatch" "$SEC/discord-alerte" "$SEC/resend-api-key"
printf 'PG_IMAGE=%s\nWEB_IMAGE=ghcr.io/essai/web@sha256:%s\n' "$image_pg" "$(printf 'a%.0s' {1..64})" > /var/lib/fidwastafid/recette-images.env
docker compose -f /etc/fidwastafid/compose-recette.yml --env-file /var/lib/fidwastafid/recette-images.env up -d --wait postgres >/dev/null 2>&1 || ko "la base de recette ne démarre pas"
psqlr -d postgres -c 'create database fidwastafid_recette' >/dev/null
psqlr -d fidwastafid_recette -f - < "$depot_git/ops/vps/etc/recette-preparer.sql" >/dev/null
psqlr -d postgres -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'fws_ingestion_recette') then create role fws_ingestion_recette login bypassrls connection limit 5; end if; end \$\$" >/dev/null
for r in web:recette-pg-web ingestion:recette-pg-ingestion; do
  printf "alter role fws_%s_recette password '%s';\n" "${r%%:*}" "$(cat "$SEC/${r##*:}")" | psqlr -d postgres -f - >/dev/null
done

# export simulé de la production puis restauration dans la base de recette (par fws-base-restaurer recette, comme DATA-4r)
cat > "$t/restaurer.sh" <<SH
#!/usr/bin/env bash
set -euo pipefail
/usr/local/sbin/fws-sauvegarde dump >/dev/null
dump="\$(find /srv/fidwastafid/sauvegardes/dump -name '*.age' | sort | tail -n 1)"
age -d -i "$cle_age" "\$dump" | /usr/local/sbin/fws-base-restaurer recette --remplacer >/dev/null
docker exec -i fws-recette-postgres-1 sh -c 'export PGPASSWORD="\$(cat /run/secrets/pg_super)"; exec psql -X -q -At -v ON_ERROR_STOP=1 -U postgres -d fidwastafid_recette' < "$depot_git/ops/vps/etc/recette-ingestion.sql" >/dev/null
echo 'COMPTAGE|public.deals|production=1|recette=1|OK'
echo 'ERREUR|autre|pg_restore: error: connexion postgres://u:motdepasse-essai-42@h/db refusee DETAIL: Key (email)=(x@y.z)'
SH
chmod +x "$t/restaurer.sh"
"$t/restaurer.sh" || ko "restauration initiale de la recette"
[ "$(psqlr -d fidwastafid_recette -c "select count(*) from public.deals where public_id = 'cccccccccc'")" = "1" ] || ko "deal absent de la recette"

# recette-env : comme celui de fws-recette-charger (DATABASE_URL par le nom « postgres »), site simulé
cat > "$SEC/recette-env" <<ENV
APP_ENV=recette
DATABASE_URL=postgres://fws_web_recette:$(cat "$SEC/recette-pg-web")@postgres:5432/fidwastafid_recette
SUPABASE_URL=https://aswessai.supabase.co
AUTH_MODE=local
BETTER_AUTH_SECRET=secret-essai-recette
INGESTION_ACTIVE=on
INGESTION_DATABASE_URL=postgres://fws_ingestion_recette:$(cat "$SEC/recette-pg-ingestion")@postgres:5432/fidwastafid_recette
INGESTION_CLE_SIGNATURE=$(cat "$SEC/recette-ingestion-cle")
ENV
chmod 0600 "$SEC/recette-env"
normal_sha="$(sha "$SEC/recette-env")"
cp "$SEC/recette-env" "$t/recette-env.avant"

mkdir -p "$t/srv-recette/images/cc" "$t/srv/images" "$t/rapports"
{ printf 'RIFF\x24\x00\x00\x00WEBPVP8 '; head -c 300 /dev/urandom; } > "$t/srv-recette/images/cc/cccccccccc.webp"
printf 'deals/cccccccccc.webp\n' > "$t/cles.txt"
# l'étape 13 contrôle la photo du premier deal publié de la recette : une photo pour chaque deal qui en annonce une (la base de
# l'essai en contient d'autres, laissés par les essais précédents)
while read -r pid; do
  [ -n "$pid" ] || continue
  [ "$pid" != "cccccccccc" ] || continue
  mkdir -p "$t/srv-recette/images/${pid:0:2}"; cp "$t/srv-recette/images/cc/cccccccccc.webp" "$t/srv-recette/images/${pid:0:2}/$pid.webp"
done < <(psqlr -d fidwastafid_recette -c "select public_id from public.deals where length(image_key) > 0")
printf '#!/usr/bin/env bash\nexit 0\n' > "$t/recreer.sh"; chmod +x "$t/recreer.sh"
printf '#!/usr/bin/env bash\nprintf "1|fws-publier-vague-08|0 8 * * *|t|select 1\\n2|fws-verifier-declenchements|*/10 * * * *|t|select 2\\n"\n' > "$t/cron.sh"; chmod +x "$t/cron.sh"
cat > "$t/signe.sh" <<SH
#!/usr/bin/env bash
set -euo pipefail
url="\$(grep -m1 '^INGESTION_DATABASE_URL=' "$SEC/recette-env" | cut -d= -f2-)"
hote="\$(sed -E 's#^postgres://[^@]+@([^:/]+).*#\1#' <<<"\$url")"; mdp="\$(sed -E 's#^postgres://fws_ingestion_recette:([^@]*)@.*#\1#' <<<"\$url")"
docker run --rm --network fws-recette_data -e PGPASSWORD="\$mdp" "$image_pg" psql -X -q -h "\$hote" -U fws_ingestion_recette -d fidwastafid_recette -v ON_ERROR_STOP=1 \
  -c "insert into public.ingestion_nonces (nonce, jeton_id) select 'repetition-essai-' || md5(random()::text), id from public.ingestion_jetons where nom = 'recette'" >/dev/null
echo 200
SH
chmod +x "$t/signe.sh"
python3 "$ici/bascule-web-simulateur.py" 18556 "$SEC/recette-env" "$t/panne" & sim_pid=$!
export CI=true FWS_BASCULE_WEB_RECREER="$t/recreer.sh" FWS_SANTE_URL="http://127.0.0.1:18556/api/sante" FWS_BASCULE_ATTENTE=1 \
  FWS_BASCULE_MAINTENANCE="$t/maintenance" FWS_BASCULE_ETAT="$t/etat-bascule" FWS_REPETITION_RAPPORT="$t/rapports" \
  FWS_REPETITION_SITE="http://127.0.0.1:18556" FWS_BASCULE_IMAGES_DOSSIER="$t/srv-recette/images" \
  FWS_IMAGES_RECETTE="$t/srv-recette/images" FWS_IMAGES_RACINE="$t/srv" FWS_IMAGES_ETAT="$t/etat-images" FWS_IMAGES_CLES="$t/cles.txt" \
  FWS_REPETITION_RESTAURER="$t/restaurer.sh" FWS_REPETITION_CRON_CMD="$t/cron.sh" FWS_REPETITION_APPEL_SIGNE="$t/signe.sh"
for _ in $(seq 1 20); do curl -s -o /dev/null "$FWS_SANTE_URL" && break; sleep 0.5; done
ok "recette jetable montée (base de recette, 1 deal publié avec photo, rôles, site simulé) ; production de l'essai notée"

# ── 2. Les estimations du script sont celles de bascule-ordre.md ─────────────────────────────────────────────────────────
doc="$depot_git/docs/migration/bascule-ordre.md"
doc_min() { # identifiant de ligne du tableau → minutes (premier nombre suivi de « min » dans la colonne Durée)
  awk -F'|' -v id="$1" '{ c = $2; gsub(/ /, "", c); if (c == id) { d = $4; if (match(d, /[0-9]+ min/)) { print substr(d, RSTART, RLENGTH - 4) + 0; exit } } }' "$doc"
}
est_script() { grep -E "^  \"$1\|" /usr/local/sbin/fws-repetition | cut -d'|' -f3; }
for id in A2 1 2 5 6 7 8 9 10 11 12 13 14; do
  [ "$(( $(est_script "$id") / 60 ))" = "$(doc_min "$id")" ] || ko "estimation de l'étape $id : script $(est_script "$id") s, document $(doc_min "$id") min"
done
[ "$(est_script 3-4)" = "$(( ($(doc_min 3) + $(doc_min 4)) * 60 ))" ] || ko "estimation des étapes 3 et 4 réunies"
ok "estimations du script = durées de bascule-ordre.md (A2, 1 à 14 ; 3 + 4 réunies)"

# ── 3. Répétition complète ──────────────────────────────────────────────────────────────────────────────────────────────
code=0
/usr/local/sbin/fws-repetition > "$t/rep.log" 2>&1 || code=$?
[ "$code" = "0" ] || { cat "$t/rep.log"; ko "répétition en échec (code $code)"; }
grep -qF '[3-4] COMPTAGE|public.deals|production=1|recette=1|OK' "$t/rep.log" || ko "ligne COMPTAGE absente de la sortie"
grep -q '^\[3-4\] ERREUR|autre|' "$t/rep.log" || ko "ligne ERREUR absente de la sortie"
! grep -rqF -e 'motdepasse-essai-42' -e 'x@y.z' "$t/rep.log" || ko "un secret ou une valeur apparaît dans la sortie"
ok "lignes COMPTAGE et ERREUR affichées sur la sortie standard, adresses et valeurs masquées"
rapport="$(find "$t/rapports" -name rapport.md | head -n 1)"
[ -s "$rapport" ] || ko "rapport absent"
for id in A1 A2 1 2 3-4 5 6 7 8 9 10 11 12 13 14 R1 R2; do
  grep -qE "^\| $id \| " "$rapport" || ko "étape $id absente du rapport"
  grep -qE "^REPETITION\|$id\|" "$t/rep.log" || ko "étape $id absente de la sortie"
done
! grep -q 'ÉCHEC\|NON JOUÉE' "$rapport" || { cat "$rapport"; ko "une étape n'est pas passée"; }
grep -qE "^\| 10 \| .* \| IGNORÉ \|" "$rapport" || ko "le compte administrateur n'est pas signalé « IGNORÉ »"
grep -qE "^\| 2 \| .* \| SUBSTITUÉ \|" "$rapport" || ko "la lecture des tâches pg_cron n'est pas signalée « SUBSTITUÉ »"
grep -qE "^\| A2 \| .* \| IGNORÉ \|" "$rapport" || ko "copie d'images sans clé de lecture : « IGNORÉ » attendu"
grep -q 'aucune tâche pg_cron de Supabase n.est désactivée' "$rapport" || ko "le rapport ne dit pas que rien n'est désactivé"
grep -q 'retour refusé comme prévu' "$rapport" && grep -q 'avec --perte-des-ecritures-du-serveur' "$rapport" || ko "retour refusé après la réouverture puis accepté avec l'option attendu"
grep -qE "^\| R1 \| .* \| [0-9]+ min [0-9]{2},[0-9] s \| — \| — \| OK \|" "$rapport" || ko "durée mesurée du retour arrière absente"
grep -qE "^\| 9 \| .* \| [0-9]+ min [0-9]{2},[0-9] s \| 5 min \| -?[0-9]+ s \| OK \|" "$rapport" || ko "durée mesurée comparée à l'estimation absente (étape 9)"
grep -q 'Total mesuré' "$rapport" || ko "total absent"
if [ "$(sha "$SEC/recette-env")" != "$normal_sha" ]; then
  # diagnostic sans valeur : nom de chaque variable et début de l'empreinte de sa ligne
  while IFS= read -r l; do printf 'avant  %s %s\n' "${l%%=*}" "$(printf '%s' "$l" | sha256sum | cut -c1-8)"; done < "$t/recette-env.avant"
  while IFS= read -r l; do printf 'après  %s %s\n' "${l%%=*}" "$(printf '%s' "$l" | sha256sum | cut -c1-8)"; done < "$SEC/recette-env"
  ko "recette-env n'est pas revenu à l'état d'avant la répétition"
fi
[ ! -e "$t/maintenance" ] && [ ! -e "$t/etat-bascule" ] || ko "témoin ou état de bascule restés"
[ "$(psqlr -d fidwastafid_recette -c "select count(*) from public.pipeline_runs where source = 'repetition'")" = "0" ] || ko "écriture de contrôle restée"
[ "$(psqlr -d postgres -c "select count(*) from pg_database where datname = 'fidwastafid_repetition_essai'")" = "0" ] || ko "base jetable restée"
! grep -rqF -e "$(cat "$SEC/recette-pg-web")" -e "$(cat "$SEC/recette-pg-ingestion")" -e "$(cat "$SEC/recette-ingestion-cle")" -e "$(cat "$SEC/recette-ingestion-jeton")" "$t/rep.log" "$rapport" \
  || ko "un secret apparaît dans la sortie ou le rapport"
ok "répétition complète sur la recette : 17 étapes dans le rapport, chronométrées et comparées aux estimations, retour arrière fait, recette remise à l'identique, aucun secret affiché"
echo "----- rapport -----"; cat "$rapport"; echo "----- fin du rapport -----"

# ── 4. Production de l'essai inchangée ───────────────────────────────────────────────────────────────────────────────────
[ "$prod_avant" = "$(sql "select count(*) from public.deals") $(sql "select count(*) from public.pipeline_runs")" ] || ko "la base de production de l'essai a changé"
[ ! -e /etc/fidwastafid/maintenance/actif ] && [ ! -e /var/lib/fidwastafid/bascule ] || ko "maintenance ou état de bascule de la production touchés"
[ "$(sql "select count(*) from public.pipeline_runs where source = 'repetition'")" = "0" ] || ko "écriture de contrôle dans la production"
ok "la production de l'essai (base, maintenance, état de bascule) n'a pas bougé"

# ── 5. GARDE-FOU : toute désignation de la production est refusée AVANT toute action ───────────────────────────────────────
[ ! -e /usr/local/bin/docker ] || ko "/usr/local/bin/docker existe déjà : l'essai ne le remplace pas"
cat > /usr/local/bin/docker <<'SH'
#!/bin/sh
# REPETITION-ESSAI-SHIM : trace tout appel à docker ; aucun appel ne doit avoir lieu avant le refus
echo "$*" >> /tmp/repetition-appels-docker
exit 97
SH
chmod +x /usr/local/bin/docker
: > "$t/garde.err"
env_avant="$(sha "$SEC/recette-env")"; etat_avant="$(ls "$t")"
for cas in "FWS_BASCULE_CONTENEUR=fws-base-postgres-1" "FWS_BASCULE_CONTENEUR_WEB=fws-web-1" "FWS_BASCULE_RESEAU=fws-data" \
  "FWS_BASCULE_COMPOSE=/etc/fidwastafid/compose.yml" "FWS_BASCULE_IMAGES_DOSSIER=/srv/fidwastafid/images" \
  "FWS_APP_ENV=/etc/fidwastafid/secrets/app-env" "FWS_BASCULE_ETAT=/var/lib/fidwastafid/bascule" \
  "FWS_BASCULE_MAINTENANCE=/etc/fidwastafid/maintenance/actif" "FWS_SANTE_URL=http://127.0.0.1:3000/api/sante"; do
  for sous in etat preparer serveur supabase; do
    rm -f /tmp/repetition-appels-docker
    code=0; env "${cas%%=*}=${cas#*=}" /usr/local/sbin/fws-bascule "$sous" --cible recette >/dev/null 2>"$t/garde.err" || code=$?
    [ "$code" = "4" ] || { cat "$t/garde.err"; ko "garde-fou fws-bascule $sous : $cas → code $code au lieu de 4"; }
    grep -q 'REFUSÉ (cible recette)' "$t/garde.err" || ko "garde-fou : message absent ($cas)"
    [ ! -e /tmp/repetition-appels-docker ] || ko "garde-fou : docker appelé avant le refus ($cas)"
  done
  # fws-repetition : refus avant tout, aucun dossier de rapport créé
  rm -rf "$t/rapports2"; rm -f /tmp/repetition-appels-docker; code=0
  env "${cas%%=*}=${cas#*=}" FWS_REPETITION_RAPPORT="$t/rapports2" /usr/local/sbin/fws-repetition >/dev/null 2>"$t/garde.err" || code=$?
  [ "$code" = "4" ] || { cat "$t/garde.err"; ko "garde-fou fws-repetition : $cas → code $code au lieu de 4"; }
  [ ! -e "$t/rapports2" ] && [ ! -e /tmp/repetition-appels-docker ] || ko "garde-fou fws-repetition : action avant le refus ($cas)"
done
# un secret de la production désigné par la cible recette (copie de fws-images aussi)
code=0; env FWS_IMAGES_RECETTE=/srv/fidwastafid/images "$ici/../bin/fws-images" copier recette --cles serveur --verifier >/dev/null 2>"$t/garde.err" || code=$?
[ "$code" != "0" ] && grep -q "dossier d'images de la production refusé" "$t/garde.err" || ko "fws-images : dossier de production accepté pour la cible recette"
# cible inconnue : usage
code=0; /usr/local/sbin/fws-bascule etat --cible autre >/dev/null 2>&1 || code=$?
[ "$code" = "2" ] || ko "cible inconnue : code $code au lieu de 2"
rm -f /usr/local/bin/docker /tmp/repetition-appels-docker
[ "$(sha "$SEC/recette-env")" = "$env_avant" ] && [ "$(ls "$t")" = "$etat_avant" ] || ko "garde-fou : recette-env ou un fichier de l'essai a changé pendant les refus"
ok "garde-fou : 9 désignations de la production × (etat, preparer, serveur, supabase, repetition) refusées (code 4) avant tout appel docker, tout fichier créé, tout rapport ; dossier d'images de production refusé par fws-images ; cible inconnue refusée (code 2)"

# ── 6. Arrêt au PREMIER échec : site en panne à l'étape 9 ──────────────────────────────────────────────────────────────
: > "$t/panne"
code=0; rm -rf "$t/rapports"; mkdir "$t/rapports"
/usr/local/sbin/fws-repetition > "$t/rep-ko.log" 2>&1 || code=$?
rm -f "$t/panne"
[ "$code" = "1" ] || { cat "$t/rep-ko.log"; ko "répétition avec site en panne : code $code au lieu de 1"; }
rapport_ko="$(find "$t/rapports" -name rapport.md | head -n 1)"
grep -qE "^\| 9 \| .* \| ÉCHEC \|" "$rapport_ko" || { cat "$rapport_ko"; ko "étape 9 non signalée en échec"; }
grep -qE "^\| 10 \| .* \| NON JOUÉE \|" "$rapport_ko" && grep -qE "^\| R1 \| .* \| NON JOUÉE \|" "$rapport_ko" || ko "les étapes suivantes devraient être NON JOUÉES"
grep -q 'Arrêt au premier échec : étape 9' "$rapport_ko" || ko "arrêt au premier échec non écrit"
ok "site en panne à l'étape 9 : arrêt au premier échec (exit 1), étapes suivantes NON JOUÉES, rapport écrit"
# remise de la recette de l'essai dans son état (le retour automatique de l'étape 9 a déjà réinstallé l'état « avant »)
cp "$(find "$t/rapports" -name 'recette-env.normal' | head -n 1)" "$SEC/recette-env"; chmod 0600 "$SEC/recette-env"
rm -rf "$t/etat-bascule" "$t/maintenance"

# ── 7. Supabase : toute connexion de la répétition est ouverte EN LECTURE SEULE ─────────────────────────────────────────────
# La base de recette de l'essai (rôle fws_web_recette, qui a le droit d'écrire) joue Supabase : seul le chemin de connexion est
# éprouvé, par la fonction supabase_client que fws-repetition (étape 2) et fws-recette-charger (étapes 3-4) utilisent seules.
for f in /usr/local/sbin/fws-repetition "$ici/../bin/fws-recette-charger"; do
  ! grep -E 'docker run' "$f" | grep -q 'DATABASE_URL' || ko "$(basename "$f") : connexion à Supabase hors de supabase_client"
  grep -qE 'donnees_copier|supabase_client' "$f" || ko "$(basename "$f") : ni donnees_copier ni supabase_client"
done
url_ro="postgres://fws_web_recette:$(cat "$SEC/recette-pg-web")@postgres:5432/fidwastafid_recette"
client_ro() { # commande sh -c (l'adresse est dans $DATABASE_URL)
  FWS_SUPABASE_RESEAU=fws-recette_data bash -c '. /usr/local/sbin/fws-recette-commun; supabase_client "$1" "$2"' _ "$url_ro" "$1"
}
[ "$(client_ro 'psql_ro -c "show transaction_read_only"')" = "on" ] || ko "la session Supabase n'est pas en lecture seule dès son ouverture (set session characteristics + show transaction_read_only)"
[ "$(client_ro 'psql_ro -c "select count(*) from public.deals"')" -ge 1 ] || ko "la lecture par le chemin Supabase échoue"
code=0
client_ro 'psql_ro -c "insert into public.pipeline_runs (source, run_id, cause) values ('"'"'ecriture-refusee'"'"', 1, '"'"'ko'"'"')"' >/dev/null 2>"$t/ro.err" || code=$?
[ "$code" != "0" ] && grep -q 'read-only transaction' "$t/ro.err" || { cat "$t/ro.err"; ko "une écriture par le chemin Supabase n'est pas refusée"; }
code=0
client_ro 'psql_ro -c "create table public.ecriture_refusee (a int)"' >/dev/null 2>"$t/ro.err" || code=$?
[ "$code" != "0" ] && grep -q 'read-only transaction' "$t/ro.err" || ko "une création de table par le chemin Supabase n'est pas refusée"
[ "$(psqlr -d fidwastafid_recette -c "select count(*) from public.pipeline_runs where source = 'ecriture-refusee'") $(psqlr -d fidwastafid_recette -c "select count(*) from pg_tables where tablename = 'ecriture_refusee'")" = "0 0" ] || ko "une écriture refusée a laissé une trace"
client_ro 'psql_ro -c "select 1" >/dev/null && pg_dump -d "$DATABASE_URL" --format=custom --no-owner --no-privileges -n public -f /tmp/essai.dump && psql_ro -c "show transaction_read_only"' | grep -qx on || ko "pg_dump par le chemin Supabase en échec"
# Arrêt si la session n'est PAS en lecture seule : le contrôle est affaibli à dessein (read write au lieu de read only) ; la session
# doit s'arrêter (code non nul, message d'arrêt) AVANT d'exécuter la requête demandée.
code=0
FWS_SUPABASE_RESEAU=fws-recette_data bash -c '. /usr/local/sbin/fws-recette-commun; PRELUDE_LECTURE_SEULE="${PRELUDE_LECTURE_SEULE//as transaction read only/as transaction read write}"; supabase_client "$1" "psql_ro -c \"select count(*) from public.deals\""' _ "$url_ro" >"$t/ro-sortie.txt" 2>"$t/ro.err" || code=$?
[ "$code" != "0" ] && grep -q 'PAS EN LECTURE SEULE' "$t/ro.err" "$t/ro-sortie.txt" && ! grep -qE '^[0-9]+$' "$t/ro-sortie.txt" || { cat "$t/ro.err" "$t/ro-sortie.txt"; ko "une session non en lecture seule ne s'arrête pas avant la lecture"; }
ok "Supabase : session en lecture seule dès l'ouverture (psql et pg_dump), lecture possible, INSERT et CREATE TABLE refusés (read-only transaction), aucune trace, aucune connexion hors de supabase_client"

# ── 8. Comptages : tables vidées exprès par la recette exclues, tout autre écart signalé ─────────────────────────────────
printf 'public.deals\t10\npublic.admins\t1\npublic.ingestion_nonces\t411\npublic.ingestion_depots\t18\npublic.votes\t16\npublic.users\t5\n' > "$t/c-prod.tsv"
printf 'public.deals\t10\npublic.admins\t0\npublic.ingestion_nonces\t0\npublic.ingestion_depots\t0\npublic.votes\t15\n' > "$t/c-rec.tsv"
sortie="$(bash -c '. /usr/local/sbin/fws-recette-commun; comparer_comptages "$1" "$2" "$EXCLUES_RECETTE"' _ "$t/c-prod.tsv" "$t/c-rec.tsv")"
echo "$sortie"
grep -qF 'COMPTAGE|public.ingestion_nonces|production=411|recette=0|exclue (recette)' <<<"$sortie" || ko "ingestion_nonces non exclue du comptage"
grep -qF 'COMPTAGE|public.ingestion_depots|production=18|recette=0|exclue (recette)' <<<"$sortie" || ko "ingestion_depots non exclue du comptage"
grep -qF 'COMPTAGE|public.admins|production=1|recette=0|exclue (recette)' <<<"$sortie" || ko "admins non exclue du comptage"
grep -qF 'COMPTAGE|public.votes|production=16|recette=15|ECART' <<<"$sortie" || ko "un écart réel (votes) n'est pas signalé"
grep -qF 'COMPTAGE|public.users|production=5|recette=absente|ECART' <<<"$sortie" || ko "une table absente n'est pas signalée"
grep -qF 'COMPTAGE|écarts=2' <<<"$sortie" || ko "total des écarts réels attendu : 2 (votes, users)"
printf 'public.admins\t1\n' > "$t/c-prod2.tsv"; printf 'public.admins\t3\n' > "$t/c-rec2.tsv"
bash -c '. /usr/local/sbin/fws-recette-commun; comparer_comptages "$1" "$2" "$EXCLUES_RECETTE"' _ "$t/c-prod2.tsv" "$t/c-rec2.tsv" | grep -qF 'COMPTAGE|public.admins|production=1|recette=3|ECART' || ko "une table exclue non vide n'est pas signalée"
# classement des erreurs : le message attendu de pg_restore n'est plus « autre »
cl="$(printf 'pg_restore: error: could not execute query: ERROR:  schema "public" already exists\nCommand was: CREATE SCHEMA public;\npg_restore: error: could not execute query: ERROR:  role "x" does not exist\n' | awk -f "$depot_git/ops/vps/etc/recette-classer-erreurs.awk" | cut -f1)"
[ "$(sed -n 1p <<<"$cl")" = "attendue (schéma public déjà créé par PostgreSQL)" ] && [ "$(sed -n 2p <<<"$cl")" = "rôle absent" ] || ko "classement des erreurs de pg_restore : $cl"
ok "comptages : ingestion_depots, ingestion_nonces et les tables vidées exprès sont « exclue (recette) » ; écarts réels et table absente signalés ; schéma public attendu classé"

echo "REPETITION-ESSAI|essai complet réussi"
