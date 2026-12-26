#!/usr/bin/env bash
# Instala ou atualiza o servidor na VM (D10, Etapa 9A), como root, a partir de um pacote de deploy/empacotar.sh.
# Confere o SHA-256 (se o .sha256 estiver ao lado), extrai em /opt/instrumenta/versoes/, aponta
# /opt/instrumenta/atual para a versão nova, reinicia o serviço e espera o /api/health. Se o servidor não
# responder em 60 s, volta sozinho para a versão anterior.
#
# Atenção: reiniciar o serviço encerra as plantas de visitantes; as salvas hibernam e voltam de onde pararam.
#
# Uso: sudo deploy/atualizar.sh <instrumenta-...-linux-x64.tar.gz>
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Uso: sudo $0 <pacote .tar.gz>" >&2
  exit 2
fi

pacote="$(realpath "$1")"
base=/opt/instrumenta
versoes="$base/versoes"
manter=3

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root (sudo)." >&2
  exit 1
fi

if [ -f "$pacote.sha256" ]; then
  echo "== SHA-256"
  (cd "$(dirname "$pacote")" && sha256sum -c "$(basename "$pacote").sha256")
else
  echo "Aviso: $pacote.sha256 não encontrado; o pacote não foi conferido." >&2
fi

nome="$(basename "$pacote" .tar.gz)"
case "$nome" in
  *-linux-"$(uname -m | sed 's/aarch64/arm64/; s/x86_64/x64/')") ;;
  *)
    echo "O pacote $nome não é para esta máquina ($(uname -m))." >&2
    exit 1
    ;;
esac

echo "== Extraindo $nome"
rm -rf "${versoes:?}/$nome"
tar -C "$versoes" -xzf "$pacote"
chown -R root:root "$versoes/$nome"
chmod -R go-w "$versoes/$nome"
# Um pacote feito no Windows (Git Bash) pode chegar sem o bit de execução.
chmod 755 "$versoes/$nome/Instrumenta.Server"

# -e (não -f): numa instalação nova, atual ainda não existe e -f devolveria o próprio caminho.
anterior="$(readlink -e "$base/atual" 2>/dev/null || true)"
ln -sfn "$versoes/$nome" "$base/atual.novo"
mv -T "$base/atual.novo" "$base/atual"
if [ -n "$anterior" ] && [ "$anterior" != "$versoes/$nome" ]; then
  ln -sfn "$anterior" "$base/anterior"
fi

saude() {
  for _ in $(seq 1 60); do
    if curl -sf http://127.0.0.1:5080/api/health > /dev/null; then
      return 0
    fi
    sleep 1
  done
  return 1
}

# A versão nova pode mudar as tabelas ao subir: guarda o banco antes.
if [ -x /usr/local/bin/instrumenta-backup ]; then
  echo "== Backup do banco"
  systemctl start instrumenta-backup
fi

echo "== Reiniciando o serviço"
systemctl restart instrumenta
if saude; then
  echo "Servidor no ar: $(curl -sf http://127.0.0.1:5080/api/health)"
else
  echo "O servidor não respondeu em 60 s. Últimas linhas do log:" >&2
  journalctl -u instrumenta -n 30 --no-pager >&2 || true
  if [ -n "$anterior" ] && [ "$anterior" != "$versoes/$nome" ]; then
    echo "Voltando para $(basename "$anterior") ..." >&2
    ln -sfn "$anterior" "$base/atual.novo"
    mv -T "$base/atual.novo" "$base/atual"
    systemctl restart instrumenta
    saude && echo "Versão anterior de volta no ar." >&2
  fi
  exit 1
fi

# Guarda só as versões mais novas (a atual e a anterior sempre ficam).
atual="$(readlink -f "$base/atual")"
anterior="$(readlink -e "$base/anterior" 2>/dev/null || true)"
# shellcheck disable=SC2012 # nomes gerados pelo empacotar.sh, sem espaços; o ls ordena por data
ls -1dt "$versoes"/*/ 2>/dev/null | tail -n +"$((manter + 1))" | while read -r velha; do
  velha="${velha%/}"
  if [ "$velha" != "$atual" ] && [ "$velha" != "$anterior" ]; then
    rm -rf "$velha"
  fi
done
