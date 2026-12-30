#!/usr/bin/env bash
# ESSAI DE LA COPIE DE SUPABASE VERS LA BASE DU SERVEUR (BASCULE-CHEMIN) — machine jetable (runner CI), jamais le serveur.
# « Supabase » est une base jetable (conteneur PostgreSQL sur un réseau d'essai) copiée de la base d'essai. Prouve, avec le VRAI
# fws-donnees (même code commun que la répétition) :
#   1. refus tant que le site n'est pas gelé (code 3, rien n'est touché) ;
#   2. une erreur de restauration INATTENDUE (rôle absent) arrête l'étape : base d'avant remise en service, rien d'écrit ;
#   3. restauration dans une base qui possède déjà son schéma public (erreur « attendue » classée), toutes les tables copiées dont
#      ingestion_depots et ingestion_nonces, comptages sans écart, séquences remises au niveau max(colonne) et contrôlées,
#      rôles et tâches du serveur intacts, migrations propres au serveur rejouées, base de côté supprimée.
#   usage (root, depuis la racine du dépôt) : donnees-essai.sh
set -euo pipefail
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[ "${CI:-}" = "true" ] || { echo "refusé hors CI (CI=true)" >&2; exit 2; }
[ -s /etc/fidwastafid/ci-essai ] || { echo "environnement d'essai absent" >&2; exit 2; }
[ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "ceci ressemble au serveur : refusé" >&2; exit 2; }
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
t="$(mktemp -d)"
image_pg="$(cat /etc/fidwastafid/ci-essai)"
reseau=fws-essai-supabase
source_nom=fws-supabase-essai
ok() { echo "ok : $*"; }
ko() { echo "KO : $*" >&2; exit 1; }
sql() { psqlb -At -c "$1"; }
src() { docker exec -i -u postgres "$source_nom" psql -X -q -At -v ON_ERROR_STOP=1 -d postgres "$@"; }
nettoyer() { docker rm -f "$source_nom" >/dev/null 2>&1 || true; docker network rm "$reseau" >/dev/null 2>&1 || true; rm -rf "$t"; }
trap nettoyer EXIT

install -m 0755 "$ici/../bin/fws-donnees" "$ici/../bin/fws-donnees-commun" /usr/local/sbin/

# ── « Supabase » : une base jetable, copie des schémas public et analytique de la base d'essai ───────────────────────────────
docker network rm "$reseau" >/dev/null 2>&1 || true
docker network create "$reseau" >/dev/null
docker rm -f "$source_nom" >/dev/null 2>&1 || true
docker run -d --name "$source_nom" --network "$reseau" -e POSTGRES_PASSWORD=essai-source "$image_pg" \
  postgres -c shared_preload_libraries=pg_cron -c cron.database_name=postgres >/dev/null
for _ in $(seq 1 90); do
  [ "$(docker logs "$source_nom" 2>&1 | grep -c 'ready to accept connections')" -ge 2 ] && break
  sleep 1
done
src -c "select 1" >/dev/null || ko "la base jetable « Supabase » ne démarre pas"
src -f - < /opt/fidwastafid/ops/vps/etc/base-roles.sql >/dev/null
src -f - < /opt/fidwastafid/ops/vps/etc/base-preparer.sql >/dev/null
src -c "create extension if not exists unaccent" >/dev/null
pgb pg_dump -d "$BASE" --format=custom --no-owner --no-privileges -n public -n analytique > "$t/prod.dump"
docker exec -i -u postgres "$source_nom" pg_restore -d postgres --no-owner --no-privileges < "$t/prod.dump" >/dev/null 2>&1 || true
[ "$(src -c 'select count(*) from public.deals')" = "$(sql 'select count(*) from public.deals')" ] || ko "la copie de la base d'essai (Supabase simulé) est incomplète"
# ce que la copie doit retrouver : une ligne que la base du serveur n'a pas, des séquences basses, tables d'ingestion
src -c "drop table if exists public.schema_migrations_auth, public.schema_migrations_serveur, analytique.couvertures, analytique.rapports_periodes, analytique.pression_promo, analytique.controle_prix_barres, analytique.barometre_mensuel" >/dev/null   # tables du serveur : absentes de Supabase (le serveur rejoue ses migrations)
src -c "do \$\$ declare f record; begin for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname = 'public' and p.proname in ('controle_messages','resume_hebdomadaire_messages','declenchement_noter','purger_ecartes','activer_taches_internes','desactiver_taches_internes','purge_images_rapport','purge_lignes_rapport')) or (n.nspname = 'http_prive' and p.proname = 'ecarts_du_jour') or (n.nspname = 'analytique' and p.proname in ('rapports_mesures','calculer_rapports','exiger_administrateur','rapport_pression_promo','rapport_prix_barres','rapport_barometre')) loop execute 'drop function ' || f.sig; end loop; end \$\$" >/dev/null   # fonctions des migrations du serveur : absentes de Supabase
src -c "insert into public.enseignes (slug, nom) values ('essai-donnees', 'Essai données')" >/dev/null
src -c "select setval(quote_ident(n.nspname) || '.' || quote_ident(c.relname), 1, false) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'S' and n.nspname in ('public', 'analytique')" >/dev/null
[ "$(sql "select count(*) from public.enseignes where slug = 'essai-donnees'")" = "0" ] || ko "la ligne d'essai est déjà dans la base du serveur"
ok "Supabase simulé prêt : copie de la base d'essai, une enseigne en plus, séquences abaissées"

APP_ENV="$t/app-env"
printf 'INGESTION_ACTIVE=off\nDATABASE_URL=postgres://postgres.essai:mdp-supabase-essai@db.essai.supabase.co:5432/postgres\n' > "$APP_ENV"
export FWS_APP_ENV="$APP_ENV" FWS_BASCULE_MAINTENANCE="$t/maintenance" FWS_DONNEES_URL="postgres://postgres:essai-source@$source_nom:5432/postgres" \
  FWS_SUPABASE_RESEAU="$reseau"
n_avant="$(sql 'select count(*) from public.enseignes')"
roles_avant="$(sql "select md5(string_agg(rolname, ',' order by rolname)) from pg_roles where rolname like 'fws\\_%'")"

# ── 1. refus tant que le site n'est pas gelé ───────────────────────────────────────────────────────────────────────────
code=0
/usr/local/sbin/fws-donnees production --remplacer > "$t/refus.log" 2>&1 || code=$?
[ "$code" = "3" ] || { cat "$t/refus.log"; ko "copie acceptée sans maintenance (code $code au lieu de 3)"; }
[ "$(sql 'select count(*) from public.enseignes')" = "$n_avant" ] || ko "le refus a touché la base"
code=0
/usr/local/sbin/fws-donnees production > "$t/usage.log" 2>&1 || code=$?
[ "$code" = "2" ] || ko "sans --remplacer, l'usage devrait être refusé (code 2)"
ok "site non gelé : refus (code 3), rien touché ; sans --remplacer : usage (code 2)"
: > "$t/maintenance"

# ── 2. erreur de restauration INATTENDUE : l'étape s'arrête, la base d'avant revient ──────────────────────────────────────
src -c "create role role_fantome_essai" >/dev/null
src -c "create policy essai_fantome on public.enseignes to role_fantome_essai using (true)" >/dev/null
code=0
/usr/local/sbin/fws-donnees production --remplacer > "$t/ko.log" 2>&1 || code=$?
[ "$code" != "0" ] || { cat "$t/ko.log"; ko "une erreur de restauration inattendue n'a pas arrêté l'étape"; }
grep -q '^ERREUR|rôle absent|' "$t/ko.log" || { cat "$t/ko.log"; ko "l'erreur « rôle absent » n'est pas affichée"; }
grep -q 'inattendues' "$t/ko.log" || ko "l'arrêt sur erreur inattendue n'est pas dit"
[ "$(psqlb -d postgres -At -c "select count(*) from pg_database where datname = 'fidwastafid_avant'")" = "0" ] || ko "la base de côté est restée"
[ "$(sql 'select count(*) from public.enseignes')" = "$n_avant" ] || ko "retour arrière : la base d'avant n'est pas revenue"
[ "$(sql "select count(*) from public.enseignes where slug = 'essai-donnees'")" = "0" ] || ko "retour arrière : des données de Supabase sont restées"
ok "erreur inattendue (rôle absent) : étape arrêtée, base d'avant remise en service, rien d'écrit"

# ── 3. copie complète ─────────────────────────────────────────────────────────────────────────────────────────────────
src -c "drop policy essai_fantome on public.enseignes" >/dev/null
src -c "drop role role_fantome_essai" >/dev/null
/usr/local/sbin/fws-donnees production --remplacer > "$t/ok.log" 2>&1 || { tail -n 40 "$t/ok.log"; ko "copie en échec"; }
grep -q '^ERREUR|attendue (schéma public déjà créé par PostgreSQL)|' "$t/ok.log" || { cat "$t/ok.log"; ko "l'erreur attendue sur le schéma public n'est pas classée « attendue »"; }
! grep -q '^ERREUR|\(autre\|rôle absent\|extension\)' "$t/ok.log" || ko "une erreur inattendue a été admise"
grep -q '^COMPTAGE|écarts=0$' "$t/ok.log" || ko "comptages : écarts"
! grep -q '^COMPTAGE|.*|ECART$' "$t/ok.log" || ko "une table est en écart"
! grep -q '|exclue' "$t/ok.log" || ko "une table est exclue du comptage en production"
for tb in public.ingestion_depots public.ingestion_nonces public.deals public.users; do
  grep -q "^COMPTAGE|$tb|production=[0-9]*|recette=[0-9]*|OK$" "$t/ok.log" || ko "table $tb non comptée ou en écart"
done
grep -q '^SEQUENCE|' "$t/ok.log" && ! grep -q '|BAS$' "$t/ok.log" || { grep '^SEQUENCE' "$t/ok.log" || true; ko "séquences : absentes ou basses"; }
grep -q '^SEQUENCE|public.deals_id_seq|max=[0-9]*|niveau=[0-9]*|OK$' "$t/ok.log" || ko "séquence de deals non contrôlée"
grep -q '^DONNEES|rôles fws_\*|identiques' "$t/ok.log" && grep -q '^DONNEES|connexions fws_web et fws_ingestion|ok' "$t/ok.log" \
  && grep -q '^DONNEES|résultat|ok' "$t/ok.log" || ko "contrôles des rôles et des tâches absents"
[ "$(sql "select count(*) from public.enseignes where slug = 'essai-donnees'")" = "1" ] || ko "les données de Supabase ne sont pas dans la base du serveur"
[ "$(sql 'select count(*) from public.enseignes')" = "$(src -c 'select count(*) from public.enseignes')" ] || ko "enseignes : serveur et Supabase différents"
[ "$(sql 'select count(*) from public.schema_migrations_serveur')" -ge 1 ] || ko "migrations propres au serveur non rejouées"
[ "$(sql "select md5(string_agg(rolname, ',' order by rolname)) from pg_roles where rolname like 'fws\\_%'")" = "$roles_avant" ] || ko "rôles du serveur modifiés"
[ "$(psqlb -d postgres -At -c "select count(*) from pg_database where datname = 'fidwastafid_avant'")" = "0" ] || ko "la base de côté est restée"
# séquence : la prochaine valeur dépasse le max (une insertion réussit sans collision)
sql "insert into public.enseignes (slug, nom) values ('essai-donnees-2', 'Essai données 2')" >/dev/null || ko "insertion après copie en échec (séquence basse ?)"
sql "delete from public.enseignes where slug = 'essai-donnees-2'" >/dev/null
# Supabase n'a rien reçu : l'enseigne d'essai de la copie n'a pas été écrite chez lui
[ "$(src -c "select count(*) from public.enseignes where slug = 'essai-donnees-2'")" = "0" ] || ko "écriture chez Supabase"
ok "copie complète : schéma public déjà présent (erreur attendue classée), 0 écart de comptage dont ingestion_depots et ingestion_nonces, séquences remises au niveau et contrôlées, rôles et tâches intacts, migrations du serveur rejouées, base de côté supprimée, rien écrit chez Supabase"
echo "DONNEES-ESSAI|essai complet réussi"
