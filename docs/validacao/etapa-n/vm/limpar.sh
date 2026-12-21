#!/usr/bin/env bash
# Etapa N: remove a instalação antiga (industrialsim) depois que a nova (instrumenta) está no ar. Como root.
set -euo pipefail
systemctl is-active --quiet instrumenta || { echo "instrumenta não está ativo; nada removido" >&2; exit 1; }
n_antigo=$(ls /var/lib/industrialsim/recordings | wc -l)
for f in $(ls /var/lib/industrialsim/recordings); do cmp -s "/var/lib/industrialsim/recordings/$f" "/var/lib/instrumenta/recordings/$f" || { echo "gravação $f não confere; nada removido" >&2; exit 1; }; done
echo "== $n_antigo gravações conferidas na pasta nova"
echo "== Serviço e configurações do systemd/journald"
systemctl stop industrialsim 2>/dev/null || true
rm -f /etc/systemd/system/industrialsim.service /etc/systemd/journald.conf.d/industrialsim.conf
systemctl daemon-reload
systemctl reset-failed industrialsim 2>/dev/null || true
systemctl restart systemd-journald
echo "== sysctl renomeado"
mv /etc/sysctl.d/90-industrialsim.conf /etc/sysctl.d/90-instrumenta.conf
sysctl -p /etc/sysctl.d/90-instrumenta.conf
echo "== Pastas"
rm -rf /opt/industrialsim /etc/industrialsim /var/lib/industrialsim
echo "== Usuário"
userdel industrialsim
getent group industrialsim > /dev/null && groupdel industrialsim || true
echo "== Arquivos antigos em ~azureuser"
rm -rf /home/azureuser/deploy.industrialsim /home/azureuser/industrialsim-0.1.0-b8826f50-linux-x64.tar.gz /home/azureuser/industrialsim-0.1.0-b8826f50-linux-x64.tar.gz.sha256
echo "== Depois"
find / -xdev -iname "*industrialsim*" 2>/dev/null | grep -v -E "^/(proc|sys)" || echo "nenhum arquivo com o nome antigo"
id industrialsim 2>&1 || true
systemctl is-active instrumenta caddy
