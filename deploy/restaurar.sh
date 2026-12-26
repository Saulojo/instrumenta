#!/usr/bin/env bash
# Restaura um backup do banco (deploy/backup.sh), como root: para o servidor, cria o banco vazio, restaura, confere as
# contagens e liga o servidor. Serve à VM nova (roteiro em docs/implantacao.md) e a voltar no tempo na mesma VM.
#
# Um banco com contas não é trocado sem SUBSTITUIR=1; com ele, o atual vira antes um backup em /var/backups/instrumenta.
#
# Uso: sudo deploy/restaurar.sh <instrumenta-AAAAMMDDTHHMMSSZ.dump>
set -euo pipefail

if [ "$#" -ne 1 ] || [ ! -f "$1" ]; then
  echo "Uso: sudo $0 <arquivo .dump>" >&2
  exit 2
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root (sudo)." >&2
  exit 1
fi

arquivo="$(realpath "$1")"
como() { local usuario="$1"; shift; (cd / && runuser -u "$usuario" -- "$@"); }
consulta() { como instrumenta psql -d instrumenta -v ON_ERROR_STOP=1 -tAc "$1"; }

# Lê o arquivo antes de mexer em qualquer coisa. Vai pela entrada padrão: o usuário do banco pode não alcançar a pasta.
como instrumenta pg_restore --list < "$arquivo" > /dev/null

contas=0
if [ "$(consulta "SELECT to_regclass('public.accounts') IS NOT NULL")" = "t" ]; then
  contas="$(consulta 'SELECT count(*) FROM accounts')"
fi
if [ "$contas" -gt 0 ] && [ "${SUBSTITUIR:-0}" != "1" ]; then
  echo "O banco atual tem $contas contas. Para trocá-lo pelo backup: sudo SUBSTITUIR=1 $0 $1" >&2
  exit 1
fi

ligado=0
if systemctl is-active --quiet instrumenta; then
  ligado=1
  systemctl stop instrumenta
fi
if [ "$contas" -gt 0 ]; then
  echo "== Guardando o banco atual"
  systemctl start instrumenta-backup
fi

echo "== Restaurando $(basename "$arquivo")"
como postgres dropdb instrumenta
como postgres createdb --owner=instrumenta --encoding=UTF8 --template=template0 --locale=C.UTF-8 instrumenta
como postgres psql -qc "REVOKE CONNECT ON DATABASE instrumenta FROM PUBLIC"
como instrumenta pg_restore --exit-on-error --single-transaction --no-owner --no-privileges --dbname=instrumenta < "$arquivo"

echo "Contas: $(consulta 'SELECT count(*) FROM accounts')"
echo "Plantas salvas: $(consulta 'SELECT count(*) FROM plants')"
if [ "$ligado" = "1" ]; then
  systemctl start instrumenta
  echo "Servidor ligado."
else
  echo "O servidor estava parado e continua assim: sudo systemctl start instrumenta"
fi
