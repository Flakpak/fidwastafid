#!/usr/bin/env bash
# Essai de la recette de l'API d'ingestion (DATA-3b), sur une base jetable déjà migrée (base « postgres » du service
# PostgreSQL de la CI, ou d'un conteneur d'essai). Tout s'exécute dans des transactions ANNULÉES : rien n'est conservé.
#   1. ops/vps/etc/recette-anonymiser.sql s'exécute en entier (jamais « do $ » ou « end $; » tronqués) ;
#   2. ops/vps/etc/recette-ingestion.sql donne EXACTEMENT les mêmes droits que la section fws_ingestion de
#      ops/vps/etc/base-droits.sql (tables, séquences, fonctions, schémas, attributs du rôle) : tout écart échoue.
# Connexion : ADMIN_URL (URL d'un rôle pouvant créer des rôles, ex. postgres), ou PG_CONTENEUR (conteneur où lancer psql).
# Deux adaptations, seules : « commit; » final remplacé par « rollback; », et le nom de la base visée par les
# « grant connect » remplacé par la base courante ; l'essai vérifie que « update cron.job » figure toujours dans le
# fichier (le rôle postgres de l'image Supabase n'a pas le droit de l'exécuter : il n'est pas rejoué ici).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../etc"
TMP_ESSAI="$(mktemp -d)"
trap 'rm -rf "$TMP_ESSAI"' EXIT

pg() { # SQL sur l'entrée standard
  if [ -n "${PG_CONTENEUR:-}" ]; then docker exec -i "$PG_CONTENEUR" psql -X -q -At -v ON_ERROR_STOP=1 -U postgres -d postgres -f -
  else psql -X -q -At -v ON_ERROR_STOP=1 "${ADMIN_URL:?ADMIN_URL ou PG_CONTENEUR requis}" -f -; fi
}
ECHECS=0
ko() { echo "KO $*"; ECHECS=$((ECHECS + 1)); }

# --- 1. anonymisation
grep -q '^update cron.job set active = false;' recette-anonymiser.sql || ko "recette-anonymiser.sql : « update cron.job set active = false; » absent"
if sed -E 's/^commit;/rollback;/; s/^update cron\.job set active = false;/select 1;/' recette-anonymiser.sql | pg >/dev/null 2>"$TMP_ESSAI/err.txt"; then
  echo "OK  recette-anonymiser.sql exécuté en entier (transaction annulée)"
else ko "recette-anonymiser.sql en erreur : $(head -c 300 "$TMP_ESSAI/err.txt")"; fi
ouvertures="$(grep -cE '^do \$\$' recette-anonymiser.sql recette-ingestion.sql | awk -F: '{s+=$2} END {print s}')"
fermetures="$(grep -cE '^end \$\$;' recette-anonymiser.sql recette-ingestion.sql | awk -F: '{s+=$2} END {print s}')"
if [ "$ouvertures" = "$fermetures" ] && [ "$ouvertures" -ge 1 ]; then echo "OK  blocs « do \$\$ » ($ouvertures) tous fermés"; else ko "blocs do \$\$ : $ouvertures ouverts, $fermetures fermés"; fi

# --- 2. mêmes droits
etat() { # droits effectifs du rôle $1 : attributs, tables, séquences, fonctions (droits explicites), schémas, connexion
  cat <<SQL
select 'ATTR|' || rolcanlogin || '|' || rolbypassrls || '|' || rolconnlimit || '|' || rolsuper || '|' || rolcreatedb || '|' || rolcreaterole from pg_roles where rolname = '$1';
select 'TABLE|' || n.nspname || '.' || c.relname || '|' || p
  from pg_class c join pg_namespace n on n.oid = c.relnamespace,
       unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
 where c.relkind in ('r','p','v','m') and n.nspname in ('public','analytique','auth_app','http_prive') and has_table_privilege('$1', c.oid, p);
select 'SEQ|' || n.nspname || '.' || c.relname || '|' || p
  from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['USAGE','SELECT','UPDATE']) p
 where c.relkind = 'S' and n.nspname in ('public','analytique','auth_app') and has_sequence_privilege('$1', c.oid, p);
select 'FUNC|' || p.oid::regprocedure::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('public','analytique','auth_app')
   and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                where a.grantee = (select oid from pg_roles where rolname = '$1') and a.privilege_type = 'EXECUTE');
select 'SCHEMA|' || n.nspname || '|' || p
  from pg_namespace n, unnest(array['USAGE','CREATE']) p
 where n.nspname in ('public','analytique','auth_app','http_prive')
   and exists (select 1 from aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
                where a.grantee = (select oid from pg_roles where rolname = '$1') and a.privilege_type = p);
select 'DB|' || has_database_privilege('$1', current_database(), 'CONNECT');
SQL
}
BASE="$(echo "select current_database();" | pg)"
for r in fws_ingestion fws_ingestion_recette; do
  [ "$(echo "select count(*) from pg_roles where rolname = '$r'" | pg)" = "0" ] || ko "le rôle $r existe déjà dans cette base : essai refusé"
done
renommer() { sed -E "s/database (fidwastafid|fidwastafid_recette)( |;)/database \"$BASE\"\2/"; }
{
  echo "begin;"
  echo "create schema if not exists auth_app;"   # absent des migrations de la base de données ; présent en production
  grep -v 'pg_read_all_settings' base-roles.sql
  echo "create role fws_ingestion_recette login bypassrls connection limit 5;"
  renommer < base-droits.sql | sed -E '/cron/d' | sed -E '/^grant execute on function public\.controle_messages/,/to fws_planif;/d' | grep -vE 'to fws_sauvegarde;|^alter default privileges'   # droits superutilisateur (pg_switch_wal) : étrangers à l'ingestion
  renommer < recette-ingestion.sql | sed -E 's/^begin;$//; s/^commit;$//'
  echo "select '#PRODUCTION';"; etat fws_ingestion
  echo "select '#RECETTE';"; etat fws_ingestion_recette
  echo "rollback;"
} | pg > "$TMP_ESSAI/sortie.txt" 2>"$TMP_ESSAI/err.txt" || ko "application des droits en erreur : $(head -c 400 "$TMP_ESSAI/err.txt")"
awk -v d="$TMP_ESSAI" '/^#PRODUCTION/ {m=1; next} /^#RECETTE/ {m=2; next} m==1 {print > (d "/prod.txt")} m==2 {print > (d "/rec.txt")}' "$TMP_ESSAI/sortie.txt"
for f in prod rec; do touch "$TMP_ESSAI/$f.txt"; sed -i 's/fws_ingestion_recette/ROLE/g; s/fws_ingestion/ROLE/g' "$TMP_ESSAI/$f.txt"; sort -o "$TMP_ESSAI/$f.txt" "$TMP_ESSAI/$f.txt"; done
nb="$(wc -l < "$TMP_ESSAI/prod.txt")"
if [ "$nb" -lt 20 ]; then ko "droits de fws_ingestion introuvables ($nb lignes) : essai invalide"
elif diff "$TMP_ESSAI/prod.txt" "$TMP_ESSAI/rec.txt" > "$TMP_ESSAI/ecart.txt"; then echo "OK  recette-ingestion.sql et base-droits.sql : droits identiques ($nb privilèges comparés)"
else ko "droits différents entre fws_ingestion et fws_ingestion_recette :"; head -20 "$TMP_ESSAI/ecart.txt"; fi

[ "$ECHECS" -eq 0 ] || { echo "$ECHECS échec(s)"; exit 1; }
echo "recette-ingestion-test : tout est conforme"
