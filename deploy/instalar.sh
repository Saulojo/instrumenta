#!/usr/bin/env bash
# Instalação inicial da VM (D10, Etapa 9A), uma vez, como root, numa VM Ubuntu Server 24.04 LTS:
# dependências do .NET, Caddy (repositório oficial), PostgreSQL, usuário e pastas do serviço, configuração, systemd, journald e
# firewall. O servidor em si chega depois, com deploy/atualizar.sh e um pacote de deploy/empacotar.sh.
#
# Uso: sudo deploy/instalar.sh <domínio> <IP público da VM> [nome que leva ao domínio]...
#   ex.: sudo REDE_SSH=any deploy/instalar.sh instrumentalab.com 20.0.0.10 www.instrumentalab.com
#   (REDE_SSH vai para o deploy/firewall.sh; no Azure é any, porque o NSG já limita o SSH ao IP do autor.)
# Pode ser repetido, inclusive numa VM instalada antes da Etapa 10: do /etc/instrumenta/instrumenta.env que já existir, só
# muda o domínio (deploy/dominio.sh).
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Uso: sudo $0 <domínio> <IP público da VM> [nome que leva ao domínio]..." >&2
  exit 2
fi

dominio="$1"
ip_publico="$2"
shift 2
aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root (sudo)." >&2
  exit 1
fi

# Versão fixada na Etapa 9A: a mesma dos runners Linux do CI (ubuntu-24.04 e ubuntu-24.04-arm).
# shellcheck source=/dev/null # arquivo do sistema, só existe na VM
. /etc/os-release
if [ "${ID:-}" != "ubuntu" ] || [ "${VERSION_ID:-}" != "24.04" ]; then
  echo "Aviso: o roteiro foi feito para Ubuntu 24.04 LTS; esta VM é ${PRETTY_NAME:-desconhecida}." >&2
fi

# VMs pequenas (o tamanho gratuito do Azure tem 1 GiB) ganham 2 GiB de memória de troca, para um pico de memória
# (apt, Caddy, servidor) não acionar o OOM killer. Com swappiness baixo, a troca só entra perto do limite.
echo "== Memória de troca"
mem_kb="$(awk '/^MemTotal:/ { print $2 }' /proc/meminfo)"
if [ "$mem_kb" -lt 2097152 ] && [ -z "$(swapon --show=NAME --noheadings)" ]; then
  if [ ! -f /swapfile ]; then
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/90-instrumenta.conf
  sysctl -p /etc/sysctl.d/90-instrumenta.conf
else
  echo "Não precisa (memória de $((mem_kb / 1024)) MiB ou troca já ativa)."
fi

echo "== Pacotes do sistema"
export DEBIAN_FRONTEND=noninteractive
apt-get update
# Dependências do .NET self-contained no Ubuntu 24.04 (ICU, OpenSSL, zlib) e ferramentas do roteiro.
apt-get install -y ca-certificates curl gnupg libicu74 libssl3t64 zlib1g \
  debian-archive-keyring apt-transport-https

echo "== Caddy (repositório oficial, https://caddyserver.com/docs/install)"
# Sem o debian-keyring do roteiro oficial (31 MB, chaves dos desenvolvedores do Debian): o repositório tem chave própria.
if [ ! -f /usr/share/keyrings/caddy-stable-archive-keyring.gpg ]; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    > /etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
fi
apt-get install -y caddy

echo "== Usuário e pastas do serviço"
if ! id instrumenta > /dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin instrumenta
fi
install -d -m 755 /opt/instrumenta /opt/instrumenta/versoes
install -d -m 750 -o instrumenta -g instrumenta /var/lib/instrumenta /var/lib/instrumenta/recordings
install -d -m 755 /etc/instrumenta

echo "== Configuração do servidor"
if [ ! -f /etc/instrumenta/instrumenta.env ]; then
  sed "s/IP_PUBLICO/$ip_publico/; s/DOMINIO/$dominio/" "$aqui/instrumenta.env.exemplo" > /etc/instrumenta/instrumenta.env
  chmod 640 /etc/instrumenta/instrumenta.env
  chgrp instrumenta /etc/instrumenta/instrumenta.env
else
  echo "/etc/instrumenta/instrumenta.env já existe; mantido."
fi

"$aqui/postgresql.sh"

echo "== systemd e journald"
install -m 644 "$aqui/systemd/instrumenta.service" /etc/systemd/system/instrumenta.service
install -d -m 755 /etc/systemd/journald.conf.d
install -m 644 "$aqui/journald/instrumenta.conf" /etc/systemd/journald.conf.d/instrumenta.conf
systemctl daemon-reload
systemctl restart systemd-journald
# Liga o serviço no boot; ele só sobe de fato quando houver uma versão instalada (deploy/atualizar.sh).
systemctl enable instrumenta

"$aqui/dominio.sh" "$dominio" "$@"

echo "== Firewall"
"$aqui/firewall.sh"

echo
echo "Pronto. Próximo passo: sudo $aqui/atualizar.sh <pacote .tar.gz>"
