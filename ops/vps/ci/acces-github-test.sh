#!/usr/bin/env bash
# acces-github-test.sh — essai PRIVE-1 : lecture du dépôt et des images avec une clé. À lancer par acces-github-lancer.sh, dans un
# serveur jetable (vrai systemd, vrai Docker, git et cosign ; github.com, ghcr.io, api.github.com et discord.com simulés en HTTPS sous
# leurs vrais noms : le code de production tourne tel quel, sans option d'essai). Départ : l'état installé par la PR 422.
# Prouve, clé absente, refusée, expirée, valide, dépôt et images publics puis privés : les codes, les messages, une seule alerte,
# le site en service inchangé dans chaque échec, et aucune valeur dans les arguments, l'environnement, les journaux, les conteneurs.
set -uo pipefail
[ -d /essai/nouveau/ops ] && [ ! -e /etc/fidwastafid/secrets/app-env ] || { echo "à lancer par acces-github-lancer.sh" >&2; exit 2; }
KO=0
S=/sim; ETC=/etc/fidwastafid; VAR=/var/lib/fidwastafid; DEPOT_SIM=$S/git/Flakpak/fidwastafid.git
ok() { echo "  ok  - $*"; }
ko() { echo "KO    - $*" >&2; KO=$((KO + 1)); [ ! -f "$S/sortie" ] || tail -n 15 "$S/sortie" >&2; }
titre() { echo "== $*"; }
verif() { local d="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$d"; else ko "$d"; fi; }
contient() { grep -qF -- "$1" "$S/sortie"; }

# --- clés d'essai (le nom sert au journal du simulateur, jamais la valeur) -------------------------------------------
D_OK=github_pat_SENTINELLEdepot0123456789; D_KO=github_pat_SENTINELLEinconnue0123456789; D_EXP=github_pat_SENTINELLEexpiree0123456789
I_OK=ghp_SENTINELLEimages0123456789; I_KO=ghp_SENTINELLEinconnue0123456789; I_EXP=ghp_SENTINELLEexpiree0123456789
ECH_LOIN="$(date -u -d '+200 days' '+%Y-%m-%d %H:%M:%S UTC')"; ECH_PRES="$(date -u -d '+10 days' '+%Y-%m-%d %H:%M:%S UTC')"
cles() { # échéance portées_images
  jq -n --arg e "$1" --arg p "$2" --arg d "$D_OK" --arg dx "$D_EXP" --arg i "$I_OK" --arg ix "$I_EXP" '{
    "depot-lecture": {valeur: $d, valide: true, depot: true, echeance: $e}, "depot-expiree": {valeur: $dx, valide: false},
    "images-lecture": {valeur: $i, valide: true, images: true, echeance: $e, portees: $p}, "images-expiree": {valeur: $ix, valide: false},
    "publication": {valeur: "publication", valide: true, images: true, ecrire: true}}' > "$S/cles.json.n" && mv "$S/cles.json.n" "$S/cles.json"
}
poser() { printf '%s\n' "$2" | fws-appliquer --secret "$1" > "$S/sortie" 2>&1; }
retirer() { fws-appliquer --secret-retirer "$1" > "$S/sortie" 2>&1; }

# --- serveur simulé ---------------------------------------------------------------------------------------------
titre "préparation"
mkdir -p "$S" "$DEPOT_SIM" "$S/pousse"; cd "$S" || exit 2
cles "$ECH_LOIN" read:packages
openssl req -x509 -newkey rsa:2048 -nodes -keyout ac.key -out ac.crt -days 2 -subj "/CN=AC essai" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout cle.pem -out d.csr -subj "/CN=github.com" 2>/dev/null
printf 'subjectAltName=DNS:github.com,DNS:ghcr.io,DNS:api.github.com,DNS:discord.com,DNS:autre.example\n' > ext
openssl x509 -req -in d.csr -CA ac.crt -CAkey ac.key -CAcreateserial -days 2 -extfile ext -out cert.pem 2>/dev/null
cp ac.crt /usr/local/share/ca-certificates/essai.crt; update-ca-certificates >/dev/null 2>&1
echo '127.0.0.1 github.com ghcr.io api.github.com discord.com autre.example' >> /etc/hosts
: > journal; : > discord
systemd-run -q --unit=simulateur python3 /essai/nouveau/ops/vps/ci/acces-github/simulateur.py
systemctl restart docker
for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && curl -s -o /dev/null https://api.github.com/ && break; sleep 0.5; done
docker info >/dev/null 2>&1 || { echo "Docker ne démarre pas" >&2; journalctl -u docker -n 20 --no-pager >&2; exit 2; }

# cosign : seule la preuve d'identité est remplacée (clé locale au lieu de l'identité GitHub, impossible hors ligne) ; la lecture du
# registre et de la connexion (DOCKER_CONFIG) est celle du vrai programme
export COSIGN_PASSWORD=
( cd "$S" && cosign-reel generate-key-pair >/dev/null 2>&1 )
cat > /usr/local/bin/cosign <<'SH'
#!/bin/bash
[ "$1" = verify ] || exec cosign-reel "$@"
shift; a=()
while [ $# -gt 0 ]; do case "$1" in --certificate-*) shift 2 ;; *) a+=("$1"); shift ;; esac; done
cosign-reel verify --key /sim/cosign.pub --insecure-ignore-tlog=true "${a[@]}"; rc=$?
# essai : la clé est révoquée entre la signature et le téléchargement
if [ -e /sim/couper-apres-signature ]; then touch /sim/images-prive; jq '."images-lecture".valide = false' /sim/cles.json > /sim/c && mv /sim/c /sim/cles.json; fi
exit $rc
SH
chmod +x /usr/local/bin/cosign
DOCKER_CONFIG=$S/pousse docker login ghcr.io -u essai --password-stdin <<<publication >/dev/null 2>&1 || { echo "publication impossible" >&2; exit 2; }
publier() { # paquet étiquette version [préfixe]
  local d r="ghcr.io/flakpak/${4:-fidwastafid}-$1"; d="$(mktemp -d)"
  mkdir -p "$d/www/api" "$d/bin" "$d/tmp"; cp /usr/bin/busybox "$d/bin/"; printf '{"ok":true,"commit":"%s"}' "$3" > "$d/www/api/sante"
  tar -c -C "$d" . | docker import -c 'CMD ["/bin/busybox","httpd","-f","-p","127.0.0.1:3000","-h","/www"]' \
    -c "LABEL org.opencontainers.image.version=v9.0.0-$3" - "$r:$2" >/dev/null
  DOCKER_CONFIG=$S/pousse docker push -q "$r:$2" >/dev/null || { ko "publication de $r"; return 1; }
  DOCKER_CONFIG=$S/pousse cosign-reel sign --key "$S/cosign.key" --tlog-upload=false --use-signing-config=false --yes \
    "$(docker inspect -f '{{index .RepoDigests 0}}' "$r:$2")" > "$S/signature.log" 2>&1 || { cat "$S/signature.log" >&2; ko "signature de $r"; }
  docker rmi -f "$(docker inspect -f '{{.Id}}' "$r:$2")" >/dev/null 2>&1; rm -rf "${d:?}"
}
publier web main version1
publier caddy 2.11 caddy1
publier postgres 17 pg1

# dépôt simulé : la version de la PR 422, puis la version essayée (provision.sh y est limité à ses scripts et unités : le reste demande
# Tailscale, le pare-feu et les vrais certificats)
export GIT_AUTHOR_NAME=essai GIT_AUTHOR_EMAIL=essai@example.test GIT_COMMITTER_NAME=essai GIT_COMMITTER_EMAIL=essai@example.test
git init -q --bare "$DEPOT_SIM"; T=$S/travail; git init -q -b main "$T"
reduire() { # l'état donné devient la version de main
  rm -rf "${T:?}/ops"; cp -r "$1/ops" "$T/ops"
  awk '/^tout\(\) \{/ {print "tout() { socle_scripts; for u in memoire apt images; do installer 0644 bin/fws-sante-$u /usr/local/sbin/fws-sante-$u; done; for u in fws-sante fws-deployer fws-caddy-deployer; do installer 0644 systemd/$u.service /etc/systemd/system/$u.service; done; systemctl daemon-reload; }"; saut=1; next} saut && /^}/ {saut=0; next} !saut' \
    "$1/ops/vps/provision.sh" > "$T/ops/vps/provision.sh"
}
pousser() { git -C "$T" add -A; git -C "$T" commit -q --allow-empty -m "$1"; git -C "$T" push -q "$DEPOT_SIM" main; git -C "$T" rev-parse HEAD; }
reduire /essai/depart; C1="$(pousser depart)"

# serveur au départ : scripts de la PR 422, site en service
install -d -m 0755 "$ETC" "$VAR" /opt/fidwastafid /usr/local/lib; install -d -m 0700 "$ETC/secrets"; install -d -m 0750 "$VAR/deployer-home/.docker"
hote=https://discord.com; printf '%s/api/webhooks/1/essai' "$hote" > "$ETC/secrets/discord-infra"; chmod 600 "$ETC/secrets/discord-infra"
printf 'CADDY_SERIE=2.11\n' > "$ETC/caddy-version.env"; printf '#!/bin/sh\nexit 1\n' > /usr/local/lib/fws-fenetres; chmod +x /usr/local/lib/fws-fenetres
cat > "$ETC/compose.yml" <<'Y'
name: fws
services:
  web:
    image: ${WEB_IMAGE}
    network_mode: host
    read_only: true
Y
install -m 0755 /essai/depart/ops/vps/bin/fws-appliquer /usr/local/sbin/fws-appliquer
fws-appliquer "$C1" > "$S/sortie" 2>&1 || ko "installation de l'état de départ"
systemctl start fws-deployer.service
site() { echo "$(docker inspect -f '{{.Id}} {{.State.StartedAt}} {{.Config.Image}}' fws-web-1 2>/dev/null) $(sha256sum < "$VAR/image.env") $(curl -s http://127.0.0.1:3000/api/sante)"; }
version() { curl -s http://127.0.0.1:3000/api/sante | jq -r .commit; }
[ "$(version)" = version1 ] && ok "départ : scripts de la PR 422, site en service (version1)" || ko "site de départ absent"
deployer() { # unité → code de sortie (compteur de relances remis à zéro : les passages réels sont espacés de plusieurs minutes)
  systemctl reset-failed "$1.service" 2>/dev/null
  systemctl start "$1.service" > "$S/sortie" 2>&1; journalctl -u "$1.service" -o cat --no-pager -n 12 >> "$S/sortie"; systemctl show -p ExecMainStatus --value "$1.service"
}
nb() { grep -cF -- "$1" "$S/discord" || true; }
appliquer() { fws-appliquer "$1" > "$S/sortie" 2>&1; }

# --- 1. installation sur le serveur en service ----------------------------------------------------------------------
titre "installation par-dessus la PR 422, tout public, sans clé"
reduire /essai/nouveau; C2="$(pousser nouveau)"; avant="$(site)"
appliquer "$C2" && ok "l'ancien fws-appliquer installe la nouvelle version" || ko "installation en échec"
[ "$(site)" = "$avant" ] && ok "site ni arrêté ni relancé par l'installation" || ko "site touché par l'installation"
C3="$(pousser suite)"; appliquer "$C3" && ok "sans clé, dépôt public : le nouveau fws-appliquer marche comme avant" || ko "fws-appliquer sans clé"
publier web main version2
[ "$(deployer fws-deployer)" = 0 ] && [ "$(version)" = version2 ] && ok "sans clé, images publiques : déploiement comme avant (version2)" || ko "déploiement sans clé"
[ ! -e "$VAR/deployer-home/.docker/config.json" ] && ok "sans clé : aucun config.json créé" || ko "config.json créé sans clé"
fws-verifier --acces-github public > "$S/sortie" 2>&1
contient "PREUVE|acces_depot_avec_cle|KO|clé depot-lecture absente" && contient "PREUVE|acces_depot_sans_cle|OK" && ok "--acces-github : clés absentes signalées, lecture sans clé constatée" || ko "--acces-github sans clé"

# --- 2. pose des clés ------------------------------------------------------------------------------------------
titre "pose des clés, tout encore public"
poser depot-lecture "$I_OK"; [ ! -e "$ETC/secrets/depot-lecture" ] && contient "forme inattendue" && ok "clés interverties : refusées, rien n'est installé" || ko "clé intervertie acceptée"
poser depot-lecture "$D_OK" && poser images-lecture "$I_OK" && ok "deux clés posées" || ko "pose des clés"
: > "$S/journal"; C4="$(pousser avec-cle)"
strace -f -qq -v -s 100000 -e trace=execve -o "$S/trace-appliquer" fws-appliquer "$C4" > "$S/sortie" 2>&1 && ok "fws-appliquer avec la clé" || ko "fws-appliquer avec la clé"
grep -q '^github.com .*clé=depot-lecture 200' "$S/journal" && ! grep -q '^github.com .*clé=aucune' "$S/journal" && ok "la clé est éprouvée dès maintenant, dépôt encore public" || ko "clé non envoyée"
publier web main version3; : > "$S/journal"
HOME=$VAR/deployer-home DOCKER_CONFIG=$VAR/deployer-home/.docker strace -f -qq -v -s 100000 -e trace=execve -o "$S/trace-deployer" fws-deployer > "$S/sortie" 2>&1
[ "$(version)" = version3 ] && ok "déploiement avec la clé (version3)" || ko "déploiement avec la clé"
[ "$(stat -c '%a:%U' "$VAR/deployer-home/.docker/config.json")" = 600:root ] && ok "config.json root 0600" || ko "droits de config.json"
grep '^ghcr.io .* /token ' "$S/journal" | grep -qv 'clé=images-lecture' && ko "une demande sans la clé (docker ou cosign)" || ok "docker et cosign demandent tous leur accès avec la clé"
strace -f -qq -v -s 100000 -e trace=execve -o "$S/trace-verifier" fws-verifier --acces-github public > "$S/sortie" 2>&1 && ok "--acces-github public : tout conforme" || ko "--acces-github public"

# --- 3. fermeture ----------------------------------------------------------------------------------------------
titre "dépôt et images privés, clés valides"
touch "$S/depot-prive" "$S/images-prive"
fws-verifier --acces-github prive > "$S/sortie" 2>&1 && ok "--acces-github prive : lu avec clé, refusé sans clé" || ko "--acces-github prive"
fws-verifier --acces-github public > "$S/sortie" 2>&1; contient "PREUVE|acces_depot_sans_cle|KO" && ok "l'écart avec l'état attendu est signalé" || ko "écart non signalé"
C5="$(pousser prive)"; appliquer "$C5" && ok "fws-appliquer sur le dépôt privé" || ko "fws-appliquer sur le dépôt privé"
publier web main version4
[ "$(deployer fws-deployer)" = 0 ] && [ "$(version)" = version4 ] && ok "déploiement réel depuis des images privées, sous l'unité durcie (version4)" || ko "déploiement privé"
deployer fws-caddy-deployer >/dev/null; contient "hors de la série 2.11" && ok "Caddy : signature et téléchargement avec la clé (image d'essai d'une autre série, donc refusée ensuite)" || ko "Caddy avec la clé"
passage() { systemctl reset-failed fws-sante.service 2>/dev/null; systemctl start fws-sante.service > "$S/sortie" 2>&1; }
passage; [ "$(nb 'images-lecture')$(nb 'depot-lecture')" = 00 ] && ok "santé : aucune alerte" || ko "alerte à tort"

# --- 4. échecs -------------------------------------------------------------------------------------------------
sed '/^case "\${1:-}" in/,$d' /usr/local/sbin/fws-base > "$S/base.sh"; echo image_preparer >> "$S/base.sh"
echo 'PG_IMAGE=ghcr.io/essai@sha256:0' > "$VAR/base-image.env"
echo x > "$ETC/compose-recette.yml"; ( umask 077; echo x > "$ETC/secrets/recette-env" )
publier web main version5; C6="$(pousser echecs)"; avant="$(site)"; ops_avant="$(cat /opt/fidwastafid/ops/COMMIT)"
for cas in absente refusee expiree; do
  titre "clé $cas, tout privé"
  # chaque cas part d'un état sain et déjà annoncé (une anomalie en cours n'est rappelée qu'après 24 h)
  poser depot-lecture "$D_OK"; poser images-lecture "$I_OK"; systemctl reset-failed; echo 0 > "$VAR/acces-github/controle"; passage; : > "$S/discord"
  case "$cas" in
    absente) retirer depot-lecture; retirer images-lecture; motif="clé images-lecture est absente"; motif_d="clé depot-lecture est absente" ;;
    refusee) poser depot-lecture "$D_KO"; poser images-lecture "$I_KO"; motif="clé images-lecture est refusée"; motif_d="clé depot-lecture est refusée" ;;
    expiree) poser depot-lecture "$D_EXP"; poser images-lecture "$I_EXP"; motif="clé images-lecture est refusée"; motif_d="clé depot-lecture est refusée" ;;
  esac
  appliquer "$C6"; rc=$?
  [ "$rc" = 3 ] && contient "$motif_d" && [ "$(cat /opt/fidwastafid/ops/COMMIT)" = "$ops_avant" ] && ok "fws-appliquer : code 3, message clair, rien d'appliqué" || ko "fws-appliquer (code $rc)"
  rc="$(deployer fws-deployer)"; [ "$rc" = 3 ] && contient "$motif" && [ ! -s "$VAR/image-echec" ] && ok "fws-deployer : code 3, message clair" || ko "fws-deployer (code $rc)"
  rc="$(deployer fws-caddy-deployer)"; [ "$rc" = 3 ] && ok "fws-caddy-deployer : code 3" || ko "fws-caddy-deployer (code $rc)"
  bash "$S/base.sh" > "$S/sortie" 2>&1 && contient "image déjà vérifiée conservée" && ok "base : image en service conservée" || ko "base"
  fws-recette-deployer main > "$S/sortie" 2>&1; rc=$?; [ "$rc" = 3 ] && contient "la recette est inchangée" && ok "recette : code 3, inchangée" || ko "recette (code $rc)"
  passage; deployer fws-deployer >/dev/null; passage; passage
  [ "$(nb "$motif")" = 1 ] && [ "$(nb "$motif_d")" = 1 ] && [ "$(nb 'unité en échec : fws-')" = 0 ] && ok "Discord : une seule alerte pour trois passages, aucune seconde alerte d'unité" || { ko "alertes Discord"; cat "$S/discord" >&2; }
  [ "$(site)" = "$avant" ] && ok "site en service inchangé (même conteneur, même image, santé OK)" || ko "SITE TOUCHÉ"
done

titre "clés rétablies"
poser depot-lecture "$D_OK"; poser images-lecture "$I_OK"; : > "$S/discord"
appliquer "$C6" && ok "fws-appliquer reprend" || ko "reprise de fws-appliquer"
[ "$(deployer fws-deployer)" = 0 ] && [ "$(version)" = version5 ] && ok "le déploiement en attente part seul (version5)" || ko "reprise du déploiement"
echo 0 > "$VAR/acces-github/controle"; passage; grep -q "Fin d'anomalie.*images-lecture" "$S/discord" && ok "Discord : fin d'anomalie" || ko "fin non annoncée"

titre "clé révoquée entre la signature et le téléchargement"
publier web main version6; avant="$(site)"; touch "$S/couper-apres-signature"
# hors unité : l'unité durcie interdit (à raison) au faux cosign d'écrire dans /sim
HOME=$VAR/deployer-home DOCKER_CONFIG=$VAR/deployer-home/.docker fws-deployer > "$S/sortie" 2>&1; rc=$?; rm "$S/couper-apres-signature"
[ "$rc" = 3 ] && [ "$(jq '."images-lecture".valide' "$S/cles.json")" = false ] && [ ! -s "$VAR/image-echec" ] && [ "$(site)" = "$avant" ] && ok "code 3, version non condamnée, site inchangé" || ko "coupure au téléchargement (code $rc)"
cles "$ECH_LOIN" read:packages
[ "$(deployer fws-deployer)" = 0 ] && [ "$(version)" = version6 ] && ok "reprise au passage suivant (version6)" || ko "reprise"

titre "redirection vers un autre domaine, panne, échéance, portée"
touch "$S/redirige"; : > "$S/journal"; appliquer "$C6"; rc=$?; rm "$S/redirige"
[ "$rc" -ne 0 ] && ! grep -q '^autre.example' "$S/journal" && ok "redirection non suivie : la clé ne quitte pas github.com" || ko "redirection suivie"
/usr/local/sbin/fws-github-askpass "Password for 'https://x-access-token@autre.example': " > "$S/sortie" 2>/dev/null && ko "askpass répond à un autre domaine" || { [ ! -s "$S/sortie" ] && ok "askpass muet pour un autre domaine"; }
touch "$S/panne"; avant="$(site)"; : > "$S/discord"; echo 0 > "$VAR/acces-github/controle"; rc="$(deployer fws-deployer)"; passage; rm "$S/panne"
[ "$rc" = 1 ] && [ "$(nb 'images-lecture')$(nb 'depot-lecture')" = 00 ] && [ "$(site)" = "$avant" ] && ok "panne de GitHub : pas confondue avec une clé refusée, site inchangé" || ko "panne (code $rc)"
deployer fws-deployer >/dev/null
cles "$ECH_PRES" "read:packages, repo"; : > "$S/discord"; echo 0 > "$VAR/acces-github/controle"; passage; passage
[ "$(nb 'clé GitHub depot-lecture : échéance le')" = 1 ] && [ "$(nb 'clé GitHub images-lecture : échéance le')" = 1 ] && ok "échéance à 10 jours : alertée une fois" || ko "échéance non alertée"
fws-verifier --acces-github prive > "$S/sortie" 2>&1; contient "acces_echeance_depot-lecture|KO" && contient "acces_portee_images|KO|portées : read:packages, repo" && ok "--acces-github : échéance proche et portée trop large signalées" || ko "échéance ou portée"
cles "$ECH_LOIN" read:packages

# --- 5. nouveaux noms de paquets ----------------------------------------------------------------------------------
titre "nouveaux paquets : naissance, preuves, bascule, retour"
rm "$S/images-prive"
naissance() { : > "$S/sorties-ci"; GITHUB_OUTPUT="$S/sorties-ci" GITHUB_REF="refs/heads/${2:-main}" GITHUB_EVENT_NAME="${3:-push}" DOCKER_CONFIG=$S/pousse bash /essai/nouveau/ops/images/paquet-prive.sh "ghcr.io/flakpak/fws-$1" > "$S/sortie" 2>&1; }
naissance web essai && [ ! -s "$S/sorties-ci" ] && ! grep -q 'fws-web' "$S/manifestes.json" && ok "autre branche que main : aucun paquet créé" || ko "paquet créé hors de main"
naissance web main workflow_dispatch && [ ! -s "$S/sorties-ci" ] && ! grep -q 'fws-web' "$S/manifestes.json" && ok "lancement à la demande, sans attente du verdict : aucun paquet créé" || ko "paquet créé sans attendre le verdict"
touch "$S/nouveaux-publics"; naissance web && ko "paquet né public accepté" || { contient "est PUBLIC" && [ ! -s "$S/sorties-ci" ] && ok "paquet né public : refusé, seule une image vide y est"; }
rm "$S/nouveaux-publics"; naissance web && naissance caddy && naissance postgres && grep -qx 'prive=oui' "$S/sorties-ci" && ok "paquets privés : acceptés" || ko "paquet privé refusé"
touch "$S/panne"; naissance web && ko "visibilité inconnue acceptée" || ok "registre en panne : visibilité inconnue, refusé"; rm "$S/panne"
paquets() { fws-appliquer --paquets "$1" > "$S/sortie" 2>&1; }
avant="$(site)"
paquets nouveaux; rc=$?; [ "$rc" = 1 ] && [ ! -e "$VAR/paquets" ] && [ "$(site)" = "$avant" ] && ok "nouveaux paquets encore vides : bascule refusée, rien n'est changé" || ko "bascule sur des paquets vides (code $rc)"
# les mêmes images, envoyées sous les deux noms par les workflows
double() { # paquet étiquette : même condensat sous le nouveau nom, signé
  local a="ghcr.io/flakpak/fidwastafid-$1:$2" n="ghcr.io/flakpak/fws-$1"
  DOCKER_CONFIG=$S/pousse docker pull -q "$a" >/dev/null; docker tag "$a" "$n:$2"; DOCKER_CONFIG=$S/pousse docker push -q "$n:$2" >/dev/null
  [ "$3" = sans-signature ] || DOCKER_CONFIG=$S/pousse cosign-reel sign --key "$S/cosign.key" --tlog-upload=false --use-signing-config=false --yes \
    "$n@$(docker inspect -f '{{range .RepoDigests}}{{println .}}{{end}}' "$a" | sed -n 's/.*@//p' | sort -u)" > "$S/signature.log" 2>&1 || { cat "$S/signature.log" >&2; ko "signature de $n"; }
}
double web main signee; double caddy 2.11 signee; double postgres 17 sans-signature
paquets nouveaux; rc=$?; [ "$rc" = 1 ] && contient "fws-postgres:17|KO|signature non vérifiée" && [ ! -e "$VAR/paquets" ] && ok "une signature manque : bascule refusée" || ko "bascule sans signature (code $rc)"
double postgres 17 signee
paquets etat && [ ! -e "$VAR/paquets" ] && ok "--paquets etat : les trois lus avec la clé, signés, refusés sans clé ; rien n'est modifié" || ko "--paquets etat"
touch "$S/nouveaux-publics"; paquets nouveaux; rc=$?; rm "$S/nouveaux-publics"; [ "$rc" = 1 ] && [ ! -e "$VAR/paquets" ] && ok "nouveaux paquets lisibles sans clé : bascule refusée" || ko "bascule vers un paquet public"
conteneur() { docker inspect -f '{{.Id}} {{.State.StartedAt}}' fws-web-1; }
avant="$(conteneur)"
paquets nouveaux && [ "$(deployer fws-deployer)" = 0 ] && grep -q '^WEB_IMAGE=ghcr.io/flakpak/fws-web@' "$VAR/image.env" && [ "$(conteneur)" = "$avant" ] && ok "bascule : le site lit fws-web, même conteneur, aucun redémarrage" || ko "bascule"
[ "$(deployer fws-deployer)" = 0 ] && [ "$(conteneur)" = "$avant" ] && ok "passage suivant : rien ne bouge" || ko "conteneur recréé après la bascule"
touch "$S/images-prive"; fws-verifier --acces-github prive > "$S/sortie" 2>&1 && contient "acces_nouveau_image_web_main_sans_cle|OK" && ok "--acces-github prive : nouveaux paquets conformes" || ko "--acces-github après la bascule"; rm "$S/images-prive"
publier web main version7 fws; [ "$(deployer fws-deployer)" = 0 ] && [ "$(version)" = version7 ] && ok "nouvelle version déployée depuis le paquet privé (version7)" || ko "déploiement depuis fws-web"
publier web main version8; paquets anciens && [ "$(deployer fws-deployer)" = 0 ] && [ "$(version)" = version8 ] && grep -q 'fidwastafid-web@' "$VAR/image.env" && ok "retour aux anciens paquets" || ko "retour aux anciens paquets"
paquets nouveaux && deployer fws-deployer >/dev/null; retirer images-lecture; avant="$(site)"; rc="$(deployer fws-deployer)"; [ "$rc" = 3 ] && [ "$(site)" = "$avant" ] && ok "après la bascule, clé retirée : code 3, site inchangé" || ko "clé retirée après la bascule (code $rc)"
poser images-lecture "$I_OK"; paquets anciens && deployer fws-deployer >/dev/null; touch "$S/images-prive"

# --- 6. fuites -------------------------------------------------------------------------------------------------
titre "aucune valeur hors des fichiers prévus"
{ printf 'SENTINELLE\n'; printf 'fidwastafid:%s' "$I_OK" | base64 -w0 | cut -c1-40; } > "$S/motifs"
grep -qE 'execve\(' "$S/trace-appliquer" && grep -q 'git' "$S/trace-appliquer" && grep -q 'cosign' "$S/trace-deployer" && grep -q 'docker' "$S/trace-deployer" || ko "traces vides : l'essai ne prouve rien"
grep -lFf "$S/motifs" "$S"/trace-* && ko "une clé dans les arguments ou l'environnement d'un processus" || ok "arguments et environnement de TOUS les processus lancés (strace) : aucune clé"
journalctl --no-pager -o export | grep -aqFf "$S/motifs" && ko "clé dans le journal" || ok "journal du système : aucune clé"
mapfile -t conteneurs < <(docker ps -aq); docker inspect "${conteneurs[@]}" | grep -qFf "$S/motifs" && ko "clé dans un conteneur" || ok "conteneurs (environnement, montages, commande) : aucune clé"
docker inspect -f '{{range .Mounts}}{{.Source}} {{end}}' fws-web-1 | grep -qE 'deployer-home|secrets' && ko "dossier de clés monté" || ok "aucun dossier de clés monté dans le site"
restes="$(grep -rlFf "$S/motifs" "$ETC" "$VAR" /opt/fidwastafid /root /tmp /run/fws* 2>/dev/null | sort | tr '\n' ' ')"
# les essais du dépôt, copiés avec ops/, portent des valeurs d'essai du même nom
restes="$(tr ' ' '\n' <<<"$restes" | grep -v '/ops[^/]*/vps/ci/' | tr '\n' ' ')"
[ "$(tr -s ' ' <<<"$restes")" = "$ETC/secrets/depot-lecture $ETC/secrets/images-lecture $VAR/deployer-home/.docker/config.json " ] && ok "sur le disque : les deux secrets et config.json, rien d'autre (dépôt local compris)" || ko "clé trouvée dans : $restes"
grep -qF SENTINELLE "$S/discord" && ko "clé dans Discord" || ok "Discord : aucune clé"

titre "retour arrière"
rm "$S/depot-prive" "$S/images-prive"
retirer images-lecture && retirer depot-lecture && ! grep -q ghcr.io "$VAR/deployer-home/.docker/config.json" && ok "clés retirées, connexion effacée de config.json" || ko "retrait"
[ "$(deployer fws-deployer)" = 0 ] && appliquer "$C6" && ok "tout public, sans clé : comme au départ" || ko "retour arrière"
fws-appliquer --secret-retirer app-env > "$S/sortie" 2>&1 && ko "retrait d'un autre secret accepté" || ok "aucun autre secret ne peut être retiré"

echo "ACCES-GITHUB|$([ "$KO" -eq 0 ] && echo "essai complet réussi" || echo "$KO écart(s)")"
[ "$KO" -eq 0 ]
