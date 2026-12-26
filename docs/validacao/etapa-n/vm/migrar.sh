#!/usr/bin/env bash
# Etapa N: reinstala o servidor da VM com os nomes novos (instrumenta), mantendo o domínio e o certificado.
# Uso, na VM, como root, com deploy/ e o pacote em ~azureuser: sudo bash migrar.sh <pacote.tar.gz>
set -euo pipefail
pacote="$1"
dominio=instrumenta.chilecentral.cloudapp.azure.com
ip=68.211.151.183
cd /home/azureuser

echo "== Antes"
systemctl is-active industrialsim caddy || true
ls /var/lib/caddy/.local/share/caddy/certificates/*/ || true

echo "== Parar o serviço antigo"
systemctl disable --now industrialsim

echo "== Instalar com os nomes novos (roteiro, seção 2)"
chmod +x deploy/*.sh
REDE_SSH=any deploy/instalar.sh "$dominio" "$ip"

echo "== Configuração: diferenças entre a antiga e a nova (só caminhos devem mudar)"
diff <(grep -v '^#' /etc/industrialsim/industrialsim.env | sed 's#industrialsim#instrumenta#g') \
     <(grep -v "^#" /etc/instrumenta/instrumenta.env) && echo "iguais, fora os nomes" || echo "(diferenças acima)"

echo "== Gravações dos ensaios"
cp -a /var/lib/industrialsim/recordings/. /var/lib/instrumenta/recordings/
chown -R instrumenta:instrumenta /var/lib/instrumenta/recordings
ls /var/lib/instrumenta/recordings | wc -l

echo "== Servidor novo"
deploy/atualizar.sh "$pacote"
systemctl is-active instrumenta caddy
