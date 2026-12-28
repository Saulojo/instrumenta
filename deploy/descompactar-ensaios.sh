#!/usr/bin/env bash
# Descompacta os ensaios gravados (D98, D99, Etapa 12B), como root: cada .csv.gz da pasta das gravações volta a ser CSV.
# Só é preciso antes de voltar a uma versão anterior à Etapa 12B, que não abre os compactados.
#
# Para o serviço e o deixa parado: em seguida, rode deploy/voltar.sh, que o liga na versão anterior. Se algo falhar, liga
# de novo a versão atual, que lê os ensaios nas duas formas. Pode ser repetido.
#
# Uso: sudo deploy/descompactar-ensaios.sh && sudo deploy/voltar.sh
set -euo pipefail
shopt -s nullglob

pasta="${GRAVACOES:-/var/lib/instrumenta/recordings}"
# Espaço que tem de sobrar no disco, para o banco e os logs.
folga=$((1024 * 1024 * 1024))

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root (sudo)." >&2
  exit 1
fi

if [ ! -d "$pasta" ]; then
  echo "A pasta $pasta não existe." >&2
  exit 1
fi

temporario=""
desfazer() {
  codigo=$?
  if [ "$codigo" -ne 0 ]; then
    if [ -n "$temporario" ]; then
      rm -f "$temporario"
    fi
    echo "Não terminou; ligando de novo a versão atual." >&2
    systemctl start instrumenta
  fi
}
trap desfazer EXIT

echo "== Parando o serviço"
systemctl stop instrumenta
rm -f "$pasta"/*.csv.gz.tmp "$pasta"/*.csv.parcial

compactados=("$pasta"/*.csv.gz)
echo "== ${#compactados[@]} ensaios compactados em $pasta"

# O tamanho original está nos 4 últimos bytes do gzip; o servidor não compacta CSV de 4 GiB ou mais (D100).
preciso=0
for compactado in "${compactados[@]}"; do
  tamanho="$(tail -c 4 "$compactado" | od -An -tu4 --endian=little | tr -d ' ')"
  preciso=$((preciso + tamanho))
done
livre="$(df --output=avail -B1 "$pasta" | tail -n 1 | tr -d ' ')"
echo "Precisa de $((preciso / 1048576)) MiB; livres: $((livre / 1048576)) MiB"
if [ $((preciso + folga)) -gt "$livre" ]; then
  echo "Não há espaço (é preciso sobrar 1 GiB). Baixe e exclua ensaios antigos, ou aumente o disco." >&2
  exit 1
fi

mantidos=0
for compactado in "${compactados[@]}"; do
  csv="${compactado%.gz}"
  if [ -e "$csv" ]; then
    # Os dois existem com conteúdos diferentes (D101): nenhum é apagado.
    echo "Aviso: $csv já existe; $compactado foi mantido." >&2
    mantidos=$((mantidos + 1))
    continue
  fi

  temporario="$csv.parcial"
  gzip -dc "$compactado" > "$temporario" # o gzip confere o CRC e falha se o arquivo estiver danificado
  chown --reference="$compactado" "$temporario"
  chmod --reference="$compactado" "$temporario"
  touch --reference="$compactado" "$temporario"
  sync "$temporario"
  mv "$temporario" "$csv"
  temporario=""
  rm "$compactado"
done

echo "Descompactados: $((${#compactados[@]} - mantidos)). O serviço está parado; agora rode: sudo deploy/voltar.sh"
