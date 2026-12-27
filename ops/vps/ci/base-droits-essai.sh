#!/usr/bin/env bash
# Essai des droits de la base autonome (DATA-4a) : chaque rôle réussit ses opérations prévues et échoue sur
# toute autre. Lancé après « fws-base demarrer » (CI, base jetable). Modifier la matrice EN MÊME TEMPS que
# ops/vps/etc/base-droits.sql.
set -euo pipefail
# shellcheck source=/dev/null
. /usr/local/sbin/fws-base-commun
ECHECS=0
NB=0
docker rm -f fws-essai-client >/dev/null 2>&1 || true
docker run -d --name fws-essai-client --network fws-data --entrypoint sleep "$(image_base)" 900 >/dev/null
trap 'docker rm -f fws-essai-client >/dev/null 2>&1' EXIT

# exécute une instruction sous un rôle, toujours annulée (begin … rollback)
executer() { # role sql
  local role="$1" sql="$2"
  if [ "$role" = "fws_taches" ] || [ "$role" = "fws_proprietaire" ] || [ "$role" = "fws_planif" ]; then
    printf 'begin; set local role %s; %s; rollback;\n' "$role" "$sql" | psqlb 2>&1
  else
    printf 'begin; %s; rollback;\n' "$sql" \
      | PGPASSWORD="$(cat "$SECRETS/base-pg-${role#fws_}")" docker exec -i -e PGPASSWORD fws-essai-client \
          psql -X -q -v ON_ERROR_STOP=1 -h 172.30.21.10 -U "$role" -d "$BASE" 2>&1
  fi
}
permis() { # role sql
  local sortie; NB=$((NB + 1))
  if ! sortie="$(executer "$1" "$2" </dev/null)"; then echo "KO $1 devrait pouvoir : $2 → $(head -c 200 <<<"$sortie")"; ECHECS=$((ECHECS + 1)); fi
}
interdit() { # role sql
  local sortie; NB=$((NB + 1))
  if sortie="$(executer "$1" "$2" </dev/null)"; then echo "KO $1 ne devrait PAS pouvoir : $2"; ECHECS=$((ECHECS + 1))
  elif ! grep -qE 'permission denied|cannot (insert|update|delete)|must be owner' <<<"$sortie"; then
    echo "KO $1 : refus pour une autre raison : $2 → $(head -c 200 <<<"$sortie")"; ECHECS=$((ECHECS + 1)); fi
}

# ── matrice table par table (S lecture, I ajout, U modification, D suppression) ──────────────────
declare -A DROITS
w() { DROITS["fws_web $1"]="$2"; }
i() { DROITS["fws_ingestion $1"]="$2"; }
w public.deals SIU; w public.enseignes S; w public.users SIUD; w public.admins SD; w public.votes SIUD
w public.commentaires SIU; w public.diffusions SID; w public.diffusion_lots SI; w public.diffusion_lot_deals SIU
w public.journal_audit SI; w public.rate_limits SIUD; w public.memoire_curation SIU
for t in deals_protection produits releves_prix releves_prix_mensuels pipeline_runs pipeline_ecartes runs_qualite; do w "public.$t" S; done
for t in deals produits releves_prix pipeline_runs runs_qualite; do i "public.$t" SIU; done
i public.pipeline_ecartes SI; i public.journal_audit SI
for t in enseignes memoire_curation deals_protection; do i "public.$t" S; done
# DATA-3a : API d'ingestion (aucun DELETE nulle part pour ce rôle)
i public.sources_retirees_etat SIU; i public.ingestion_depots SIU; i public.ingestion_nonces SI; i public.verifications_liens SI; i public.ingestion_jetons SU
# EV-MARQUAGE : éditions d'événement et offres rattachées (lecture pour le site, aucun DELETE pour l'ingestion)
for t in evenement_editions evenement_constats deal_evenements; do w "public.$t" S; i "public.$t" SIU; done

# CLICS-1 : le site ajoute un clic, sans jamais lire, modifier ni effacer ; aucun droit sur les totaux
w public.clics I

# toutes les relations des trois schémas, avec une colonne modifiable
mapfile -t RELATIONS < <(psqlb -At -F ' ' <<'SQL'
select n.nspname || '.' || quote_ident(c.relname), c.relkind,
       (select quote_ident(a.attname) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          and a.attgenerated = '' and a.attidentity = '' order by a.attnum limit 1)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('public', 'analytique', 'auth_app') and c.relkind in ('r', 'v', 'm') order by 1;
SQL
)
[ "${#RELATIONS[@]}" -ge 30 ] || { echo "KO : seulement ${#RELATIONS[@]} relations"; exit 1; }

for ligne in "${RELATIONS[@]}"; do
  read -r rel _ col <<<"$ligne"
  for role in fws_web fws_ingestion fws_lecture; do
    droits="${DROITS["$role $rel"]:-}"
    case "$role:$rel" in
      fws_web:auth_app.*) droits=SIUD ;;
      fws_web:analytique.*) droits=S ;;
      fws_lecture:public.* | fws_lecture:analytique.*) droits=S ;;
    esac
    for op in S I U D; do
      case "$op" in
        S) sql="select * from $rel where false" ;;
        # ajout sans lecture (clics) : l'instruction ne doit pas lire la table
        I) if [[ "$droits" == *S* ]]; then sql="insert into $rel ($col) select $col from $rel where false"; else sql="insert into $rel ($col) select null where false"; fi ;;
        U) sql="update $rel set $col = $col where false" ;;
        D) sql="delete from $rel where false" ;;
      esac
      if [[ "$droits" == *"$op"* ]]; then permis "$role" "$sql"
      else
        # une vue non modifiable refuse l'écriture avant même de vérifier les droits
        interdit "$role" "$sql"
      fi
    done
  done
  interdit fws_taches "select * from $rel where false"
  interdit fws_planif "select * from $rel where false"
done

# ── parcours réels : séquences, colonnes générées, contraintes ──────────────────────────────────
U=00000000-0000-4000-8000-000000000001
psqlb -c "insert into enseignes (slug, nom) values ('essai-droits', 'Essai') on conflict (slug) do nothing" >/dev/null
E="(select id from enseignes where slug = 'essai-droits')"
DEAL="insert into deals (public_id, titre, enseigne_id, categorie, type, prix_promo, statut) values ('essaidrtab', 'Essai', $E, 'Autre', 'physique', 10, 'en_attente')"
COMPTE="insert into auth_app.\"user\" (id, name, email) values ('$U', 'e', 'essai@example.test'); insert into users (id, public_id, pseudo) values ('$U', 'essaidrtab', 'essai')"
permis fws_web "$COMPTE; $DEAL; insert into votes (deal_id, user_id, sens) select id, '$U', 'chaud' from deals where public_id = 'essaidrtab'; insert into commentaires (deal_id, auteur_id, contenu) select id, '$U', 'ok' from deals where public_id = 'essaidrtab'"
permis fws_web "insert into rate_limits (cle) values ('essai') on conflict (cle) do update set compte = rate_limits.compte + 1; insert into journal_audit (action, cible_type) values ('essai', 'essai')"
permis fws_web "select * from analytique.rechercher_produits('essai', '{}'::jsonb, 10, 0); select analytique.premier_jour_fiable(); select public.jour_maroc()"
for v in v_produits v_baisses_prix v_evolution_prix v_fausses_promos v_qualite_sources indicateurs_quotidiens; do
  permis fws_web "select * from analytique.$v limit 1"
done
permis fws_ingestion "$DEAL; insert into produits (enseigne_id, lien_canonique, titre) values ($E, 'https://example.test/p', 'Électro essai'); insert into releves_prix (produit_id, prix, source_releve) select id, 5, 'scraping' from produits where lien_canonique = 'https://example.test/p'; insert into pipeline_runs (source, run_id, cause) values ('essai', 1, 'ok'); insert into journal_audit (action, cible_type) values ('essai', 'essai')"
permis fws_taches "select public.publier_vague()"
permis fws_taches "select * from public.retention_releves()"
permis fws_taches "select analytique.travaux_quotidiens()"
permis fws_taches "select public.purger_ingestion_nonces()"
interdit fws_ingestion "select public.purger_ingestion_nonces()"
# DATA-4b : tâches du serveur (fws_planif), EXECUTE seulement sur cinq fonctions
permis fws_planif "select public.controle_messages()"
permis fws_planif "select public.resume_hebdomadaire_messages()"
permis fws_planif "select public.declenchement_noter('pipeline-quotidien.yml', 204, null)"
permis fws_planif "select public.purger_ecartes()"
permis fws_planif "select public.purger_ingestion_nonces()"
permis fws_planif "select * from public.purge_images_rapport(90)"
permis fws_planif "select * from public.purge_lignes_rapport(60)"
permis fws_planif "select * from public.retention_clics()"
permis fws_web "$DEAL; insert into clics (page, bouton, langue, appareil, deal_id, offre, titre, categorie, origine, prix, age_jours, score) select 'accueil', 'carte', 'fr', 'mobile', id, public_id, titre, categorie, 'collecte', prix_promo, 0, score from deals where public_id = 'essaidrtab'; select public.compter_affichages(array['accueil'], array['essaidrtab']); select * from analytique.v_clics; select * from analytique.v_clics_jour"
permis fws_planif "select public.purger_rate_limits()"
permis fws_planif "select public.effacer_empreintes_limitation()"
interdit fws_planif "select * from public.journal_audit"
interdit fws_planif "update public.journal_audit set cible_id = null"
interdit fws_planif "select * from public.rate_limits"
interdit fws_planif "delete from public.rate_limits"
for r in fws_web fws_ingestion; do interdit "$r" "select public.purger_rate_limits()"; interdit "$r" "select public.effacer_empreintes_limitation()"; done
interdit fws_web "select public.retention_clics()"
interdit fws_planif "select public.retention_clics_au(current_date)"
interdit fws_planif "select public.compter_affichages(array['accueil'], array['x'])"
interdit fws_ingestion "select public.compter_affichages(array['accueil'], array['x'])"
interdit fws_ingestion "select * from analytique.v_clics"
interdit fws_web "select * from public.purge_images_rapport(90)"
interdit fws_ingestion "select * from public.purge_lignes_rapport(60)"
interdit fws_planif "select public.publier_vague()"
interdit fws_planif "select public.activer_taches_internes()"
interdit fws_planif "select analytique.travaux_quotidiens()"
interdit fws_web "select public.controle_messages()"
interdit fws_ingestion "select public.purger_ecartes()"
interdit fws_taches "select public.controle_messages()"
interdit fws_lecture "select public.resume_hebdomadaire_messages()"
interdit fws_web "select public.purger_ingestion_nonces()"
interdit fws_ingestion "delete from public.pipeline_ecartes where false"
interdit fws_ingestion "delete from public.ingestion_depots where false"
interdit fws_ingestion "select * from public.users"
interdit fws_web "select public.publier_vague()"
interdit fws_web "create table public.essai (x int)"
interdit fws_ingestion "select public.publier_vague()"
interdit fws_lecture "select public.publier_vague()"
interdit fws_sauvegarde "insert into enseignes (slug, nom) values ('x', 'x')"
interdit fws_sauvegarde "delete from deals where false"
permis fws_sauvegarde "select count(*) from auth_app.account; select count(*) from deals; select count(*) from cron.job"
interdit fws_lecture "select * from auth_app.account"
interdit fws_ingestion "select * from auth_app.\"user\""
permis fws_migration "set local role fws_proprietaire; create table public.essai (x int); alter table public.essai enable row level security; alter table public.deals add column essai int"
interdit fws_migration "create role essai_role"
interdit fws_migration "select pg_read_file('postgresql.conf')"
psqlb -c "delete from enseignes where slug = 'essai-droits'" >/dev/null

echo "DROITS|essais=$NB|échecs=$ECHECS"
[ "$ECHECS" -eq 0 ]
