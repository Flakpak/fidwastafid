#!/usr/bin/env bash
# local.sh — essais sur le poste AVANT d'envoyer (CI-ECO). Une seule commande, depuis Git Bash :
#   bash ops/essais/local.sh                     essais utiles selon les fichiers modifiés depuis origin/main (commités ou non)
#   bash ops/essais/local.sh --liste             affiche le choix, sans rien lancer
#   bash ops/essais/local.sh --tout              tous les essais
#   bash ops/essais/local.sh --essais "ops base" ceux-là seulement
#   bash ops/essais/local.sh --base <référence>  autre point de comparaison
#   bash ops/essais/local.sh --vider-cache       supprime le cache des paquets et les deux images des machines, puis s'arrête
#
# Le choix vient de .github/scripts/choisir-essais.mjs et les étapes sont lues dans .github/workflows (jouer.py) : mêmes essais
# que GitHub. Le contenu essayé est un instantané de git (fichiers suivis et nouveaux, jamais les fichiers ignorés comme .env),
# copié dans des conteneurs jetables : aucun dossier du poste n'y est monté, le Docker du poste n'y est pas visible.
# Seuls les conteneurs et réseaux portant l'étiquette de CETTE exécution sont supprimés à la fin, même en cas d'échec.
#
# Ne peut PAS tourner ici (GitHub reste la seule preuve qui autorise une fusion) : test:integration et migrations-check (secrets
# Supabase), images Caddy et PostgreSQL à publier (caddy-image.yml, postgres-image.yml), publication, signature cosign.
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash ne doit pas traduire les chemins des conteneurs
cd "$(git rev-parse --show-toplevel)"
[ ! -e /etc/fidwastafid ] || { echo "ceci ressemble au serveur : refusé (aucun essai sur le serveur)" >&2; exit 2; }

BASE=origin/main; VOULUS=""; LISTE=non; CACHE=fws-essais-pnpm
while [ $# -gt 0 ]; do
  case "$1" in
    --base) BASE="${2:?référence}"; shift 2 ;;
    --essais) VOULUS="${2:?essais}"; shift 2 ;;
    --tout) VOULUS="qualite integration migrations image ops base caddy coupure"; shift ;;
    --liste) LISTE=oui; shift ;;
    --vider-cache) docker volume rm "$CACHE" 2>/dev/null || true; docker rmi fws-essais-serveur fws-essais-noeud 2>/dev/null || true; exit 0 ;;
    *) echo "option inconnue : $1 (voir l'en-tête de ops/essais/local.sh)" >&2; exit 2 ;;
  esac
done
docker info >/dev/null 2>&1 || { echo "Docker ne répond pas : démarrer Docker Desktop" >&2; exit 2; }

ID="fws-essais-$$-$(date +%s)"
T="$(mktemp -d)"
PIDS=()
nettoyer() {
  local code=$? c
  trap - EXIT INT TERM
  for c in "${PIDS[@]}"; do kill "$c" 2>/dev/null || true; done
  for c in $(docker ps -aq --filter "label=fws.essais=$ID"); do docker rm -f -v "$c" >/dev/null 2>&1 || true; done
  if [ "$code" -eq 0 ]; then rm -rf "${T:?}"; else rm -rf "${T:?}/objets" "${T:?}/depot.git"; echo "Journaux complets gardés : $T" >&2; fi
  exit "$code"
}
trap nettoyer EXIT INT TERM

# --- instantané : un vrai commit, fabriqué hors du dépôt (ni index, ni branche, ni objet ajouté au dépôt du poste) ----------
objets="$(cd "$(git rev-parse --git-common-dir)/objects" && pwd)"
if command -v cygpath >/dev/null; then objets="$(cygpath -m "$objets")"; Tg="$(cygpath -m "$T")"; else Tg="$T"; fi
mkdir -p "$T/objets"
instantane() { env GIT_INDEX_FILE="$Tg/index" GIT_OBJECT_DIRECTORY="$Tg/objets" GIT_ALTERNATE_OBJECT_DIRECTORIES="$objets" git -c core.safecrlf=false "$@"; }
instantane read-tree HEAD
instantane add -A
ARBRE="$(instantane write-tree)"
COMMIT="$(echo "essai local" | instantane -c user.name=essai -c user.email=essai@invalid commit-tree "$ARBRE" -p HEAD)"
DEPART="$(git merge-base "$BASE" HEAD)"
instantane diff --name-only --no-renames "$DEPART" "$COMMIT" > "$T/fichiers"
git init -q --bare "$Tg/depot.git"
instantane push -q "$Tg/depot.git" "$COMMIT:refs/heads/essai"

# --- choix -------------------------------------------------------------------------------------------------------------------
if [ -z "$VOULUS" ]; then
  VOULUS="$(docker run --rm -i --label "fws.essais=$ID" -e REGLE="$(cat .github/scripts/choisir-essais.mjs)" node:24-alpine \
    sh -c 'printf "%s" "$REGLE" > /tmp/regle.mjs && exec node /tmp/regle.mjs' < "$T/fichiers" 2>"$T/motif")" || { cat "$T/motif" >&2; exit 2; }
fi
echo "Arbre essayé : $ARBRE ($(wc -l < "$T/fichiers") fichier(s) modifié(s) depuis $BASE)"
[ ! -s "$T/motif" ] || echo "Choix : $(cat "$T/motif")"
echo "Essais : ${VOULUS:-aucun}"
if [ "$LISTE" = oui ] || [ -z "$VOULUS" ]; then exit 0; fi
voulu() { case " $VOULUS " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }

# --- machines ----------------------------------------------------------------------------------------------------------------
preparer_image() { docker build -q --target "$1" -t "fws-essais-$1" - < ops/essais/Dockerfile >/dev/null; }
deposer() { # conteneur : instantané, cloné par l'utilisateur runner (fins de ligne du dépôt, jamais celles de Windows)
  tar -c -C "$T" depot.git | docker exec -i "$1" tar -x --no-same-owner -C /opt
  docker exec "$1" sh -c 'git config --system --add safe.directory "*" && install -d -o runner /depot && su runner -c "git clone -q -b essai /opt/depot.git /depot"'
}
serveur() { # nom, puis arguments de jouer.py ; plusieurs groupes séparés par « + » jouent dans la même machine
  local nom="$ID-$1" args; shift
  docker run -d --name "$nom" --label "fws.essais=$ID" --privileged --cgroupns=private --tmpfs /run fws-essais-serveur >/dev/null
  for _ in $(seq 1 60); do docker exec "$nom" docker info >/dev/null 2>&1 && break; sleep 1; done
  docker exec "$nom" docker info >/dev/null
  deposer "$nom"
  while [ $# -gt 0 ]; do
    args=()
    while [ $# -gt 0 ] && [ "$1" != "+" ]; do args+=("$1"); shift; done
    [ $# -eq 0 ] || shift
    docker exec -u runner -w /depot -e HOME=/home/runner "$nom" python3 ops/essais/jouer.py "${args[@]}"
  done
}
noeud() { # nom, réseau, job de ci.yml
  local nom="$ID-$1"
  docker run -d --name "$nom" --label "fws.essais=$ID" --network "$2" -v "$CACHE:/cache-pnpm" -e npm_config_store_dir=/cache-pnpm -e pnpm_config_store_dir=/cache-pnpm fws-essais-noeud >/dev/null
  docker exec "$nom" chown runner /cache-pnpm
  deposer "$nom"
  docker exec -u runner -w /depot -e HOME=/home/runner "$nom" python3 ops/essais/jouer.py ci.yml "$3"
}
base_jetable() { # nom, réseau, image, port
  docker run -d --name "$ID-$1" --label "fws.essais=$ID" --network "$2" -e POSTGRES_PASSWORD=fidwastafid "$3" ${4:+postgres -p "$4"} >/dev/null
  for _ in $(seq 1 90); do docker exec "$ID-$1" pg_isready -q -U postgres -h localhost -p "${4:-5432}" && sleep 2 && docker exec "$ID-$1" pg_isready -q -U postgres -h localhost -p "${4:-5432}" && return 0; sleep 1; done
  echo "base jetable $1 non démarrée" >&2; docker logs "$ID-$1" 2>&1 | tail -n 20; return 1
}
essai_qualite() { noeud qualite bridge quality; }
essai_integration() { # mêmes adresses que sur GitHub : les deux bases sont sur « localhost » du conteneur d'essai
  base_jetable pg bridge "$(sed -n 's/^ *image: \(supabase\/postgres:.*\)$/\1/p' .github/workflows/ci.yml)"
  base_jetable pg-auth "container:$ID-pg" postgres:17-alpine 5433
  noeud integration "container:$ID-pg" integration
}
essai_image() { serveur image ci.yml docker; }
essai_ops() { serveur ops ops-vps.yml '*'; }
essai_base() { serveur base base-donnees.yml '*'; }
essai_caddy() { if voulu coupure; then serveur caddy caddy-essai.yml '*' coupure=true; else serveur caddy caddy-essai.yml '*' coupure=false; fi; }

# --- lancement : les essais ne partagent rien ; ${PARALLELE:-4} à la fois (processeur), le plus long d'abord -------------------
LANCER=(); ABSENTS=()
for e in base image qualite; do if voulu "$e"; then LANCER+=("$e"); fi; done
if voulu caddy || voulu coupure; then LANCER+=(caddy); fi
for e in integration ops; do if voulu "$e"; then LANCER+=("$e"); fi; done
retirer() { # les machines de cet essai, dès qu'il est fini
  local c
  for c in "$ID-$1" $([ "$1" != integration ] || echo "$ID-pg-auth $ID-pg"); do docker rm -f -v "$c" >/dev/null 2>&1 || true; done
}
if voulu migrations; then ABSENTS+=("migrations-check (secret)"); fi
if voulu integration; then ABSENTS+=("test:integration (secrets Supabase)"); fi
for i in serveur noeud; do preparer_image "$i"; done
for e in "${LANCER[@]}"; do
  while [ "$(jobs -rp | wc -l)" -ge "${PARALLELE:-4}" ]; do wait -n || true; done
  ( set -euo pipefail; debut=$SECONDS; code=0; ( set -euo pipefail; "essai_$e" ) > "$T/$e.log" 2>&1 || code=$?; echo "$code $((SECONDS - debut))" > "$T/$e.fin"; retirer "$e" ) &
  PIDS+=($!)
done
wait "${PIDS[@]}" || true

# --- résumé ------------------------------------------------------------------------------------------------------------------
KO=0
for e in "${LANCER[@]}"; do
  read -r code duree < "$T/$e.fin" || { code=1; duree=0; }
  if [ "$code" -ne 0 ]; then KO=$((KO + 1)); echo; echo "===== $e : ÉCHEC, fin du journal"; tail -n 40 "$T/$e.log"; fi
done
echo; echo "| Essai | Résultat | Durée |"; echo "|---|---|---|"
for e in "${LANCER[@]}"; do
  read -r code duree < "$T/$e.fin" || { code=1; duree=0; }
  echo "| $e | $([ "$code" -eq 0 ] && echo réussi || echo ÉCHEC) | $((duree / 60)) min $((duree % 60)) s |"
done
for a in "${ABSENTS[@]}"; do echo "| $a | non joué ici : GitHub | – |"; done
if [ "$KO" -eq 0 ]; then echo "TOUT EST VERT pour l'arbre $ARBRE : un seul envoi, puis le passage complet de GitHub."; else echo "$KO essai(s) en échec : ne pas envoyer."; exit 1; fi
