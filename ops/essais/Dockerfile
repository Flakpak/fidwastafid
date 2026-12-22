# Machines jetables des essais sur le poste (CI-ECO, ops/essais/local.sh). Jamais publiées, aucun secret.

# « serveur » : Debian 13 comme le serveur, avec son propre systemd et son propre Docker (aucun accès au Docker du poste).
# Docker vient du dépôt officiel, comme dans provision.sh (même clé, même empreinte) : le Compose de Debian 13 (2.26) refuse des
# fichiers que ceux du serveur et de GitHub acceptent.
FROM debian:trixie AS serveur
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends \
    systemd systemd-sysv dbus gpg sudo git jq curl openssl ca-certificates python3 python3-yaml \
    nodejs shellcheck file procps iproute2 iptables zstd xz-utils unzip postgresql-client \
  && install -d -m 0755 /etc/apt/keyrings \
  && curl -fsSL --max-time 60 https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc \
  && [ "$(gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc | awk -F: '/^fpr:/ {print $10; exit}')" = 9DC858229FC7DD38854AE2D88D81803C0EBFCD88 ] \
  && echo 'deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian trixie stable' > /etc/apt/sources.list.d/docker.list \
  && apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends \
    docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin && rm -rf /var/lib/apt/lists/* \
  && systemctl mask systemd-networkd-wait-online.service getty.target console-getty.service >/dev/null \
  && useradd -m -s /bin/bash -G docker runner && echo 'runner ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/runner
VOLUME /var/lib/docker /var/lib/containerd
CMD ["/sbin/init"]

# « noeud » : Node 24 et pnpm, pour lint, typecheck, tests et essais sur base jetable.
FROM node:24-trixie AS noeud
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends python3-yaml postgresql-client jq \
  && rm -rf /var/lib/apt/lists/* && corepack enable && useradd -m -s /bin/bash runner && install -d -o runner /cache-pnpm
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
CMD ["sleep", "infinity"]
