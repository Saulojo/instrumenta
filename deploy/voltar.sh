#!/usr/bin/env bash
# Volta o servidor para a versão anterior (D10, Etapa 9A), como root: troca /opt/industrialsim/atual com
# /opt/industrialsim/anterior, reinicia o serviço e espera o /api/health. Rodar de novo desfaz a volta.
#
# Atenção: reiniciar o serviço encerra as plantas em execução.
#
# Uso: sudo deploy/voltar.sh
set -euo pipefail

base=/opt/industrialsim

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root (sudo)." >&2
  exit 1
fi

if [ ! -L "$base/anterior" ]; then
  echo "Não há versão anterior em $base/anterior." >&2
  exit 1
fi

atual="$(readlink -f "$base/atual")"
anterior="$(readlink -f "$base/anterior")"
ln -sfn "$anterior" "$base/atual.novo"
mv -T "$base/atual.novo" "$base/atual"
ln -sfn "$atual" "$base/anterior"

systemctl restart industrialsim
for _ in $(seq 1 60); do
  if curl -sf http://127.0.0.1:5080/api/health > /dev/null; then
    echo "No ar: $(basename "$anterior") ($(curl -sf http://127.0.0.1:5080/api/health))"
    exit 0
  fi
  sleep 1
done

echo "O servidor não respondeu em 60 s; veja: journalctl -u industrialsim -n 50" >&2
exit 1
