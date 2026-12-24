# Serveur jetable de l'essai PRIVE-1 : Debian 13 comme le serveur, systemd, Docker, git, cosign. Jamais publié.
FROM debian:trixie
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends \
    systemd systemd-sysv dbus docker.io docker-cli docker-compose git jq curl openssl ca-certificates python3 busybox-static \
    strace procps iproute2 nftables && rm -rf /var/lib/apt/lists/* \
  && systemctl mask systemd-networkd-wait-online.service getty.target console-getty.service >/dev/null
ARG COSIGN_VERSION
ARG COSIGN_SHA256
RUN curl -fsSL "https://github.com/sigstore/cosign/releases/download/$COSIGN_VERSION/cosign-linux-amd64" -o /usr/local/bin/cosign-reel \
  && echo "$COSIGN_SHA256  /usr/local/bin/cosign-reel" | sha256sum -c - && chmod 0755 /usr/local/bin/cosign-reel
VOLUME /var/lib/docker
CMD ["/sbin/init"]
