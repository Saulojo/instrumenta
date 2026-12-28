#!/usr/bin/env bash
# Backup do banco (contas e plantas salvas, Etapa 10): pg_dump numa pasta da VM e, se houver destino, uma cópia no
# Azure Blob Storage. Roda todo dia pelo instrumenta-backup.timer, como o usuário instrumenta; instalado em
# /usr/local/bin/instrumenta-backup por deploy/postgresql.sh. À mão: sudo systemctl start instrumenta-backup
#
# Fora do backup: os ensaios gravados (ficam só na VM) e as chaves de sessão (sem elas, as pessoas entram de novo).
# As cópias da VM vencem aqui; as do Azure, pela regra de ciclo de vida da conta de armazenamento, porque a chave que
# a VM tem só cria arquivos: quem invadir a VM não lê nem apaga as cópias de lá.
set -euo pipefail
umask 077

pasta="${BACKUP_PASTA:-/var/backups/instrumenta}"
banco="${BACKUP_BANCO:-instrumenta}"
# 6 dias, conferidos uma vez por dia: nenhuma cópia passa dos 7 dias prometidos a quem exclui a conta.
dias="${BACKUP_DIAS:-6}"
url="${BACKUP_AZURE_URL:-}"

# Um nome por segundo. Se já há uma cópia deste segundo, espera o próximo: gravar por cima trocaria a cópia que alguém
# talvez esteja restaurando (restaurar.sh guarda o banco atual antes), e o Azure só aceita nomes novos.
while
  nome="instrumenta-$(date -u +%Y%m%dT%H%M%SZ).dump"
  arquivo="$pasta/$nome"
  [ -e "$arquivo" ]
do
  sleep 0.1
done
trap 'rm -f "$arquivo.parcial"' EXIT

pg_dump --format=custom --no-owner --no-privileges --dbname="$banco" --file="$arquivo.parcial"
# Um arquivo cortado ou ilegível falha aqui, e não no dia da restauração.
pg_restore --list "$arquivo.parcial" > /dev/null
mv "$arquivo.parcial" "$arquivo"
echo "Backup: $arquivo ($(stat -c %s "$arquivo") bytes)"

# Vencem as cópias com mais de $dias dias; a que acabou de ser feita sempre fica.
find "$pasta" -maxdepth 1 -name 'instrumenta-*.dump' ! -name "$nome" -mmin "+$((dias * 1440))" -print -delete

if [ -z "$url" ]; then
  echo "Aviso: BACKUP_AZURE_URL vazia; a cópia ficou só nesta VM." >&2
  exit 0
fi

# URL do contêiner com a assinatura (SAS): https://<conta>.blob.core.windows.net/<contêiner>?<assinatura>.
# Vai ao curl pela entrada padrão, para a assinatura não aparecer na lista de processos nem no log.
printf 'url = "%s/%s?%s"\n' "${url%%\?*}" "$nome" "${url#*\?}" \
  | curl --config - --silent --show-error --fail --retry 5 --retry-delay 30 --max-time 1800 \
    --header 'x-ms-blob-type: BlockBlob' --upload-file "$arquivo" --output /dev/null
echo "Cópia enviada ao Azure: $nome"
