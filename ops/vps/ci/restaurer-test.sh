#!/usr/bin/env bash
# Essai de la restauration (DATA-4r) sur la base jetable préparée par base-test.sh. CI seulement.
#   usage (root, depuis la racine du dépôt, appelé par base-test.sh) : restaurer-test.sh <clé age d'essai>
set -euo pipefail
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
cle="${1:?clé d essai}"
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ -s /etc/fidwastafid/ci-essai ] || { echo "environnement d'essai absent" >&2; exit 2; }
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
t="$(mktemp -d)"
depot=/srv/fidwastafid/sauvegardes
audience=/srv/fidwastafid/audience
install -m 0755 ops/vps/bin/fws-base-restaurer ops/vps/bin/fws-appliquer /usr/local/sbin/

ko() { echo "KO : $*"; [ ! -f "$t/sortie" ] || tail -n 30 "$t/sortie"; exit 1; }
comptages() { psqlb -At -F '|' <<<"$REQUETE_COMPTAGES"; }
sql() { psqlb -At -c "$1"; }
# restaurer <code attendu> <fichier ou commande de flux> <arguments...>
restaurer() {
  local attendu="$1" flux="$2" code=0; shift 2
  /usr/local/sbin/fws-base-restaurer "$@" <"$flux" >"$t/sortie" 2>&1 || code=$?
  [ "$code" = "$attendu" ] || ko "restaurer $* : code $code au lieu de $attendu"
  propre
}
dit() { grep -q -- "$1" "$t/sortie" || ko "message attendu absent : $1"; }
propre() {
  [ ! -e /run/fws-restauration ] || ko "mémoire de travail restée"
  [ -z "$(docker ps -aq --filter name=fws-restaurer-essai)" ] || ko "conteneur jetable resté"
  [ "$(sql "select count(*) from pg_database where datname = 'fidwastafid_avant'")" = "0" ] || ko "base mise de côté restée"
}
dernier() { find "$depot/$1" -name '*.age' | sort | tail -n 1; }
dechiffrer() { age -d -i "$cle" "$1"; }
nb_dumps() { find "$depot/dump" -name '*.age' | wc -l; }

echo "== base vide de référence"
comptages >"$t/vide"

echo "== archive de dump avec des données"
/usr/local/sbin/fws-base essai-donnees
sql "insert into auth_app.\"user\" (id, name, email) values ('00000000-0000-4000-8000-0000000000aa', 'Personne Réelle', 'personne.reelle@example.test'); insert into auth_app.account (id, \"accountId\", \"providerId\", \"userId\", password) values ('00000000-0000-4000-8000-0000000000ab', 'a', 'credential', '00000000-0000-4000-8000-0000000000aa', 'empreinte')" >/dev/null
sleep 1
/usr/local/sbin/fws-sauvegarde dump >/dev/null
dechiffrer "$(dernier dump)" >"$t/dump.tar"
comptages >"$t/avec"

echo "== cible non vide sans --remplacer : refus"
sql "insert into enseignes (slug, nom) values ('apres-dump', 'Après le dump')" >/dev/null
comptages >"$t/avant"
restaurer 3 "$t/dump.tar" production
dit "n'est pas vide"
comptages | diff "$t/avant" - || ko "la base a changé après un refus"

echo "== flux tronqué, octets quelconques, archive incomplète, comptages faux : échec propre"
n="$(nb_dumps)"
head -c 100000 "$t/dump.tar" >"$t/tronque"
restaurer 1 "$t/tronque" production --remplacer
dit "flux tronqué"
taille="$(stat -c %s "$t/dump.tar")"
head -c "$((taille - 10240))" "$t/dump.tar" >"$t/tronque"
restaurer 1 "$t/tronque" production --remplacer
head -c 20480 /dev/urandom >"$t/bruit"
restaurer 1 "$t/bruit" production --remplacer
: >"$t/rien"
restaurer 1 "$t/rien" production --remplacer
dit "flux vide"
mkdir "$t/d" && tar -C "$t/d" -xf "$t/dump.tar"
tar -C "$t/d" -cf "$t/incomplet" base.dump roles.sql audience
restaurer 1 "$t/incomplet" production --remplacer
dit "comptages.tsv absent"
ln -s /etc/passwd "$t/d/audience/lien"
tar -C "$t/d" -cf "$t/lien" base.dump roles.sql comptages.tsv audience
rm "$t/d/audience/lien"
restaurer 1 "$t/lien" production --remplacer
dit "lien ou fichier spécial"
cp "$t/d/base.dump" "$t/d/bon.dump"
head -c 2000 "$t/d/bon.dump" >"$t/d/base.dump"
tar -C "$t/d" -cf "$t/abime" base.dump roles.sql comptages.tsv audience
restaurer 1 "$t/abime" production --remplacer
dit "base.dump invalide"
mv "$t/d/bon.dump" "$t/d/base.dump"
awk -F'\t' -v OFS='\t' '$1 == "public.deals" {$2 = $2 + 1} 1' "$t/d/comptages.tsv" >"$t/d/c" && mv "$t/d/c" "$t/d/comptages.tsv"
tar -C "$t/d" -cf "$t/faux" base.dump roles.sql comptages.tsv audience
restaurer 1 "$t/faux" production --remplacer
dit "comptages différents"
[ "$(nb_dumps)" = "$n" ] || ko "une archive invalide ne doit rien déclencher sur la cible"
comptages | diff "$t/avant" - || ko "la base a changé après une archive invalide"

echo "== échec après la mise de côté : retour à la base d'avant"
export FWS_CI_ECHEC_APRES_BASCULE=1
sleep 1
restaurer 1 "$t/dump.tar" production --remplacer
unset FWS_CI_ECHEC_APRES_BASCULE
dit "base d'avant la restauration remise en service"
comptages | diff "$t/avant" - || ko "retour arrière : la base a changé"

echo "== --remplacer : sauvegarde préalable, contenu de l'archive, audience"
# DATA-4b : tâches internes actives avant la restauration (le réglage fws.taches_actives vit dans la base recréée)
install -d /var/lib/fidwastafid/taches; : > /var/lib/fidwastafid/taches/active
sql "select public.activer_taches_internes()" >/dev/null
echo '{"apres":true}' >"$audience/apres.json"
n="$(nb_dumps)"
sleep 1
restaurer 0 "$t/dump.tar" production --remplacer
dit "comptages identiques"
[ "$(sql "select count(*) from cron.job")" = "6" ] && [ "$(sql "select current_setting('fws.taches_actives', true)")" = "on" ] || ko "tâches internes non reposées après la restauration"
dit "tâches internes reposées (6 tâches pg_cron, réglage fws.taches_actives) après la restauration"
sql "select public.desactiver_taches_internes()" >/dev/null; rm -f /var/lib/fidwastafid/taches/active
[ "$(nb_dumps)" -gt "$n" ] || ko "aucune sauvegarde préalable"
dechiffrer "$(dernier dump)" | tar -xOf - comptages.tsv | tr '\t' '|' | diff "$t/avant" - || ko "la sauvegarde préalable ne contient pas l'état d'avant"
comptages | diff "$t/avec" - || ko "comptages après restauration"
[ "$(sql "select count(*) from enseignes where slug = 'apres-dump'")" = "0" ] || ko "ligne postérieure toujours là"
[ ! -e "$audience/apres.json" ] && [ -s "$audience/essai.json" ] || ko "audience/ non restaurée"
# droits et mots de passe du serveur
PGPASSWORD="$(cat "$SECRETS/base-pg-web")" docker run --rm --network fws-data -e PGPASSWORD --entrypoint psql "$(image_base)" -h 172.30.21.10 -U fws_web -d "$BASE" -X -At -c 'select count(*) from deals' >/dev/null || ko "fws_web ne lit pas la base restaurée"
bash ops/vps/ci/base-droits-essai.sh | tail -n 1

echo "== vider : retour à l'état vide"
sleep 1
/usr/local/sbin/fws-base vider >"$t/sortie" 2>&1 || ko "vider"
comptages | diff "$t/vide" - || ko "la base vidée diffère de la base vide"

echo "== cible vide sans --remplacer : audience/ non touchée"
echo '{"apres":true}' >"$audience/apres.json"
restaurer 0 "$t/dump.tar" production
comptages | diff "$t/avec" - || ko "comptages sur base vide"
[ -e "$audience/apres.json" ] || ko "audience/ modifiée sans --remplacer"

echo "== restauration à un instant donné"
sleep 1
/usr/local/sbin/fws-base vider >/dev/null
sleep 1
/usr/local/sbin/fws-sauvegarde base >/dev/null
base="$(dernier base)"
instant="$(/usr/local/sbin/fws-base essai-instant | sed -n 's/^INSTANT|//p')"
[ -n "$instant" ] || ko "instant non produit"
sleep 1
/usr/local/sbin/fws-sauvegarde wal >/dev/null
h="${base##*-}"
{
  dechiffrer "$base"
  for w in "$depot"/wal/*.age; do
    n="${w##*-}"
    [[ "$n" < "$h" ]] || dechiffrer "$w"
  done
} >"$t/instant.tar"
comptages >"$t/avant"
restaurer 0 "$t/instant.tar" essai --instant "$instant"
dit "marques d'essai présentes|essai-pitr-avant$"
comptages | diff "$t/avant" - || ko "essai : la base en service a changé"
restaurer 1 "$t/instant.tar" essai --instant 2099-01-01T00:00:00Z
dit "instant non atteint"
dechiffrer "$base" >"$t/sans-wal.tar"
restaurer 1 "$t/sans-wal.tar" essai --instant "$instant"
sql "delete from enseignes where slug like 'essai-pitr-%'" >/dev/null
restaurer 0 "$t/instant.tar" production --instant "$instant"
[ "$(sql "select string_agg(slug, ',') from enseignes where slug like 'essai-pitr-%'")" = "essai-pitr-avant" ] || ko "instant appliqué à la base : marques"

echo "== recette : restauration anonymisée"
install -m 0644 ops/vps/etc/compose-recette.yml /etc/fidwastafid/
printf 'essai-recette-%s' "$RANDOM$RANDOM$RANDOM" >/etc/fidwastafid/secrets/recette-pg-postgres
install -d /srv/fidwastafid-recette/postgres /srv/fidwastafid-recette/cache/web
printf 'PG_IMAGE=%s\n' "$(image_base)" >/var/lib/fidwastafid/recette-images.env
restaurer 1 "$t/dump.tar" recette
dit "base de recette arrêtée"
docker compose -f /etc/fidwastafid/compose-recette.yml --env-file /var/lib/fidwastafid/recette-images.env up -d --wait postgres >/dev/null 2>&1
psqlr() { docker exec -i fws-recette-postgres-1 sh -c 'export PGPASSWORD="$(cat /run/secrets/pg_super)"; exec psql -X -q -At -v ON_ERROR_STOP=1 -U postgres "$@"' sh "$@"; }
psqlr -d postgres -c 'create database fidwastafid_recette'
psqlr -d fidwastafid_recette -f - <ops/vps/etc/recette-preparer.sql >/dev/null
restaurer 0 "$t/dump.tar" recette
dit "recette anonymisée"
[ "$(psqlr -d fidwastafid_recette -c "select count(*) from deals")" = "200" ] || ko "recette : deals"
[ "$(psqlr -d fidwastafid_recette -c "select email || ' ' || name from auth_app.\"user\"")" = "membre-1@recette.invalid membre-1" ] || ko "recette : compte non anonymisé"
[ "$(psqlr -d fidwastafid_recette -c "select count(*) from auth_app.account")" = "0" ] || ko "recette : mot de passe conservé"
[ "$(psqlr -d fidwastafid_recette -c "select has_table_privilege('fws_web_recette', 'public.deals', 'select')")" = "t" ] || ko "recette : droits"
restaurer 3 "$t/dump.tar" recette
restaurer 0 "$t/dump.tar" recette --remplacer
[ "$(find /srv/fidwastafid-recette/sauvegardes -name 'recette-*.dump.age' | wc -l)" = "1" ] || ko "recette : aucune sauvegarde préalable"
docker rm -f fws-recette-postgres-1 >/dev/null

echo "== lecture des archives chiffrées (fws-appliquer)"
grep -q '^dump/dump-' < <(/usr/local/sbin/fws-appliquer --sauvegarde-lire liste) || ko "liste"
f="$(dernier dump)"
/usr/local/sbin/fws-appliquer --sauvegarde-lire "${f#"$depot"/}" | cmp - "$f" || ko "archive envoyée différente"
if /usr/local/sbin/fws-appliquer --sauvegarde-lire ../../etc/passwd >/dev/null 2>&1; then ko "chemin accepté"; fi
if /usr/local/sbin/fws-appliquer --base-restaurer production --forcer >/dev/null 2>&1; then ko "argument accepté"; fi

echo "== aucun fichier en clair restant"
rm -rf "${t:?}"
restes="$(find /run /srv /var/lib/fidwastafid /tmp /dev/shm -xdev \( -name base.dump -o -name comptages.tsv -o -name roles.sql -o -name flux.tar \) 2>/dev/null | grep -v '^/tmp/tmp\.' || true)"
[ -z "$restes" ] || { echo "KO : fichiers en clair : $restes"; exit 1; }
echo "RESTAURATION|essai complet réussi"
